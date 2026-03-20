import { getPiManager, type PiEvent } from '$lib/server/pi';
import { getSqlite } from '$lib/server/db';
import { v4 as uuid } from 'uuid';
import { getToday, estimateTokens, checkAndCompressDay } from '$lib/server/memory';

export async function POST({ request }) {
	const { message } = await request.json();

	if (!message || typeof message !== 'string') {
		return new Response(JSON.stringify({ error: 'Message required' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const pi = getPiManager();

	if (!pi.isRunning) {
		return new Response(JSON.stringify({ error: 'Pi is not running' }), {
			status: 503,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const today = getToday();
	const sqlite = getSqlite();

	// Check if we need to compress yesterday
	const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
	const needsCompression = await checkAndCompressDay(yesterday);

	// Save user message
	const userMsgId = uuid();
	sqlite
		.prepare(
			`INSERT INTO messages (id, day, role, content, timestamp, token_estimate)
			VALUES (?, ?, 'user', ?, ?, ?)`
		)
		.run(userMsgId, today, message, Date.now(), estimateTokens(message));

	// Stream response via SSE
	const stream = new ReadableStream({
		start(controller) {
			const encoder = new TextEncoder();
			let assistantContent = '';
			let assistantThinking = '';
			let closed = false;

			function send(event: string, data: string) {
				if (closed) return;
				try {
					controller.enqueue(encoder.encode(`event: ${event}\ndata: ${data}\n\n`));
				} catch {
					// Controller already closed (browser disconnected)
					cleanup();
				}
			}

			function cleanup() {
				if (closed) return;
				closed = true;
				unsubscribe();
				try {
					controller.close();
				} catch {
					// Already closed
				}
			}

			// Subscribe to pi events
			const unsubscribe = pi.subscribe((event: PiEvent) => {
				if (closed) return;

				switch (event.type) {
					case 'message_update': {
						const delta = event.assistantMessageEvent as Record<string, unknown>;
						if (delta?.type === 'text_delta') {
							assistantContent += delta.delta as string;
							send('text_delta', JSON.stringify({ delta: delta.delta }));
						} else if (delta?.type === 'thinking_delta') {
							assistantThinking += delta.delta as string;
							send('thinking_delta', JSON.stringify({ delta: delta.delta }));
						}
						break;
					}
					case 'tool_execution_start': {
						const toolName = event.toolName as string;
						if (['recall_memory', 'get_day', 'list_days', 'save_important'].includes(toolName)) {
							send('memory_access', JSON.stringify({ tool: toolName, args: event.args }));
						}
						break;
					}
					case 'tool_execution_end': {
						const toolName = event.toolName as string;
						if (['recall_memory', 'get_day', 'list_days', 'save_important'].includes(toolName)) {
							send('memory_result', JSON.stringify({ tool: toolName }));
						}
						break;
					}
					case 'agent_end': {
						// Save assistant message
						if (assistantContent) {
							const assistantId = uuid();
							sqlite
								.prepare(
									`INSERT INTO messages (id, day, role, content, thinking, timestamp, token_estimate)
									VALUES (?, ?, 'assistant', ?, ?, ?, ?)`
								)
								.run(
									assistantId,
									today,
									assistantContent,
									assistantThinking || null,
									Date.now(),
									estimateTokens(assistantContent)
								);
						}

						send('done', JSON.stringify({ needsCompression }));
						cleanup();
						break;
					}
					case 'response': {
						if (event.command === 'prompt' && !event.success) {
							send('error', JSON.stringify({ error: event.error }));
							cleanup();
						}
						break;
					}
				}
			});

			// Send the prompt
			pi.prompt(message).catch((err) => {
				send('error', JSON.stringify({ error: err.message }));
				cleanup();
			});
		},
		cancel() {
			// Browser disconnected — unsubscribe handled by cleanup
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive'
		}
	});
}

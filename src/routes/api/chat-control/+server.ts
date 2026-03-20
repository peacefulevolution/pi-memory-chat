import { json } from '@sveltejs/kit';
import { getPiManager } from '$lib/server/pi';
import { getSqlite } from '$lib/server/db';
import {
	getSessionConversationText,
	getExistingEntriesText,
	getAllMemoryEntriesText,
	storeCompressionResults,
	updateKeyFacts,
	buildCompressionPrompt,
	KEY_FACTS_PROMPT,
	getToday
} from '$lib/server/memory';
import { getChatStartedAt, setChatStartedAt } from '$lib/server/chat-state';

export async function POST({ request }) {
	const { action, ...data } = await request.json();
	const pi = getPiManager();

	switch (action) {
		/**
		 * New Chat:
		 * 1. Compress current session messages (dedup-aware)
		 * 2. Rebuild key facts
		 * 3. Reset pi context
		 * 4. Set new chat boundary
		 */
		case 'new-chat': {
			if (!pi.isRunning) {
				return json({ error: 'Pi is not running' }, { status: 503 });
			}

			const today = getToday();
			let compressed = false;
			let entryCount = 0;

			// Step 1: Compress current session
			const conversationText = getSessionConversationText();

			if (conversationText.trim()) {
				try {
					const existingEntries = getExistingEntriesText();
					const prompt = buildCompressionPrompt(existingEntries) + conversationText;

					const responseText = await pi.promptAndCollect(prompt);
					const jsonMatch = responseText.match(/\{[\s\S]*\}/);

					if (jsonMatch) {
						const result = JSON.parse(jsonMatch[0]);
						if (result.day_summary && Array.isArray(result.entries)) {
							storeCompressionResults(today, result.day_summary, result.entries);
							entryCount = result.entries.length;
							compressed = true;
						}
					}
				} catch (err) {
					console.error('[new-chat] Compression failed:', err);
					// Continue — don't block new chat on compression failure
				}
			}

			// Step 2: Rebuild key facts from all memories
			if (compressed) {
				try {
					// New session first so key-facts prompt doesn't stack on compression
					await pi.newSession().catch(() => {});

					const allText = getAllMemoryEntriesText();
					if (allText) {
						const factsResponse = await pi.promptAndCollect(KEY_FACTS_PROMPT + allText);
						const factsMatch = factsResponse.match(/\[[\s\S]*\]/);
						if (factsMatch) {
							const facts = JSON.parse(factsMatch[0]);
							updateKeyFacts(facts);
						}
					}
				} catch (err) {
					console.error('[new-chat] Key facts rebuild failed:', err);
				}
			}

			// Step 3: Reset pi context
			await pi.newSession().catch(() => {});

			// Step 4: Set new chat boundary
			const startedAt = Date.now();
			setChatStartedAt(startedAt);

			return json({
				success: true,
				compressed,
				entryCount,
				chatStartedAt: startedAt
			});
		}

		/**
		 * Clear all messages from the DB for a specific day (or all).
		 * Memory entries are NOT affected.
		 */
		case 'clear-messages': {
			const { day } = data;
			const sqlite = getSqlite();

			if (day === 'all') {
				sqlite.prepare('DELETE FROM messages').run();
			} else if (day) {
				sqlite.prepare('DELETE FROM messages WHERE day = ?').run(day);
			} else {
				const today = getToday();
				sqlite.prepare('DELETE FROM messages WHERE day = ?').run(today);
			}

			return json({ success: true });
		}

		default:
			return json({ error: 'Unknown action' }, { status: 400 });
	}
}

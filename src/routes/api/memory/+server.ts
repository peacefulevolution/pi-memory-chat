import { json } from '@sveltejs/kit';
import { getSqlite } from '$lib/server/db';
import { searchMemory, listDays, getKeyFacts } from '$lib/server/search';
import {
	getDayConversationText,
	getExistingEntriesText,
	storeCompressionResults,
	updateKeyFacts,
	getAllMemoryEntriesText,
	buildCompressionPrompt,
	KEY_FACTS_PROMPT
} from '$lib/server/memory';
import { getPiManager } from '$lib/server/pi';

export async function GET({ url }) {
	const action = url.searchParams.get('action');

	switch (action) {
		case 'search': {
			const query = url.searchParams.get('q') || '';
			const results = searchMemory(query);
			return json({ results });
		}
		case 'days': {
			const days = listDays();
			return json({ days });
		}
		case 'key-facts': {
			const facts = getKeyFacts();
			return json({ facts });
		}
		case 'entries': {
			const day = url.searchParams.get('day');
			const type = url.searchParams.get('type');
			const sqlite = getSqlite();

			let query = 'SELECT * FROM memory_entries WHERE active = 1';
			const params: unknown[] = [];

			if (day) {
				query += ' AND day = ?';
				params.push(day);
			}
			if (type) {
				query += ' AND type = ?';
				params.push(type);
			}

			query += ' ORDER BY created_at DESC LIMIT 100';
			const entries = sqlite.prepare(query).all(...params);
			return json({ entries });
		}
		case 'stats': {
			const sqlite = getSqlite();
			const totalEntries = (
				sqlite
					.prepare('SELECT COUNT(*) as count FROM memory_entries WHERE active = 1')
					.get() as Record<string, number>
			).count;
			const totalDays = (
				sqlite.prepare('SELECT COUNT(*) as count FROM day_summaries').get() as Record<
					string,
					number
				>
			).count;
			const totalMessages = (
				sqlite.prepare('SELECT COUNT(*) as count FROM messages').get() as Record<string, number>
			).count;
			const byType = sqlite
				.prepare(
					'SELECT type, COUNT(*) as count FROM memory_entries WHERE active = 1 GROUP BY type'
				)
				.all();
			const byImportance = sqlite
				.prepare(
					'SELECT importance, COUNT(*) as count FROM memory_entries WHERE active = 1 GROUP BY importance'
				)
				.all();

			return json({ totalEntries, totalDays, totalMessages, byType, byImportance });
		}
		default:
			return json({ error: 'Unknown action' }, { status: 400 });
	}
}

export async function POST({ request }) {
	const { action, ...data } = await request.json();

	switch (action) {
		case 'compress': {
			const { day } = data;
			if (!day) return json({ error: 'Day required' }, { status: 400 });

			const conversationText = getDayConversationText(day);
			if (!conversationText) {
				return json({ error: 'No messages for that day' }, { status: 404 });
			}

			const pi = getPiManager();
			if (!pi.isRunning) {
				return json({ error: 'Pi is not running' }, { status: 503 });
			}

			const existingEntries = getExistingEntriesText();
			const compressionMessage = buildCompressionPrompt(existingEntries) + conversationText;

			try {
				const responseText = await pi.promptAndCollect(compressionMessage);

				// Extract JSON from response (Claude may wrap it in markdown code fences)
				const jsonMatch = responseText.match(/\{[\s\S]*\}/);
				if (!jsonMatch) {
					console.error('[compress] No JSON found in response:', responseText.slice(0, 500));
					return json({ error: 'Failed to parse compression response — no JSON found' }, { status: 500 });
				}

				const result = JSON.parse(jsonMatch[0]);

				if (!result.day_summary || !Array.isArray(result.entries)) {
					console.error('[compress] Invalid response structure:', result);
					return json({ error: 'Invalid compression response structure' }, { status: 500 });
				}

				storeCompressionResults(day, result.day_summary, result.entries);

				// Clear pi's context so compression output doesn't leak into chat
				await pi.newSession().catch(() => {});

				return json({ success: true, summary: result.day_summary, entryCount: result.entries.length });
			} catch (err) {
				console.error('[compress] Error:', err);
				// Clean up pi context even on error
				await pi.newSession().catch(() => {});
				return json({ error: `Compression failed: ${err instanceof Error ? err.message : err}` }, { status: 500 });
			}
		}
		case 'rebuild-key-facts': {
			const allText = getAllMemoryEntriesText();
			if (!allText) return json({ error: 'No memories to process' }, { status: 404 });

			const pi = getPiManager();
			if (!pi.isRunning) {
				return json({ error: 'Pi is not running' }, { status: 503 });
			}

			try {
				const responseText = await pi.promptAndCollect(KEY_FACTS_PROMPT + allText);

				const jsonMatch = responseText.match(/\[[\s\S]*\]/);
				if (!jsonMatch) {
					console.error('[key-facts] No JSON array in response:', responseText.slice(0, 500));
					return json({ error: 'Failed to parse key facts response' }, { status: 500 });
				}

				const facts = JSON.parse(jsonMatch[0]);
				updateKeyFacts(facts);

				// Clear pi's context so key-facts output doesn't leak into chat
				await pi.newSession().catch(() => {});

				return json({ success: true, factCount: facts.length });
			} catch (err) {
				console.error('[key-facts] Error:', err);
				await pi.newSession().catch(() => {});
				return json({ error: `Key facts rebuild failed: ${err instanceof Error ? err.message : err}` }, { status: 500 });
			}
		}
		case 'delete-entry': {
			const { id } = data;
			if (!id) return json({ error: 'ID required' }, { status: 400 });
			const sqlite = getSqlite();
			sqlite.prepare('UPDATE memory_entries SET active = 0 WHERE id = ?').run(id);
			return json({ success: true });
		}
		default:
			return json({ error: 'Unknown action' }, { status: 400 });
	}
}

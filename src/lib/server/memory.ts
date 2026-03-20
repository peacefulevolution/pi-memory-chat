import { getSqlite } from './db';
import { v4 as uuid } from 'uuid';
import type { MemoryEntry } from '$lib/types';
import { getChatStartedAt } from './chat-state';

/**
 * Compression prompt — deduplication aware.
 * Includes existing memories so Claude can avoid duplicates and update existing info.
 */
export function buildCompressionPrompt(existingEntries: string): string {
	return `You are a memory compression system. Analyze the following conversations and extract structured memory entries.

For each distinct topic, decision, preference, fact, task, or insight:
1. Create a separate entry with a clear title
2. Write concise but complete content (someone should understand it without context)
3. Add 2-5 searchable tags (lowercase, hyphenated)
4. Rate importance: high (affects future work), medium (useful context), low (minor detail)

Also provide a one-line day summary.

IMPORTANT — Deduplication rules:
- Below are EXISTING memories already stored. Do NOT create entries that duplicate these.
- If new information UPDATES an existing memory, create an entry with action: "update" and reference the old title.
- If information is completely new, use action: "new".
- If an existing memory is now outdated/wrong based on the conversation, use action: "supersede".
- Skip anything already covered by existing memories unless it changed.

Respond in this exact JSON format:
{
  "day_summary": "Brief one-line summary of the conversations",
  "entries": [
    {
      "action": "new|update|supersede",
      "type": "topic|decision|preference|fact|task|insight",
      "title": "Short searchable title",
      "content": "Self-contained description",
      "tags": ["tag-1", "tag-2"],
      "importance": "high|medium|low",
      "supersedes_title": "Title of old entry to deactivate (only for update/supersede)"
    }
  ]
}

=== EXISTING MEMORIES ===
${existingEntries || '(none yet)'}

=== CONVERSATIONS TO COMPRESS ===
`;
}

export const KEY_FACTS_PROMPT = `You are a memory system. Given all the memory entries below, extract the top 5-10 most important cross-cutting facts that should ALWAYS be available. These are things like:
- User's name, preferences, working style
- Active projects and their status
- Key technical decisions that affect ongoing work
- Recurring themes or interests

Return JSON array:
[
  { "fact": "concise fact", "category": "preferences|projects|technical|context", "priority": 1-10 }
]

Memory entries:
`;

/**
 * Get existing active memory entries as text (for dedup context).
 */
export function getExistingEntriesText(): string {
	const sqlite = getSqlite();
	const entries = sqlite
		.prepare(
			'SELECT day, type, title, content, tags, importance FROM memory_entries WHERE active = 1 ORDER BY created_at DESC LIMIT 100'
		)
		.all() as Array<Record<string, unknown>>;

	if (entries.length === 0) return '';

	return entries
		.map(
			(e) =>
				`[${e.day} | ${e.type} | ${e.importance}] ${e.title}\n${e.content}\nTags: ${e.tags}`
		)
		.join('\n\n');
}

/**
 * Check if the previous day needs compression.
 */
export async function checkAndCompressDay(day: string): Promise<boolean> {
	const sqlite = getSqlite();

	const existing = sqlite
		.prepare('SELECT id FROM day_summaries WHERE day = ?')
		.get(day) as Record<string, unknown> | undefined;

	if (existing) return false;

	const messages = sqlite
		.prepare('SELECT role, content FROM messages WHERE day = ? AND compressed = 0 ORDER BY timestamp')
		.all(day) as Array<Record<string, unknown>>;

	if (messages.length === 0) return false;

	return true;
}

/**
 * Get conversation text for a specific day.
 */
export function getDayConversationText(day: string): string {
	const sqlite = getSqlite();
	const messages = sqlite
		.prepare('SELECT role, content FROM messages WHERE day = ? ORDER BY timestamp')
		.all(day) as Array<Record<string, unknown>>;

	return messages
		.map((m) => `[${(m.role as string).toUpperCase()}]: ${m.content as string}`)
		.join('\n\n');
}

/**
 * Get conversation text for the current chat session (since last "New Chat").
 * Only includes uncompressed messages.
 */
export function getSessionConversationText(): string {
	const sqlite = getSqlite();
	const chatStartedAt = getChatStartedAt();
	const today = getToday();

	let messages;
	if (chatStartedAt > 0) {
		messages = sqlite
			.prepare(
				'SELECT role, content FROM messages WHERE day = ? AND timestamp >= ? AND compressed = 0 ORDER BY timestamp'
			)
			.all(today, chatStartedAt) as Array<Record<string, unknown>>;
	} else {
		messages = sqlite
			.prepare(
				'SELECT role, content FROM messages WHERE day = ? AND compressed = 0 ORDER BY timestamp'
			)
			.all(today) as Array<Record<string, unknown>>;
	}

	return messages
		.map((m) => `[${(m.role as string).toUpperCase()}]: ${m.content as string}`)
		.join('\n\n');
}

/**
 * Store compression results, handling dedup actions (new/update/supersede).
 */
export function storeCompressionResults(
	day: string,
	daySummary: string,
	entries: Array<{
		action?: string;
		type: string;
		title: string;
		content: string;
		tags: string[];
		importance: string;
		supersedes_title?: string;
	}>
): void {
	const sqlite = getSqlite();
	const now = Date.now();

	// Count messages being compressed
	const chatStartedAt = getChatStartedAt();
	let msgCountQuery: string;
	let msgCountParams: unknown[];

	if (chatStartedAt > 0) {
		msgCountQuery = 'SELECT COUNT(*) as count FROM messages WHERE day = ? AND timestamp >= ? AND compressed = 0';
		msgCountParams = [day, chatStartedAt];
	} else {
		msgCountQuery = 'SELECT COUNT(*) as count FROM messages WHERE day = ? AND compressed = 0';
		msgCountParams = [day];
	}

	const msgCount = sqlite.prepare(msgCountQuery).get(...msgCountParams) as Record<string, unknown>;

	// Upsert day summary (append if already exists for same day)
	const existingSummary = sqlite
		.prepare('SELECT id, summary, entry_count, message_count FROM day_summaries WHERE day = ?')
		.get(day) as Record<string, unknown> | undefined;

	if (existingSummary) {
		const newEntryCount = (existingSummary.entry_count as number) + entries.length;
		const newMsgCount = (existingSummary.message_count as number) + ((msgCount?.count as number) || 0);
		const combinedSummary = `${existingSummary.summary as string}; ${daySummary}`;
		sqlite
			.prepare('UPDATE day_summaries SET summary = ?, entry_count = ?, message_count = ? WHERE id = ?')
			.run(combinedSummary, newEntryCount, newMsgCount, existingSummary.id);
	} else {
		sqlite
			.prepare(
				`INSERT INTO day_summaries (id, day, summary, entry_count, message_count, created_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
			)
			.run(uuid(), day, daySummary, entries.length, (msgCount?.count as number) || 0, now);
	}

	// Process entries with dedup logic
	const insertEntry = sqlite.prepare(
		`INSERT INTO memory_entries (id, day, type, title, content, tags, importance, source, active, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, 'compression', 1, ?)`
	);

	const deactivateByTitle = sqlite.prepare(
		`UPDATE memory_entries SET active = 0 WHERE title = ? AND active = 1`
	);

	const insertTransaction = sqlite.transaction(() => {
		for (const entry of entries) {
			const action = entry.action || 'new';

			// For updates/supersedes, deactivate the old entry
			if ((action === 'update' || action === 'supersede') && entry.supersedes_title) {
				deactivateByTitle.run(entry.supersedes_title);
			}

			// Insert the new/updated entry
			insertEntry.run(
				uuid(),
				day,
				entry.type,
				entry.title,
				entry.content,
				JSON.stringify(entry.tags),
				entry.importance,
				now
			);
		}
	});
	insertTransaction();

	// Mark session messages as compressed
	if (chatStartedAt > 0) {
		sqlite
			.prepare('UPDATE messages SET compressed = 1 WHERE day = ? AND timestamp >= ?')
			.run(day, chatStartedAt);
	} else {
		sqlite.prepare('UPDATE messages SET compressed = 1 WHERE day = ?').run(day);
	}
}

/**
 * Save an individual important fact (called by pi's save_important tool)
 */
export function saveImportantFact(
	fact: string,
	category: string,
	type: MemoryEntry['type'] = 'fact'
): string {
	const sqlite = getSqlite();
	const id = uuid();
	const now = Date.now();
	const today = new Date().toISOString().slice(0, 10);

	sqlite
		.prepare(
			`INSERT INTO memory_entries (id, day, type, title, content, tags, importance, source, active, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, 'high', 'manual', 1, ?)`
		)
		.run(id, today, type, fact.slice(0, 100), fact, JSON.stringify([category]), now);

	return id;
}

/**
 * Update key facts (called after daily compression)
 */
export function updateKeyFacts(
	facts: Array<{ fact: string; category: string; priority: number }>
): void {
	const sqlite = getSqlite();

	const clearAndInsert = sqlite.transaction(() => {
		sqlite.prepare('DELETE FROM key_facts').run();
		const insert = sqlite.prepare(
			'INSERT INTO key_facts (id, fact, category, priority, updated_at) VALUES (?, ?, ?, ?, ?)'
		);
		const now = Date.now();
		for (const f of facts) {
			insert.run(uuid(), f.fact, f.category, f.priority, now);
		}
	});
	clearAndInsert();
}

/**
 * Get all memory entries formatted as text (for key facts extraction)
 */
export function getAllMemoryEntriesText(): string {
	const sqlite = getSqlite();
	const entries = sqlite
		.prepare(
			'SELECT day, type, title, content, importance FROM memory_entries WHERE active = 1 ORDER BY created_at DESC LIMIT 200'
		)
		.all() as Array<Record<string, unknown>>;

	return entries
		.map(
			(e) =>
				`[${e.day} | ${e.type} | ${e.importance}] ${e.title}\n${e.content}`
		)
		.join('\n\n');
}

/**
 * Get today's date as YYYY-MM-DD
 */
export function getToday(): string {
	return new Date().toISOString().slice(0, 10);
}

/**
 * Estimate token count (rough: chars / 4)
 */
export function estimateTokens(text: string): number {
	return Math.ceil(text.length / 4);
}

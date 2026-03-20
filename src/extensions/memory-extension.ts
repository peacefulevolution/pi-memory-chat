import type { ExtensionAPI } from '@mariozechner/pi-coding-agent';
import { Type } from '@sinclair/typebox';
import Database from 'better-sqlite3';
import { resolve } from 'path';

interface MemoryEntryRow {
	id: string;
	day: string;
	type: string;
	title: string;
	content: string;
	tags: string;
	importance: string;
	source: string;
	active: number;
	created_at: number;
	rank?: number;
}

interface DaySummaryRow {
	day: string;
	summary: string;
	entry_count: number;
	message_count: number;
}

interface KeyFactRow {
	fact: string;
	category: string | null;
}

const IMPORTANCE_WEIGHT: Record<string, number> = { high: 3, medium: 2, low: 1 };

function getDbPath(): string {
	return process.env.PI_MEMORY_DB_PATH || resolve(process.cwd(), 'data', 'chat.db');
}

function openDb(): Database.Database {
	const db = new Database(getDbPath(), { readonly: false });
	db.pragma('journal_mode = WAL');
	return db;
}

function formatEntry(row: MemoryEntryRow): string {
	const tags = JSON.parse(row.tags || '[]').join(', ');
	return `[${row.day} | ${row.type} | ${row.importance}] ${row.title}\n${row.content}\nTags: ${tags}`;
}

export default function (pi: ExtensionAPI) {
	// --- recall_memory: search memories by query ---
	pi.registerTool({
		name: 'recall_memory',
		label: 'Recall Memory',
		description:
			'Search your persistent memory for past conversations, decisions, facts, and topics. Use when the conversation references past context or when you need to recall what was discussed before.',
		promptSnippet: 'Search persistent memory by topic, keyword, or question',
		promptGuidelines: [
			'Use recall_memory when the user references past conversations or when context from previous sessions would help.',
			'You have persistent memory spanning multiple days. Search it rather than saying you don\'t remember.'
		],
		parameters: Type.Object({
			query: Type.String({ description: 'Search query — topic, keyword, or question to search for' })
		}),
		async execute(_toolCallId, params) {
			const db = openDb();
			try {
				let results: MemoryEntryRow[] = [];

				// Try FTS5 first
				try {
					results = db
						.prepare(
							`SELECT me.*, fts.rank
							FROM memory_entries_fts fts
							JOIN memory_entries me ON me.rowid = fts.rowid
							WHERE memory_entries_fts MATCH ?
							AND me.active = 1
							ORDER BY fts.rank
							LIMIT 15`
						)
						.all(params.query) as MemoryEntryRow[];
				} catch {
					// FTS syntax error, fall back
				}

				// Fallback: LIKE search
				if (results.length === 0) {
					const words = params.query
						.split(/\s+/)
						.filter((w: string) => w.length > 1)
						.map((w: string) => `%${w}%`);

					if (words.length > 0) {
						const conditions = words
							.map(() => `(title LIKE ? OR content LIKE ? OR tags LIKE ?)`)
							.join(' OR ');
						const queryParams = words.flatMap((w: string) => [w, w, w]);

						results = db
							.prepare(
								`SELECT *, 0 as rank FROM memory_entries
								WHERE active = 1 AND (${conditions})
								ORDER BY created_at DESC LIMIT 15`
							)
							.all(...queryParams) as MemoryEntryRow[];
					}
				}

				// Rank results
				const now = Date.now();
				const dayMs = 86400000;
				const ranked = results
					.map((row) => {
						const ftsRank = Math.abs(row.rank || 1);
						const weight = IMPORTANCE_WEIGHT[row.importance] || 1;
						const ageDays = (now - row.created_at) / dayMs;
						const recency = Math.max(0, 1 - ageDays / 365);
						return { row, score: ftsRank * weight * (1 + recency) };
					})
					.sort((a, b) => b.score - a.score)
					.slice(0, 10);

				if (ranked.length === 0) {
					return {
						content: [{ type: 'text' as const, text: `No memories found for: "${params.query}"` }],
						details: {}
					};
				}

				const formatted = ranked.map((r) => formatEntry(r.row)).join('\n\n---\n\n');
				return {
					content: [
						{
							type: 'text' as const,
							text: `Found ${ranked.length} memories for "${params.query}":\n\n${formatted}`
						}
					],
					details: {}
				};
			} finally {
				db.close();
			}
		}
	});

	// --- get_day: get a specific day's summary and entries ---
	pi.registerTool({
		name: 'get_day',
		label: 'Get Day',
		description: "Get the summary and memory entries for a specific day's conversations.",
		promptSnippet: "Get a specific day's conversation summary and extracted memories",
		parameters: Type.Object({
			date: Type.String({ description: 'Date in YYYY-MM-DD format' })
		}),
		async execute(_toolCallId, params) {
			const db = openDb();
			try {
				const summary = db
					.prepare('SELECT * FROM day_summaries WHERE day = ?')
					.get(params.date) as DaySummaryRow | undefined;

				const entries = db
					.prepare(
						'SELECT * FROM memory_entries WHERE day = ? AND active = 1 ORDER BY created_at'
					)
					.all(params.date) as MemoryEntryRow[];

				if (!summary && entries.length === 0) {
					return {
						content: [{ type: 'text' as const, text: `No memories found for ${params.date}` }],
						details: {}
					};
				}

				let text = `## ${params.date}\n\n`;
				if (summary) {
					text += `**Summary**: ${summary.summary}\n`;
					text += `Messages: ${summary.message_count} | Memory entries: ${summary.entry_count}\n\n`;
				}
				if (entries.length > 0) {
					text += `### Entries\n\n`;
					text += entries.map(formatEntry).join('\n\n---\n\n');
				}

				return {
					content: [{ type: 'text' as const, text }],
					details: {}
				};
			} finally {
				db.close();
			}
		}
	});

	// --- list_days: browse available days ---
	pi.registerTool({
		name: 'list_days',
		label: 'List Days',
		description: 'List all days that have conversation summaries, with brief descriptions.',
		promptSnippet: 'List all days with conversation history',
		parameters: Type.Object({}),
		async execute() {
			const db = openDb();
			try {
				const days = db
					.prepare(
						`SELECT day, summary, entry_count, message_count
						FROM day_summaries ORDER BY day DESC LIMIT 30`
					)
					.all() as DaySummaryRow[];

				const totalEntries = db
					.prepare('SELECT COUNT(*) as count FROM memory_entries WHERE active = 1')
					.get() as { count: number };

				if (days.length === 0) {
					return {
						content: [
							{
								type: 'text' as const,
								text: 'No conversation history yet. Memories will be created as we chat.'
							}
						],
						details: {}
					};
				}

				let text = `## Conversation History (${days.length} days, ${totalEntries.count} total memories)\n\n`;
				text += days
					.map(
						(d) =>
							`**${d.day}** — ${d.summary} (${d.message_count} msgs, ${d.entry_count} memories)`
					)
					.join('\n');

				return {
					content: [{ type: 'text' as const, text }],
					details: {}
				};
			} finally {
				db.close();
			}
		}
	});

	// --- save_important: explicitly save a key fact ---
	pi.registerTool({
		name: 'save_important',
		label: 'Save Important',
		description:
			'Proactively save an important fact, preference, or decision to persistent memory. Use when the user shares something worth remembering for future conversations.',
		promptSnippet: 'Save an important fact or preference to persistent memory',
		promptGuidelines: [
			'Use save_important when the user shares preferences, important facts, or makes decisions that should persist across conversations.',
			'Don\'t over-save — only truly important things that would be useful in future sessions.'
		],
		parameters: Type.Object({
			fact: Type.String({ description: 'The fact, preference, or decision to remember' }),
			category: Type.String({
				description: 'Category: preferences, projects, technical, personal, context'
			}),
			type: Type.Optional(
				Type.String({
					description: 'Entry type: fact, preference, decision, task, insight (default: fact)'
				})
			)
		}),
		async execute(_toolCallId, params) {
			const db = openDb();
			try {
				const id = crypto.randomUUID();
				const now = Date.now();
				const today = new Date().toISOString().slice(0, 10);
				const entryType = params.type || 'fact';

				db.prepare(
					`INSERT INTO memory_entries (id, day, type, title, content, tags, importance, source, active, created_at)
					VALUES (?, ?, ?, ?, ?, ?, 'high', 'manual', 1, ?)`
				).run(
					id,
					today,
					entryType,
					params.fact.slice(0, 100),
					params.fact,
					JSON.stringify([params.category]),
					now
				);

				return {
					content: [
						{
							type: 'text' as const,
							text: `✓ Saved to memory: "${params.fact.slice(0, 80)}..." [${params.category}]`
						}
					],
					details: { id }
				};
			} finally {
				db.close();
			}
		}
	});

	// --- Inject memory hint into system prompt ---
	pi.on('before_agent_start', async (event) => {
		const db = openDb();
		try {
			// Get key facts
			const facts = db
				.prepare('SELECT fact, category FROM key_facts ORDER BY priority DESC LIMIT 10')
				.all() as KeyFactRow[];

			// Count days
			const dayCount = db
				.prepare('SELECT COUNT(*) as count FROM day_summaries')
				.get() as { count: number };

			const entryCount = db
				.prepare('SELECT COUNT(*) as count FROM memory_entries WHERE active = 1')
				.get() as { count: number };

			let memoryHint = '';
			if (dayCount.count > 0 || entryCount.count > 0) {
				memoryHint = `\n\n[PERSISTENT MEMORY]\nYou have persistent memory spanning ${dayCount.count} days with ${entryCount.count} stored memories.\nUse recall_memory, get_day, list_days tools to access past conversations when relevant.\n`;

				if (facts.length > 0) {
					memoryHint += `\nKey facts:\n`;
					memoryHint += facts.map((f) => `- ${f.fact}`).join('\n');
					memoryHint += '\n';
				}

				memoryHint += `[END PERSISTENT MEMORY]\n`;
			} else {
				memoryHint = `\n\n[PERSISTENT MEMORY]\nYou have persistent memory capabilities. Use save_important to store key facts, preferences, and decisions. Memory tools (recall_memory, list_days, get_day) will help you access past conversations once memories are stored.\n[END PERSISTENT MEMORY]\n`;
			}

			return {
				systemPrompt: event.systemPrompt + memoryHint
			};
		} finally {
			db.close();
		}
	});
}

import { getSqlite } from './db';
import type { MemoryEntry } from '$lib/types';

interface SearchResult {
	entry: MemoryEntry;
	rank: number;
}

const IMPORTANCE_WEIGHT: Record<string, number> = {
	high: 3,
	medium: 2,
	low: 1
};

export function searchMemory(query: string, limit = 10): SearchResult[] {
	const sqlite = getSqlite();

	// Try FTS5 first
	try {
		const ftsResults = sqlite
			.prepare(
				`
			SELECT me.*, rank
			FROM memory_entries_fts fts
			JOIN memory_entries me ON me.rowid = fts.rowid
			WHERE memory_entries_fts MATCH ?
			AND me.active = 1
			ORDER BY rank
			LIMIT ?
		`
			)
			.all(query, limit * 2) as Array<Record<string, unknown>>;

		if (ftsResults.length > 0) {
			return rankResults(ftsResults, limit);
		}
	} catch {
		// FTS query syntax error, fall back to LIKE
	}

	// Fallback: LIKE search
	const words = query
		.split(/\s+/)
		.filter((w) => w.length > 1)
		.map((w) => `%${w}%`);
	if (words.length === 0) return [];

	const conditions = words.map(() => `(title LIKE ? OR content LIKE ? OR tags LIKE ?)`).join(' OR ');
	const params = words.flatMap((w) => [w, w, w]);

	const likeResults = sqlite
		.prepare(
			`
		SELECT *, 0 as rank
		FROM memory_entries
		WHERE active = 1 AND (${conditions})
		LIMIT ?
	`
		)
		.all(...params, limit * 2) as Array<Record<string, unknown>>;

	return rankResults(likeResults, limit);
}

function rankResults(rows: Array<Record<string, unknown>>, limit: number): SearchResult[] {
	const now = Date.now();
	const dayMs = 86400000;

	return rows
		.map((row) => {
			const entry = rowToMemoryEntry(row);
			const ftsRank = Math.abs((row.rank as number) || 1);
			const importanceWeight = IMPORTANCE_WEIGHT[entry.importance] || 1;
			const ageInDays = (now - entry.createdAt) / dayMs;
			const recencyBonus = Math.max(0, 1 - ageInDays / 365); // decay over a year

			return {
				entry,
				rank: ftsRank * importanceWeight * (1 + recencyBonus)
			};
		})
		.sort((a, b) => b.rank - a.rank)
		.slice(0, limit);
}

function rowToMemoryEntry(row: Record<string, unknown>): MemoryEntry {
	return {
		id: row.id as string,
		day: row.day as string,
		type: row.type as MemoryEntry['type'],
		title: row.title as string,
		content: row.content as string,
		tags: JSON.parse((row.tags as string) || '[]'),
		importance: row.importance as MemoryEntry['importance'],
		source: (row.source as MemoryEntry['source']) || 'compression',
		active: (row.active as number) === 1,
		createdAt: row.created_at as number
	};
}

export function getEntriesByDay(day: string): MemoryEntry[] {
	const sqlite = getSqlite();
	const rows = sqlite
		.prepare('SELECT * FROM memory_entries WHERE day = ? AND active = 1 ORDER BY created_at')
		.all(day) as Array<Record<string, unknown>>;
	return rows.map(rowToMemoryEntry);
}

export function listDays(): Array<{ day: string; summary: string; entryCount: number; messageCount: number }> {
	const sqlite = getSqlite();
	const rows = sqlite
		.prepare(
			`
		SELECT ds.day, ds.summary, ds.entry_count, ds.message_count
		FROM day_summaries ds
		ORDER BY ds.day DESC
	`
		)
		.all() as Array<Record<string, unknown>>;

	return rows.map((r) => ({
		day: r.day as string,
		summary: r.summary as string,
		entryCount: r.entry_count as number,
		messageCount: r.message_count as number
	}));
}

export function getKeyFacts(): Array<{ fact: string; category: string | null }> {
	const sqlite = getSqlite();
	const rows = sqlite
		.prepare('SELECT fact, category FROM key_facts ORDER BY priority DESC LIMIT 10')
		.all() as Array<Record<string, unknown>>;

	return rows.map((r) => ({
		fact: r.fact as string,
		category: r.category as string | null
	}));
}

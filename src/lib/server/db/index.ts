import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { resolve } from 'path';
import { mkdirSync } from 'fs';

const DB_PATH = resolve(process.cwd(), 'data', 'chat.db');

let _db: ReturnType<typeof drizzle> | null = null;
let _sqlite: Database.Database | null = null;

export function getDb() {
	if (_db) return _db;

	mkdirSync(resolve(process.cwd(), 'data'), { recursive: true });

	_sqlite = new Database(DB_PATH);
	_sqlite.pragma('journal_mode = WAL');
	_sqlite.pragma('foreign_keys = ON');

	// Create tables
	_sqlite.exec(`
		CREATE TABLE IF NOT EXISTS messages (
			id TEXT PRIMARY KEY,
			day TEXT NOT NULL,
			role TEXT NOT NULL,
			content TEXT NOT NULL,
			thinking TEXT,
			timestamp INTEGER NOT NULL,
			token_estimate INTEGER DEFAULT 0,
			compressed INTEGER DEFAULT 0
		);

		CREATE TABLE IF NOT EXISTS memory_entries (
			id TEXT PRIMARY KEY,
			day TEXT NOT NULL,
			type TEXT NOT NULL,
			title TEXT NOT NULL,
			content TEXT NOT NULL,
			tags TEXT NOT NULL,
			importance TEXT NOT NULL,
			source TEXT DEFAULT 'compression',
			active INTEGER DEFAULT 1,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS day_summaries (
			id TEXT PRIMARY KEY,
			day TEXT NOT NULL UNIQUE,
			summary TEXT NOT NULL,
			entry_count INTEGER NOT NULL,
			message_count INTEGER NOT NULL,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS key_facts (
			id TEXT PRIMARY KEY,
			fact TEXT NOT NULL,
			category TEXT,
			priority INTEGER DEFAULT 0,
			updated_at INTEGER NOT NULL
		);

		-- FTS5 index for memory search
		CREATE VIRTUAL TABLE IF NOT EXISTS memory_entries_fts USING fts5(
			title,
			content,
			tags,
			content='memory_entries',
			content_rowid='rowid'
		);

		-- Triggers to keep FTS in sync
		CREATE TRIGGER IF NOT EXISTS memory_entries_ai AFTER INSERT ON memory_entries BEGIN
			INSERT INTO memory_entries_fts(rowid, title, content, tags)
			VALUES (NEW.rowid, NEW.title, NEW.content, NEW.tags);
		END;

		CREATE TRIGGER IF NOT EXISTS memory_entries_ad AFTER DELETE ON memory_entries BEGIN
			INSERT INTO memory_entries_fts(memory_entries_fts, rowid, title, content, tags)
			VALUES('delete', OLD.rowid, OLD.title, OLD.content, OLD.tags);
		END;

		CREATE TRIGGER IF NOT EXISTS memory_entries_au AFTER UPDATE ON memory_entries BEGIN
			INSERT INTO memory_entries_fts(memory_entries_fts, rowid, title, content, tags)
			VALUES('delete', OLD.rowid, OLD.title, OLD.content, OLD.tags);
			INSERT INTO memory_entries_fts(rowid, title, content, tags)
			VALUES (NEW.rowid, NEW.title, NEW.content, NEW.tags);
		END;

		CREATE INDEX IF NOT EXISTS idx_messages_day ON messages(day);
		CREATE INDEX IF NOT EXISTS idx_memory_entries_day ON memory_entries(day);
		CREATE INDEX IF NOT EXISTS idx_memory_entries_type ON memory_entries(type);
		CREATE INDEX IF NOT EXISTS idx_memory_entries_active ON memory_entries(active);
	`);

	_db = drizzle(_sqlite, { schema });
	return _db;
}

export function getSqlite(): Database.Database {
	if (!_sqlite) getDb();
	return _sqlite!;
}

export function getDbPath(): string {
	return DB_PATH;
}

export type AppDatabase = ReturnType<typeof getDb>;

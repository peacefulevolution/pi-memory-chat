import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const messages = sqliteTable('messages', {
	id: text('id').primaryKey(),
	day: text('day').notNull(),
	role: text('role').notNull(),
	content: text('content').notNull(),
	thinking: text('thinking'),
	timestamp: integer('timestamp').notNull(),
	tokenEstimate: integer('token_estimate').default(0),
	compressed: integer('compressed').default(0)
});

export const memoryEntries = sqliteTable('memory_entries', {
	id: text('id').primaryKey(),
	day: text('day').notNull(),
	type: text('type').notNull(),
	title: text('title').notNull(),
	content: text('content').notNull(),
	tags: text('tags').notNull(), // JSON array
	importance: text('importance').notNull(),
	source: text('source').default('compression'),
	active: integer('active').default(1),
	createdAt: integer('created_at').notNull()
});

export const daySummaries = sqliteTable('day_summaries', {
	id: text('id').primaryKey(),
	day: text('day').notNull().unique(),
	summary: text('summary').notNull(),
	entryCount: integer('entry_count').notNull(),
	messageCount: integer('message_count').notNull(),
	createdAt: integer('created_at').notNull()
});

export const keyFacts = sqliteTable('key_facts', {
	id: text('id').primaryKey(),
	fact: text('fact').notNull(),
	category: text('category'),
	priority: integer('priority').default(0),
	updatedAt: integer('updated_at').notNull()
});

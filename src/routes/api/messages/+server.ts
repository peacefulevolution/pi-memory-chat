import { json } from '@sveltejs/kit';
import { getSqlite } from '$lib/server/db';
import { getChatStartedAt } from '$lib/server/chat-state';

export async function GET({ url }) {
	const day = url.searchParams.get('day');
	const allMessages = url.searchParams.get('all') === 'true';
	const sqlite = getSqlite();

	if (day) {
		// Browsing history — always show all messages for that day
		const messages = sqlite
			.prepare('SELECT * FROM messages WHERE day = ? ORDER BY timestamp')
			.all(day);
		return json({ messages });
	}

	// Chat view: show today's messages, filtered by chat boundary
	const today = new Date().toISOString().slice(0, 10);
	const chatStartedAt = getChatStartedAt();

	let messages;
	if (chatStartedAt > 0 && !allMessages) {
		// Only show messages after the "New Chat" boundary
		messages = sqlite
			.prepare('SELECT * FROM messages WHERE day = ? AND timestamp >= ? ORDER BY timestamp')
			.all(today, chatStartedAt);
	} else {
		messages = sqlite
			.prepare('SELECT * FROM messages WHERE day = ? ORDER BY timestamp')
			.all(today);
	}

	return json({ messages, chatStartedAt });
}

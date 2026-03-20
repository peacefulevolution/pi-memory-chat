import type { Handle } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getPiManager } from '$lib/server/pi';

// Initialize database on startup
getDb();

// Start pi process
const pi = getPiManager();
pi.start().catch((err) => {
	console.error('[hooks] Failed to start pi:', err);
});

// Cleanup on shutdown
process.on('SIGTERM', () => {
	pi.stop();
	process.exit(0);
});
process.on('SIGINT', () => {
	pi.stop();
	process.exit(0);
});

export const handle: Handle = async ({ event, resolve }) => {
	return resolve(event);
};

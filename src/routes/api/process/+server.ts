import { json } from '@sveltejs/kit';
import { getPiManager } from '$lib/server/pi';

export async function GET({ url }) {
	const pi = getPiManager();
	const action = url.searchParams.get('action');

	switch (action) {
		case 'info':
			return json(pi.info);

		case 'logs': {
			const since = parseInt(url.searchParams.get('since') || '0');
			const logs = since
				? pi.logs.filter((l) => l.timestamp > since)
				: pi.logs;
			return json({ logs });
		}

		case 'state': {
			if (!pi.isRunning) {
				return json({ error: 'Pi not running' }, { status: 503 });
			}
			try {
				const state = await pi.getState();
				return json(state);
			} catch (err) {
				return json({ error: `${err}` }, { status: 500 });
			}
		}

		default:
			return json({ error: 'Unknown action. Use: info, logs, state' }, { status: 400 });
	}
}

export async function POST({ request }) {
	const pi = getPiManager();
	const { action } = await request.json();

	switch (action) {
		case 'start':
			if (pi.isRunning) {
				return json({ error: 'Already running' }, { status: 400 });
			}
			await pi.start();
			return json({ success: true, info: pi.info });

		case 'stop':
			if (!pi.isRunning) {
				return json({ error: 'Not running' }, { status: 400 });
			}
			pi.stop();
			return json({ success: true });

		case 'restart':
			await pi.restart();
			return json({ success: true, info: pi.info });

		case 'abort':
			if (!pi.isRunning) {
				return json({ error: 'Not running' }, { status: 400 });
			}
			await pi.abort();
			return json({ success: true });

		case 'new-session':
			if (!pi.isRunning) {
				return json({ error: 'Not running' }, { status: 400 });
			}
			try {
				const result = await pi.newSession();
				return json({ success: true, result });
			} catch (err) {
				return json({ error: `${err}` }, { status: 500 });
			}

		case 'clear-logs':
			pi.clearLogs();
			return json({ success: true });

		default:
			return json(
				{ error: 'Unknown action. Use: start, stop, restart, abort, new-session, clear-logs' },
				{ status: 400 }
			);
	}
}

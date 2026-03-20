import { json } from '@sveltejs/kit';
import { getPiManager } from '$lib/server/pi';

export async function POST() {
	const pi = getPiManager();
	await pi.abort();
	return json({ success: true });
}

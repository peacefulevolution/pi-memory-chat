/**
 * Server-side chat state.
 * Tracks when the current chat session started so the UI
 * only shows messages from the current session after "New Chat".
 * Survives page refreshes (server-side singleton).
 */

let _chatStartedAt: number = 0; // 0 = show all messages

export function getChatStartedAt(): number {
	return _chatStartedAt;
}

export function setChatStartedAt(ts: number): void {
	_chatStartedAt = ts;
}

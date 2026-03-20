export interface ChatMessage {
	id: string;
	day: string;
	role: 'user' | 'assistant';
	content: string;
	thinking?: string | null;
	timestamp: number;
	tokenEstimate: number;
	compressed: boolean;
}

export interface MemoryEntry {
	id: string;
	day: string;
	type: 'topic' | 'decision' | 'preference' | 'fact' | 'task' | 'insight';
	title: string;
	content: string;
	tags: string[];
	importance: 'high' | 'medium' | 'low';
	source: 'compression' | 'manual' | 'mid-conversation';
	active: boolean;
	createdAt: number;
}

export interface DaySummary {
	id: string;
	day: string;
	summary: string;
	entryCount: number;
	messageCount: number;
	createdAt: number;
}

export interface KeyFact {
	id: string;
	fact: string;
	category: string | null;
	priority: number;
	updatedAt: number;
}

export interface SSEEvent {
	type: 'text_delta' | 'thinking_delta' | 'done' | 'error' | 'memory_access';
	data: string;
}

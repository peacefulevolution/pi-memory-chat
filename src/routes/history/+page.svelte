<script lang="ts">
	import Sidebar from '$lib/components/Sidebar.svelte';
	import ChatMessage from '$lib/components/ChatMessage.svelte';

	interface DaySummary {
		day: string;
		summary: string;
		entryCount: number;
		messageCount: number;
	}

	interface MessageRow {
		id: string;
		day: string;
		role: string;
		content: string;
		thinking: string | null;
		timestamp: number;
	}

	let days = $state<DaySummary[]>([]);
	let selectedDay = $state<string | null>(null);
	let dayMessages = $state<MessageRow[]>([]);
	let loading = $state(false);

	$effect(() => {
		loadDays();
	});

	async function loadDays() {
		const res = await fetch('/api/memory?action=days');
		const data = await res.json();
		days = data.days;
	}

	async function selectDay(day: string) {
		selectedDay = day;
		loading = true;
		const res = await fetch(`/api/messages?day=${day}`);
		const data = await res.json();
		dayMessages = data.messages;
		loading = false;
	}
</script>

<div class="flex h-screen">
	<Sidebar currentPage="history" />

	<div class="flex-1 flex min-w-0">
		<!-- Day list -->
		<div class="w-80 border-r border-gray-800 overflow-y-auto bg-gray-900/50 shrink-0">
			<div class="p-4 border-b border-gray-800">
				<h2 class="text-lg font-semibold flex items-center gap-2">
					<span class="i-ph-calendar-dots text-indigo-400"></span>
					History
				</h2>
			</div>

			{#if days.length === 0}
				<div class="p-4 text-sm text-gray-500 text-center">
					No compressed days yet. Chat history will appear here after daily compression.
				</div>
			{/if}

			{#each days as day}
				<button
					class="w-full text-left px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/50 transition-colors cursor-pointer
						{selectedDay === day.day ? 'bg-gray-800 border-l-2 border-l-indigo-500' : ''}"
					onclick={() => selectDay(day.day)}
				>
					<div class="font-medium text-sm">{day.day}</div>
					<div class="text-xs text-gray-500 mt-1 line-clamp-2">{day.summary}</div>
					<div class="text-xs text-gray-600 mt-1">
						{day.messageCount} msgs · {day.entryCount} memories
					</div>
				</button>
			{/each}
		</div>

		<!-- Day detail -->
		<div class="flex-1 overflow-y-auto p-6">
			{#if !selectedDay}
				<div class="flex flex-col items-center justify-center h-full text-gray-500">
					<span class="i-ph-calendar-blank text-5xl mb-3"></span>
					<p>Select a day to view conversations</p>
				</div>
			{:else if loading}
				<div class="flex items-center justify-center h-full text-gray-500">
					<span class="animate-spin i-ph-spinner text-2xl"></span>
				</div>
			{:else}
				<div class="max-w-4xl mx-auto">
					<h3 class="text-xl font-semibold mb-4">{selectedDay}</h3>
					{#each dayMessages as msg}
						<ChatMessage
							message={{
								role: msg.role,
								content: msg.content,
								thinking: msg.thinking,
								timestamp: msg.timestamp
							}}
						/>
					{/each}
					{#if dayMessages.length === 0}
						<p class="text-gray-500 text-sm">No messages found for this day.</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</div>

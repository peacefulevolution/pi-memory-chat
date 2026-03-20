<script lang="ts">
	import ChatMessage from '$lib/components/ChatMessage.svelte';
	import ChatInput from '$lib/components/ChatInput.svelte';
	import DaySeparator from '$lib/components/DaySeparator.svelte';
	import MemoryIndicator from '$lib/components/MemoryIndicator.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';

	interface Message {
		id: string;
		day: string;
		role: string;
		content: string;
		thinking?: string | null;
		timestamp: number;
	}

	let messages = $state<Message[]>([]);
	let isStreaming = $state(false);
	let streamingContent = $state('');
	let streamingThinking = $state('');
	let memoryTool = $state('');
	let memoryActive = $state(false);
	let chatContainer: HTMLDivElement;

	// Load today's messages on mount
	$effect(() => {
		loadMessages();
	});

	async function loadMessages() {
		try {
			const res = await fetch('/api/messages');
			const data = await res.json();
			messages = data.messages.map((m: Record<string, unknown>) => ({
				id: m.id as string,
				day: m.day as string,
				role: m.role as string,
				content: m.content as string,
				thinking: m.thinking as string | null,
				timestamp: m.timestamp as number
			}));
			scrollToBottom();
		} catch (err) {
			console.error('Failed to load messages:', err);
		}
	}

	function scrollToBottom() {
		requestAnimationFrame(() => {
			if (chatContainer) {
				chatContainer.scrollTop = chatContainer.scrollHeight;
			}
		});
	}

	async function sendMessage(content: string) {
		const today = new Date().toISOString().slice(0, 10);

		// Add user message immediately
		const userMsg: Message = {
			id: crypto.randomUUID(),
			day: today,
			role: 'user',
			content,
			timestamp: Date.now()
		};
		messages = [...messages, userMsg];
		isStreaming = true;
		streamingContent = '';
		streamingThinking = '';
		scrollToBottom();

		try {
			const response = await fetch('/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: content })
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}`);
			}

			const reader = response.body!.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			let currentEvent = '';

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				buffer += decoder.decode(value, { stream: true });

				// SSE format: "event: type\ndata: json\n\n"
				// Split on double newline to get complete events
				let eventEnd: number;
				while ((eventEnd = buffer.indexOf('\n\n')) !== -1) {
					const rawEvent = buffer.slice(0, eventEnd);
					buffer = buffer.slice(eventEnd + 2);

					// Parse the event block
					let eventType = '';
					let eventData = '';

					for (const line of rawEvent.split('\n')) {
						if (line.startsWith('event: ')) {
							eventType = line.slice(7);
						} else if (line.startsWith('data: ')) {
							eventData = line.slice(6);
						}
					}

					if (!eventType || !eventData) continue;

					try {
						const data = JSON.parse(eventData);

						switch (eventType) {
							case 'text_delta':
								streamingContent += data.delta;
								scrollToBottom();
								break;
							case 'thinking_delta':
								streamingThinking += data.delta;
								break;
							case 'memory_access':
								memoryTool = data.tool;
								memoryActive = true;
								break;
							case 'memory_result':
								memoryActive = false;
								break;
							case 'done': {
								const assistantMsg: Message = {
									id: crypto.randomUUID(),
									day: today,
									role: 'assistant',
									content: streamingContent,
									thinking: streamingThinking || null,
									timestamp: Date.now()
								};
								messages = [...messages, assistantMsg];
								streamingContent = '';
								streamingThinking = '';
								isStreaming = false;
								memoryActive = false;
								scrollToBottom();
								break;
							}
							case 'error':
								console.error('Stream error:', data.error);
								isStreaming = false;
								memoryActive = false;
								break;
						}
					} catch (e) {
						console.error('Failed to parse SSE data:', eventData, e);
					}
				}
			}
		} catch (err) {
			console.error('Send failed:', err);
			isStreaming = false;
			memoryActive = false;
		}
	}

	async function abortGeneration() {
		try {
			await fetch('/api/abort', { method: 'POST' });
		} catch (err) {
			console.error('Abort failed:', err);
		}
	}

	let showMenu = $state(false);
	let clearing = $state(false);

	let newChatStatus = $state('');

	async function newChat() {
		clearing = true;
		showMenu = false;
		newChatStatus = 'Compressing memories...';
		try {
			const res = await fetch('/api/chat-control', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'new-chat' })
			});
			const data = await res.json();
			messages = [];
			streamingContent = '';
			streamingThinking = '';
			if (data.compressed) {
				newChatStatus = `✓ Saved ${data.entryCount} memories`;
				setTimeout(() => { newChatStatus = ''; }, 3000);
			} else {
				newChatStatus = '';
			}
		} catch (err) {
			console.error('New chat failed:', err);
			newChatStatus = '✗ Failed';
			setTimeout(() => { newChatStatus = ''; }, 3000);
		} finally {
			clearing = false;
		}
	}

	async function clearMessages(day?: string) {
		showMenu = false;
		const confirmMsg = day
			? `Delete all messages for ${day}? Memory entries are kept.`
			: 'Delete today\'s messages from database? Memory entries are kept.';

		if (!confirm(confirmMsg)) return;

		try {
			await fetch('/api/chat-control', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'clear-messages', day })
			});
			if (!day || day === new Date().toISOString().slice(0, 10)) {
				messages = [];
			}
		} catch (err) {
			console.error('Clear messages failed:', err);
		}
	}

	// Group messages by day for separators
	const groupedMessages = $derived(() => {
		const groups: Array<{ type: 'separator'; day: string } | { type: 'message'; message: Message }> = [];
		let lastDay = '';

		for (const msg of messages) {
			if (msg.day !== lastDay) {
				groups.push({ type: 'separator', day: msg.day });
				lastDay = msg.day;
			}
			groups.push({ type: 'message', message: msg });
		}

		return groups;
	});
</script>

<div class="flex h-screen">
	<Sidebar currentPage="chat" />

	<div class="flex-1 flex flex-col min-w-0">
		<!-- Header -->
		<header class="border-b border-gray-800 bg-gray-900/80 backdrop-blur-sm px-6 py-3 flex items-center justify-between shrink-0">
			<div class="flex items-center gap-3">
				<span class="i-ph-brain text-indigo-400 text-xl"></span>
				<h1 class="text-lg font-semibold">Nero Chat</h1>
				<span class="text-xs text-gray-600">{messages.length} messages</span>
			</div>

			<div class="flex items-center gap-2 relative">
				<!-- Status -->
				{#if newChatStatus}
					<span class="text-xs text-indigo-400 animate-pulse">{newChatStatus}</span>
				{/if}

				<!-- New Chat button -->
				<button
					onclick={() => newChat()}
					disabled={isStreaming || clearing}
					class="btn-ghost text-sm flex items-center gap-1.5"
					title="Compress memories & start fresh chat"
				>
					<span class="i-ph-plus-circle text-base"></span>
					{clearing ? 'Saving...' : 'New Chat'}
				</button>

				<!-- Menu -->
				<button
					onclick={() => showMenu = !showMenu}
					class="btn-ghost !px-2 text-sm"
					title="More options"
				>
					<span class="i-ph-dots-three-vertical text-base"></span>
				</button>

				{#if showMenu}
					<div
						class="absolute right-0 top-full mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-50 py-1 min-w-[220px]"
					>
						<button
							class="w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-700 cursor-pointer flex items-center gap-2"
							onclick={() => clearMessages()}
						>
							<span class="i-ph-trash text-base text-amber-400"></span>
							Delete Today's Messages
							<span class="text-xs text-gray-500 ml-auto">from DB</span>
						</button>

						<button
							class="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-gray-700 cursor-pointer flex items-center gap-2"
							onclick={() => clearMessages('all')}
						>
							<span class="i-ph-trash text-base"></span>
							Delete All Messages
							<span class="text-xs text-gray-500 ml-auto">keeps memories</span>
						</button>
					</div>
				{/if}
			</div>
		</header>

		<!-- Click outside to close menu -->
		{#if showMenu}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<div class="fixed inset-0 z-40" onclick={() => showMenu = false}></div>
		{/if}

		<!-- Messages -->
		<div bind:this={chatContainer} class="flex-1 overflow-y-auto px-6 py-4">
			<div class="max-w-4xl mx-auto">
				{#if messages.length === 0 && !isStreaming}
					<div class="flex flex-col items-center justify-center h-full text-center py-20">
						<span class="i-ph-brain text-6xl text-gray-700 mb-4"></span>
						<h2 class="text-xl font-medium text-gray-500 mb-2">Start a conversation</h2>
						<p class="text-sm text-gray-600 max-w-md">
							Pi has persistent memory. It can recall past conversations, save important facts,
							and build context over time.
						</p>
					</div>
				{/if}

				{#each groupedMessages() as item}
					{#if item.type === 'separator'}
						<DaySeparator day={item.day} />
					{:else}
						<ChatMessage message={item.message} showThinking={true} />
					{/if}
				{/each}

				<!-- Streaming message -->
				{#if isStreaming && streamingContent}
					<MemoryIndicator tool={memoryTool} active={memoryActive} />
					<ChatMessage
						message={{
							role: 'assistant',
							content: streamingContent,
							thinking: streamingThinking,
							timestamp: Date.now()
						}}
						showThinking={true}
					/>
				{:else if isStreaming}
					<MemoryIndicator tool={memoryTool} active={memoryActive} />
					<div class="flex justify-start mb-4">
						<div class="bg-gray-800 border border-gray-700 rounded-2xl rounded-bl-md px-4 py-3">
							<div class="flex gap-1">
								<span class="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style="animation-delay: 0ms"></span>
								<span class="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style="animation-delay: 150ms"></span>
								<span class="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style="animation-delay: 300ms"></span>
							</div>
						</div>
					</div>
				{/if}
			</div>
		</div>

		<!-- Input -->
		<ChatInput {isStreaming} onSend={sendMessage} onAbort={abortGeneration} />
	</div>
</div>

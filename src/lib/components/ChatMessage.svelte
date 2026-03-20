<script lang="ts">
	import Markdown from './Markdown.svelte';

	let { message, showThinking = false }: {
		message: { role: string; content: string; thinking?: string | null; timestamp: number };
		showThinking?: boolean;
	} = $props();

	const isUser = $derived(message.role === 'user');
	const time = $derived(new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

	let thinkingExpanded = $state(false);
	let hiddenExpanded = $state(false);

	/**
	 * Clean assistant content:
	 * - Strip raw JSON blocks (compression output, key facts)
	 * - Strip frame summaries / tool dumps
	 * Returns { clean, hidden } where hidden is the stripped content
	 */
	function filterContent(raw: string): { clean: string; hidden: string } {
		let clean = raw;
		const hiddenParts: string[] = [];

		// Remove raw JSON objects (compression/key-facts output)
		clean = clean.replace(/```json\s*\n?\{[\s\S]*?\}\s*\n?```/g, (match) => {
			hiddenParts.push(match);
			return '';
		});
		clean = clean.replace(/```json\s*\n?\[[\s\S]*?\]\s*\n?```/g, (match) => {
			hiddenParts.push(match);
			return '';
		});

		// Remove loose JSON blocks not in code fences
		clean = clean.replace(/^\s*\{[\s\S]*?"entries"\s*:\s*\[[\s\S]*?\}\s*$/gm, (match) => {
			hiddenParts.push(match);
			return '';
		});
		clean = clean.replace(/^\s*\[\s*\{[\s\S]*?"fact"\s*:[\s\S]*?\]\s*$/gm, (match) => {
			hiddenParts.push(match);
			return '';
		});

		// Remove "Here's the summary from the frames:" sections
		clean = clean.replace(/Here'?s the summary from the frames:[\s\S]*?(?=\n\n[A-Z]|\n\n---|\n\n##|$)/gi, (match) => {
			hiddenParts.push(match);
			return '';
		});

		// Remove tool output markers
		clean = clean.replace(/=== EXISTING MEMORIES ===[\s\S]*?=== CONVERSATIONS TO COMPRESS ===/g, (match) => {
			hiddenParts.push(match);
			return '';
		});

		// Clean up excessive blank lines left behind
		clean = clean.replace(/\n{3,}/g, '\n\n').trim();

		return {
			clean,
			hidden: hiddenParts.join('\n\n---\n\n')
		};
	}

	const filtered = $derived(!isUser ? filterContent(message.content) : null);
	const displayContent = $derived(isUser ? message.content : (filtered?.clean || message.content));
	const hasHidden = $derived(filtered ? filtered.hidden.length > 0 : false);
</script>

<div class="flex {isUser ? 'justify-end' : 'justify-start'} mb-4">
	<div class="max-w-[80%] {isUser ? 'order-2' : 'order-1'}">
		{#if showThinking && message.thinking}
			<button
				class="text-xs text-gray-500 mb-1 hover:text-gray-300 cursor-pointer flex items-center gap-1"
				onclick={() => thinkingExpanded = !thinkingExpanded}
			>
				<span class="i-ph-brain text-sm"></span>
				{thinkingExpanded ? 'Hide' : 'Show'} thinking
			</button>
			{#if thinkingExpanded}
				<div class="text-xs text-gray-500 bg-gray-800/50 rounded-lg p-3 mb-2 border border-gray-700/50 whitespace-pre-wrap">
					{message.thinking}
				</div>
			{/if}
		{/if}
		<div class="{isUser
			? 'bg-indigo-600 text-white rounded-2xl rounded-br-md'
			: 'bg-gray-800 text-gray-100 rounded-2xl rounded-bl-md border border-gray-700'
		} px-4 py-3 shadow-sm">
			{#if isUser}
				<div class="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.content}</div>
			{:else}
				<Markdown content={displayContent} />
			{/if}
		</div>

		<div class="flex items-center gap-2 mt-1">
			<span class="text-xs text-gray-600 {isUser ? 'text-right flex-1' : ''}">{time}</span>
			{#if hasHidden && !isUser}
				<button
					class="text-xs text-gray-600 hover:text-gray-400 cursor-pointer flex items-center gap-1"
					onclick={() => hiddenExpanded = !hiddenExpanded}
				>
					<span class="i-ph-eye text-sm"></span>
					{hiddenExpanded ? 'Hide' : 'Show'} raw output
				</button>
			{/if}
		</div>

		{#if hiddenExpanded && filtered?.hidden}
			<div class="mt-2 text-xs text-gray-500 bg-gray-900 rounded-lg p-3 border border-gray-800 max-h-60 overflow-y-auto">
				<pre class="whitespace-pre-wrap break-all font-mono">{filtered.hidden}</pre>
			</div>
		{/if}
	</div>
</div>

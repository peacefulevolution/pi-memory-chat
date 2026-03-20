<script lang="ts">
	let {
		onSend,
		onAbort,
		isStreaming = false,
		disabled = false
	}: {
		onSend: (message: string) => void;
		onAbort: () => void;
		isStreaming?: boolean;
		disabled?: boolean;
	} = $props();

	let input = $state('');
	let textarea: HTMLTextAreaElement;

	function handleSubmit() {
		const msg = input.trim();
		if (!msg || isStreaming || disabled) return;
		onSend(msg);
		input = '';
		if (textarea) {
			textarea.style.height = 'auto';
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			handleSubmit();
		}
	}

	function autoResize(e: Event) {
		const target = e.target as HTMLTextAreaElement;
		target.style.height = 'auto';
		target.style.height = Math.min(target.scrollHeight, 200) + 'px';
	}
</script>

<div class="border-t border-gray-700 bg-gray-900 p-4">
	<div class="max-w-4xl mx-auto flex gap-3 items-end">
		<textarea
			bind:this={textarea}
			bind:value={input}
			onkeydown={handleKeydown}
			oninput={autoResize}
			placeholder="Type a message... (Shift+Enter for newline)"
			rows="1"
			disabled={disabled}
			class="flex-1 resize-none input-field !py-3 !rounded-xl min-h-[48px] max-h-[200px]"
		></textarea>

		{#if isStreaming}
			<button
				onclick={onAbort}
				class="btn-danger !rounded-xl h-12 w-12 flex items-center justify-center shrink-0"
				title="Stop generating"
			>
				<span class="i-ph-stop-fill text-lg"></span>
			</button>
		{:else}
			<button
				onclick={handleSubmit}
				disabled={!input.trim() || disabled}
				class="btn-primary !rounded-xl h-12 w-12 flex items-center justify-center shrink-0"
				title="Send message"
			>
				<span class="i-ph-paper-plane-right-fill text-lg"></span>
			</button>
		{/if}
	</div>
</div>

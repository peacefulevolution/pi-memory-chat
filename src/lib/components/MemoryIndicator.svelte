<script lang="ts">
	let { tool, active = false }: { tool: string; active?: boolean } = $props();

	const label = $derived(() => {
		switch (tool) {
			case 'recall_memory': return 'Recalling...';
			case 'get_day': return 'Reading day...';
			case 'list_days': return 'Browsing history...';
			case 'save_important': return 'Saving memory...';
			default: return 'Accessing memory...';
		}
	});
</script>

{#if active}
	<div class="flex items-center gap-2 text-xs text-indigo-400 py-1 px-3 animate-pulse">
		<span class="i-ph-brain text-sm"></span>
		<span>{label()}</span>
	</div>
{/if}

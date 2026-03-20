<script lang="ts">
	let { day }: { day: string } = $props();

	const label = $derived(() => {
		const today = new Date().toISOString().slice(0, 10);
		const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
		if (day === today) return 'Today';
		if (day === yesterday) return 'Yesterday';
		return new Date(day + 'T00:00:00').toLocaleDateString(undefined, {
			weekday: 'long',
			month: 'long',
			day: 'numeric'
		});
	});
</script>

<div class="flex items-center gap-4 py-4">
	<div class="flex-1 h-px bg-gray-700"></div>
	<span class="text-xs text-gray-500 font-medium uppercase tracking-wider">{label()}</span>
	<div class="flex-1 h-px bg-gray-700"></div>
</div>

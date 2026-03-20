<script lang="ts">
	import '@unocss/reset/tailwind.css';
	import 'virtual:uno.css';

	let { children } = $props();
</script>

<div class="min-h-screen bg-gray-950 text-gray-100">
	{@render children()}
</div>

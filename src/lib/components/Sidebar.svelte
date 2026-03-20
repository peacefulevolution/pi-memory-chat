<script lang="ts">
	let { currentPage = 'chat' }: { currentPage?: string } = $props();
</script>

<nav class="w-16 bg-gray-900 border-r border-gray-800 flex flex-col items-center py-4 gap-2 shrink-0">
	<a
		href="/"
		class="w-10 h-10 rounded-xl flex items-center justify-center transition-colors
			{currentPage === 'chat' ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'}"
		title="Chat"
	>
		<span class="i-ph-chat-circle-text text-xl"></span>
	</a>

	<a
		href="/history"
		class="w-10 h-10 rounded-xl flex items-center justify-center transition-colors
			{currentPage === 'history' ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'}"
		title="History"
	>
		<span class="i-ph-calendar-dots text-xl"></span>
	</a>

	<a
		href="/memory"
		class="w-10 h-10 rounded-xl flex items-center justify-center transition-colors
			{currentPage === 'memory' ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'}"
		title="Memory"
	>
		<span class="i-ph-brain text-xl"></span>
	</a>

	<!-- Spacer -->
	<div class="flex-1"></div>

	<a
		href="/process"
		class="w-10 h-10 rounded-xl flex items-center justify-center transition-colors
			{currentPage === 'process' ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'}"
		title="Process Control"
	>
		<span class="i-ph-terminal text-xl"></span>
	</a>
</nav>

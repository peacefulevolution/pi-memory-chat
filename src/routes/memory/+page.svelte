<script lang="ts">
	import Sidebar from '$lib/components/Sidebar.svelte';

	interface MemoryEntryRow {
		id: string;
		day: string;
		type: string;
		title: string;
		content: string;
		tags: string;
		importance: string;
		source: string;
		active: number;
		created_at: number;
	}

	interface Stats {
		totalEntries: number;
		totalDays: number;
		totalMessages: number;
		byType: Array<{ type: string; count: number }>;
		byImportance: Array<{ importance: string; count: number }>;
	}

	interface KeyFact {
		fact: string;
		category: string | null;
	}

	let entries = $state<MemoryEntryRow[]>([]);
	let stats = $state<Stats | null>(null);
	let keyFacts = $state<KeyFact[]>([]);
	let searchQuery = $state('');
	let filterType = $state('');
	let loading = $state(false);
	let compressDay = $state('');
	let compressing = $state(false);
	let activeTab = $state<'entries' | 'facts' | 'stats'>('entries');

	$effect(() => {
		loadStats();
		loadKeyFacts();
		loadEntries();
	});

	async function loadStats() {
		const res = await fetch('/api/memory?action=stats');
		stats = await res.json();
	}

	async function loadKeyFacts() {
		const res = await fetch('/api/memory?action=key-facts');
		const data = await res.json();
		keyFacts = data.facts;
	}

	async function loadEntries() {
		let url = '/api/memory?action=entries';
		if (filterType) url += `&type=${filterType}`;
		const res = await fetch(url);
		const data = await res.json();
		entries = data.entries;
	}

	async function searchMemories() {
		if (!searchQuery.trim()) {
			loadEntries();
			return;
		}
		loading = true;
		const res = await fetch(`/api/memory?action=search&q=${encodeURIComponent(searchQuery)}`);
		const data = await res.json();
		entries = data.results.map((r: { entry: MemoryEntryRow }) => r.entry);
		loading = false;
	}

	async function deleteEntry(id: string) {
		await fetch('/api/memory', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'delete-entry', id })
		});
		entries = entries.filter((e) => e.id !== id);
		loadStats();
	}

	async function triggerCompression() {
		if (!compressDay) return;
		compressing = true;
		try {
			const res = await fetch('/api/memory', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'compress', day: compressDay })
			});
			const data = await res.json();
			if (data.success) {
				alert(`Compressed! ${data.entryCount} memories extracted.`);
				loadEntries();
				loadStats();
			} else {
				alert(`Error: ${data.error}`);
			}
		} finally {
			compressing = false;
		}
	}

	async function rebuildKeyFacts() {
		loading = true;
		try {
			const res = await fetch('/api/memory', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'rebuild-key-facts' })
			});
			const data = await res.json();
			if (data.success) {
				loadKeyFacts();
			}
		} finally {
			loading = false;
		}
	}

	const typeColors: Record<string, string> = {
		topic: 'bg-blue-500/20 text-blue-300',
		decision: 'bg-amber-500/20 text-amber-300',
		preference: 'bg-purple-500/20 text-purple-300',
		fact: 'bg-green-500/20 text-green-300',
		task: 'bg-red-500/20 text-red-300',
		insight: 'bg-cyan-500/20 text-cyan-300'
	};

	const importanceColors: Record<string, string> = {
		high: 'text-red-400',
		medium: 'text-amber-400',
		low: 'text-gray-500'
	};

	function parseTags(tagsJson: string): string[] {
		try {
			return JSON.parse(tagsJson);
		} catch {
			return [];
		}
	}
</script>

<div class="flex h-screen">
	<Sidebar currentPage="memory" />

	<div class="flex-1 overflow-y-auto">
		<div class="max-w-6xl mx-auto p-6">
			<!-- Header -->
			<div class="flex items-center justify-between mb-6">
				<div class="flex items-center gap-3">
					<span class="i-ph-brain text-indigo-400 text-2xl"></span>
					<h1 class="text-2xl font-bold">Memory Inspector</h1>
				</div>
				{#if stats}
					<div class="flex gap-4 text-sm text-gray-500">
						<span>{stats.totalEntries} memories</span>
						<span>{stats.totalDays} days</span>
						<span>{stats.totalMessages} messages</span>
					</div>
				{/if}
			</div>

			<!-- Tabs -->
			<div class="flex gap-1 mb-6 border-b border-gray-800">
				{#each ['entries', 'facts', 'stats'] as tab}
					<button
						class="px-4 py-2 text-sm font-medium transition-colors cursor-pointer border-b-2
							{activeTab === tab ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-500 hover:text-gray-300'}"
						onclick={() => activeTab = tab as typeof activeTab}
					>
						{tab.charAt(0).toUpperCase() + tab.slice(1)}
					</button>
				{/each}
			</div>

			{#if activeTab === 'entries'}
				<!-- Search & Filter -->
				<div class="flex gap-3 mb-6">
					<div class="flex-1 flex gap-2">
						<input
							type="text"
							bind:value={searchQuery}
							placeholder="Search memories..."
							class="input-field !w-auto flex-1"
							onkeydown={(e) => e.key === 'Enter' && searchMemories()}
						/>
						<button onclick={searchMemories} class="btn-primary">Search</button>
					</div>
					<select
						bind:value={filterType}
						onchange={() => { searchQuery = ''; loadEntries(); }}
						class="input-field !w-auto"
					>
						<option value="">All types</option>
						<option value="topic">Topics</option>
						<option value="decision">Decisions</option>
						<option value="preference">Preferences</option>
						<option value="fact">Facts</option>
						<option value="task">Tasks</option>
						<option value="insight">Insights</option>
					</select>
				</div>

				<!-- Entries -->
				<div class="space-y-3">
					{#each entries as entry}
						<div class="card !p-4">
							<div class="flex items-start justify-between gap-4">
								<div class="flex-1 min-w-0">
									<div class="flex items-center gap-2 mb-2 flex-wrap">
										<span class="text-xs px-2 py-0.5 rounded-full {typeColors[entry.type] || 'bg-gray-700 text-gray-300'}">
											{entry.type}
										</span>
										<span class="text-xs {importanceColors[entry.importance]}">
											{entry.importance}
										</span>
										<span class="text-xs text-gray-600">{entry.day}</span>
										<span class="text-xs text-gray-700">{entry.source}</span>
									</div>
									<h3 class="font-medium text-sm mb-1">{entry.title}</h3>
									<p class="text-sm text-gray-400">{entry.content}</p>
									<div class="flex gap-1 mt-2 flex-wrap">
										{#each parseTags(entry.tags) as tag}
											<span class="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-500">{tag}</span>
										{/each}
									</div>
								</div>
								<button
									onclick={() => deleteEntry(entry.id)}
									class="text-gray-600 hover:text-red-400 transition-colors shrink-0 cursor-pointer"
									title="Delete entry"
								>
									<span class="i-ph-trash text-sm"></span>
								</button>
							</div>
						</div>
					{/each}

					{#if entries.length === 0}
						<div class="text-center py-12 text-gray-500">
							<span class="i-ph-brain text-4xl mb-3 block mx-auto"></span>
							<p>No memory entries yet</p>
						</div>
					{/if}
				</div>

			{:else if activeTab === 'facts'}
				<!-- Key Facts -->
				<div class="mb-4 flex justify-between items-center">
					<p class="text-sm text-gray-500">
						These facts are always available to pi in the system prompt (~300 tokens).
					</p>
					<button onclick={rebuildKeyFacts} class="btn-ghost text-sm" disabled={loading}>
						{loading ? 'Rebuilding...' : 'Rebuild from memories'}
					</button>
				</div>
				<div class="space-y-2">
					{#each keyFacts as fact}
						<div class="card !p-3 flex items-start gap-3">
							<span class="i-ph-star text-amber-400 shrink-0 mt-0.5"></span>
							<div>
								<p class="text-sm">{fact.fact}</p>
								{#if fact.category}
									<span class="text-xs text-gray-600 mt-1">{fact.category}</span>
								{/if}
							</div>
						</div>
					{/each}
					{#if keyFacts.length === 0}
						<p class="text-sm text-gray-500 text-center py-8">No key facts yet. They'll be generated after daily compression.</p>
					{/if}
				</div>

			{:else if activeTab === 'stats'}
				<!-- Stats & Actions -->
				{#if stats}
					<div class="grid grid-cols-3 gap-4 mb-6">
						<div class="card text-center">
							<div class="text-3xl font-bold text-indigo-400">{stats.totalEntries}</div>
							<div class="text-sm text-gray-500 mt-1">Memory Entries</div>
						</div>
						<div class="card text-center">
							<div class="text-3xl font-bold text-indigo-400">{stats.totalDays}</div>
							<div class="text-sm text-gray-500 mt-1">Days Compressed</div>
						</div>
						<div class="card text-center">
							<div class="text-3xl font-bold text-indigo-400">{stats.totalMessages}</div>
							<div class="text-sm text-gray-500 mt-1">Total Messages</div>
						</div>
					</div>

					<div class="grid grid-cols-2 gap-4 mb-6">
						<div class="card">
							<h3 class="font-medium mb-3">By Type</h3>
							{#each stats.byType as item}
								<div class="flex justify-between text-sm py-1">
									<span class="text-gray-400">{item.type}</span>
									<span>{item.count}</span>
								</div>
							{/each}
						</div>
						<div class="card">
							<h3 class="font-medium mb-3">By Importance</h3>
							{#each stats.byImportance as item}
								<div class="flex justify-between text-sm py-1">
									<span class="{importanceColors[item.importance]}">{item.importance}</span>
									<span>{item.count}</span>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Manual compression -->
				<div class="card">
					<h3 class="font-medium mb-3">Manual Compression</h3>
					<p class="text-sm text-gray-500 mb-3">
						Compress a specific day's conversations into memory entries.
					</p>
					<div class="flex gap-3">
						<input
							type="date"
							bind:value={compressDay}
							class="input-field !w-auto"
						/>
						<button
							onclick={triggerCompression}
							disabled={!compressDay || compressing}
							class="btn-primary"
						>
							{compressing ? 'Compressing...' : 'Compress Day'}
						</button>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>

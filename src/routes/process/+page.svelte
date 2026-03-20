<script lang="ts">
	import Sidebar from '$lib/components/Sidebar.svelte';

	interface ProcessInfo {
		running: boolean;
		pid: number | null;
		uptime: number | null;
		startedAt: number | null;
		restartCount: number;
		logCount: number;
		extensionPath: string;
		dbPath: string;
	}

	interface LogEntry {
		timestamp: number;
		source: 'stdout' | 'stderr' | 'system';
		message: string;
	}

	interface PiState {
		data?: {
			model?: { name?: string; provider?: string; id?: string };
			thinkingLevel?: string;
			isStreaming?: boolean;
			isCompacting?: boolean;
			sessionFile?: string;
			messageCount?: number;
			autoCompactionEnabled?: boolean;
		};
	}

	let info = $state<ProcessInfo | null>(null);
	let logs = $state<LogEntry[]>([]);
	let piState = $state<PiState | null>(null);
	let autoScroll = $state(true);
	let logFilter = $state<'all' | 'stdout' | 'stderr' | 'system'>('all');
	let polling = $state(true);
	let logContainer: HTMLDivElement;
	let lastLogTimestamp = 0;

	$effect(() => {
		loadInfo();
		loadLogs();
		loadState();

		const interval = setInterval(() => {
			if (polling) {
				loadInfo();
				pollLogs();
				loadState();
			}
		}, 2000);

		return () => clearInterval(interval);
	});

	async function loadInfo() {
		try {
			const res = await fetch('/api/process?action=info');
			info = await res.json();
		} catch { /* ignore */ }
	}

	async function loadLogs() {
		try {
			const res = await fetch('/api/process?action=logs');
			const data = await res.json();
			logs = data.logs;
			if (logs.length > 0) {
				lastLogTimestamp = logs[logs.length - 1].timestamp;
			}
			scrollLogs();
		} catch { /* ignore */ }
	}

	async function pollLogs() {
		try {
			const res = await fetch(`/api/process?action=logs&since=${lastLogTimestamp}`);
			const data = await res.json();
			if (data.logs.length > 0) {
				logs = [...logs, ...data.logs];
				lastLogTimestamp = data.logs[data.logs.length - 1].timestamp;
				// Keep last 500
				if (logs.length > 500) logs = logs.slice(-500);
				scrollLogs();
			}
		} catch { /* ignore */ }
	}

	async function loadState() {
		try {
			const res = await fetch('/api/process?action=state');
			if (res.ok) {
				piState = await res.json();
			} else {
				piState = null;
			}
		} catch {
			piState = null;
		}
	}

	function scrollLogs() {
		if (autoScroll) {
			requestAnimationFrame(() => {
				if (logContainer) {
					logContainer.scrollTop = logContainer.scrollHeight;
				}
			});
		}
	}

	async function doAction(action: string) {
		try {
			await fetch('/api/process', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action })
			});
			await loadInfo();
			if (action === 'clear-logs') {
				logs = [];
				lastLogTimestamp = 0;
				await loadLogs();
			}
		} catch (err) {
			console.error('Action failed:', err);
		}
	}

	function formatUptime(ms: number | null): string {
		if (!ms) return '—';
		const secs = Math.floor(ms / 1000);
		const mins = Math.floor(secs / 60);
		const hrs = Math.floor(mins / 60);
		if (hrs > 0) return `${hrs}h ${mins % 60}m`;
		if (mins > 0) return `${mins}m ${secs % 60}s`;
		return `${secs}s`;
	}

	function formatTime(ts: number): string {
		return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
	}

	const filteredLogs = $derived(
		logFilter === 'all' ? logs : logs.filter((l) => l.source === logFilter)
	);

	const sourceColors: Record<string, string> = {
		stdout: 'text-green-400',
		stderr: 'text-red-400',
		system: 'text-blue-400'
	};
</script>

<div class="flex h-screen">
	<Sidebar currentPage="process" />

	<div class="flex-1 flex flex-col min-w-0">
		<!-- Header -->
		<header class="border-b border-gray-800 bg-gray-900/80 backdrop-blur-sm px-6 py-3 shrink-0">
			<div class="flex items-center justify-between">
				<div class="flex items-center gap-3">
					<span class="i-ph-terminal text-indigo-400 text-xl"></span>
					<h1 class="text-lg font-semibold">Process Control</h1>
					{#if info}
						<span class="flex items-center gap-1.5 text-sm {info.running ? 'text-green-400' : 'text-red-400'}">
							<span class="w-2 h-2 rounded-full {info.running ? 'bg-green-400' : 'bg-red-400'}"></span>
							{info.running ? 'Running' : 'Stopped'}
						</span>
					{/if}
				</div>

				<!-- Actions -->
				<div class="flex gap-2">
					{#if info?.running}
						<button onclick={() => doAction('abort')} class="btn-ghost text-sm" title="Abort current generation">
							<span class="i-ph-stop-circle text-base mr-1"></span> Abort
						</button>
						<button onclick={() => doAction('new-session')} class="btn-ghost text-sm" title="New pi session">
							<span class="i-ph-plus-circle text-base mr-1"></span> New Session
						</button>
						<button onclick={() => doAction('restart')} class="btn-ghost text-sm" title="Restart pi process">
							<span class="i-ph-arrow-clockwise text-base mr-1"></span> Restart
						</button>
						<button onclick={() => doAction('stop')} class="btn-danger text-sm" title="Stop pi process">
							<span class="i-ph-power text-base mr-1"></span> Stop
						</button>
					{:else}
						<button onclick={() => doAction('start')} class="btn-primary text-sm" title="Start pi process">
							<span class="i-ph-play text-base mr-1"></span> Start
						</button>
					{/if}
				</div>
			</div>
		</header>

		<!-- Info Cards -->
		<div class="px-6 py-4 border-b border-gray-800 bg-gray-900/30 shrink-0">
			<div class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
				<div class="card !p-3">
					<div class="text-xs text-gray-500 mb-1">PID</div>
					<div class="text-sm font-mono">{info?.pid ?? '—'}</div>
				</div>
				<div class="card !p-3">
					<div class="text-xs text-gray-500 mb-1">Uptime</div>
					<div class="text-sm font-mono">{formatUptime(info?.uptime ?? null)}</div>
				</div>
				<div class="card !p-3">
					<div class="text-xs text-gray-500 mb-1">Restarts</div>
					<div class="text-sm font-mono">{info?.restartCount ?? 0}</div>
				</div>
				<div class="card !p-3">
					<div class="text-xs text-gray-500 mb-1">Model</div>
					<div class="text-sm font-mono truncate" title={piState?.data?.model?.id}>
						{piState?.data?.model?.name ?? '—'}
					</div>
				</div>
				<div class="card !p-3">
					<div class="text-xs text-gray-500 mb-1">Streaming</div>
					<div class="text-sm font-mono">{piState?.data?.isStreaming ? '⚡ Yes' : 'No'}</div>
				</div>
				<div class="card !p-3">
					<div class="text-xs text-gray-500 mb-1">Messages</div>
					<div class="text-sm font-mono">{piState?.data?.messageCount ?? '—'}</div>
				</div>
			</div>

			{#if info}
				<div class="mt-3 flex gap-4 text-xs text-gray-600">
					<span class="truncate" title={info.extensionPath}>
						<span class="text-gray-500">ext:</span> {info.extensionPath}
					</span>
					<span class="truncate" title={info.dbPath}>
						<span class="text-gray-500">db:</span> {info.dbPath}
					</span>
				</div>
			{/if}
		</div>

		<!-- Log Controls -->
		<div class="px-6 py-2 border-b border-gray-800 flex items-center justify-between shrink-0">
			<div class="flex gap-1">
				{#each ['all', 'stdout', 'stderr', 'system'] as filter}
					<button
						class="px-3 py-1 text-xs rounded-md transition-colors cursor-pointer
							{logFilter === filter ? 'bg-gray-700 text-gray-200' : 'text-gray-500 hover:text-gray-300'}"
						onclick={() => logFilter = filter as typeof logFilter}
					>
						{filter}
					</button>
				{/each}
			</div>
			<div class="flex items-center gap-3">
				<label class="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer">
					<input type="checkbox" bind:checked={autoScroll} class="accent-indigo-500" />
					Auto-scroll
				</label>
				<label class="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer">
					<input type="checkbox" bind:checked={polling} class="accent-indigo-500" />
					Live
				</label>
				<button
					onclick={() => doAction('clear-logs')}
					class="text-xs text-gray-500 hover:text-gray-300 cursor-pointer"
				>
					Clear logs
				</button>
			</div>
		</div>

		<!-- Logs -->
		<div
			bind:this={logContainer}
			class="flex-1 overflow-y-auto bg-gray-950 font-mono text-xs p-4"
		>
			{#if filteredLogs.length === 0}
				<div class="text-gray-600 text-center py-8">No logs yet</div>
			{/if}

			{#each filteredLogs as log}
				<div class="flex gap-3 py-0.5 hover:bg-gray-900/50">
					<span class="text-gray-600 shrink-0 select-none">{formatTime(log.timestamp)}</span>
					<span class="shrink-0 w-12 text-right select-none {sourceColors[log.source]}">{log.source}</span>
					<span class="text-gray-300 whitespace-pre-wrap break-all">{log.message}</span>
				</div>
			{/each}
		</div>
	</div>
</div>

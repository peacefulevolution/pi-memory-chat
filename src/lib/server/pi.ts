import { spawn, execSync, type ChildProcess } from 'child_process';
import { resolve } from 'path';
import { existsSync } from 'fs';
import { getDbPath } from './db';

export interface PiEvent {
	type: string;
	[key: string]: unknown;
}

export interface LogEntry {
	timestamp: number;
	source: 'stdout' | 'stderr' | 'system';
	message: string;
}

export interface ProcessInfo {
	running: boolean;
	pid: number | null;
	uptime: number | null;
	startedAt: number | null;
	restartCount: number;
	logCount: number;
	extensionPath: string;
	dbPath: string;
}

type EventCallback = (event: PiEvent) => void;

const MAX_LOG_LINES = 500;

/**
 * Find the pi binary. Checks common locations since Tauri may not
 * inherit the full shell PATH (e.g. mise/nvm paths).
 */
function findPiBinary(): string {
	// 1. Try which (works if PATH is correct)
	try {
		const found = execSync('which pi 2>/dev/null', { encoding: 'utf-8' }).trim();
		if (found && existsSync(found)) return found;
	} catch { /* not in PATH */ }

	// 2. Common mise/node locations
	const home = process.env.HOME || '';
	const candidates = [
		resolve(home, '.local/share/mise/shims/pi'),
		resolve(home, '.local/share/mise/installs/node/25.2.1/bin/pi'),
		resolve(home, '.local/bin/pi'),
		resolve(home, '.nvm/versions/node', '*/bin/pi'),
		'/usr/local/bin/pi',
		'/usr/bin/pi',
	];

	for (const candidate of candidates) {
		if (existsSync(candidate)) return candidate;
	}

	// 3. Try resolving through mise shims
	try {
		const found = execSync('mise which pi 2>/dev/null', { encoding: 'utf-8' }).trim();
		if (found && existsSync(found)) return found;
	} catch { /* mise not available */ }

	// 4. Fallback — hope it's in PATH at runtime
	return 'pi';
}

class PiRpcManager {
	private process: ChildProcess | null = null;
	private buffer = '';
	private listeners: Set<EventCallback> = new Set();
	private responseWaiters: Map<string, (response: PiEvent) => void> = new Map();
	private requestId = 0;
	private restarting = false;
	private _startedAt: number | null = null;
	private _restartCount = 0;
	private _autoRestart = true;
	private _logs: LogEntry[] = [];
	private _extensionPath: string;
	private _dbPath: string;

	constructor() {
		this._extensionPath = resolve(process.cwd(), 'src', 'extensions', 'memory-extension.ts');
		this._dbPath = getDbPath();
	}

	get isRunning(): boolean {
		return this.process !== null && !this.process.killed;
	}

	get logs(): LogEntry[] {
		return this._logs;
	}

	get info(): ProcessInfo {
		return {
			running: this.isRunning,
			pid: this.process?.pid ?? null,
			uptime: this._startedAt ? Date.now() - this._startedAt : null,
			startedAt: this._startedAt,
			restartCount: this._restartCount,
			logCount: this._logs.length,
			extensionPath: this._extensionPath,
			dbPath: this._dbPath
		};
	}

	private addLog(source: LogEntry['source'], message: string) {
		this._logs.push({ timestamp: Date.now(), source, message });
		if (this._logs.length > MAX_LOG_LINES) {
			this._logs = this._logs.slice(-MAX_LOG_LINES);
		}
	}

	async start(): Promise<void> {
		if (this.isRunning) return;

		const piBinary = findPiBinary();
		this.addLog('system', `Starting pi in RPC mode...`);
		this.addLog('system', `Binary: ${piBinary}`);
		this.addLog('system', `Extension: ${this._extensionPath}`);
		this.addLog('system', `DB: ${this._dbPath}`);

		this.process = spawn(piBinary, ['--mode', 'rpc', '--no-session', '-e', this._extensionPath], {
			env: {
				...process.env,
				PI_MEMORY_DB_PATH: this._dbPath
			},
			stdio: ['pipe', 'pipe', 'pipe']
		});

		this._startedAt = Date.now();
		this._autoRestart = true;
		this.addLog('system', `Process started (pid: ${this.process.pid})`);

		this.process.stdout!.on('data', (chunk: Buffer) => {
			const text = chunk.toString();
			this.buffer += text;
			// Log RPC events with readable formatting
			for (const line of text.split('\n').filter((l) => l.trim())) {
				try {
					const parsed = JSON.parse(line);
					const eventType = parsed.type || 'unknown';

					// Skip noisy events
					if (
						eventType === 'message_update' ||
						(eventType === 'response' && parsed.command === 'get_state')
					) {
						continue;
					}

					// Format tool executions clearly
					if (eventType === 'tool_execution_start') {
						const toolName = parsed.toolName || '';
						const args = parsed.args || {};
						let detail = '';
						if (toolName === 'bash') {
							detail = args.command || '';
						} else if (toolName === 'read') {
							detail = args.path || '';
						} else if (toolName === 'write') {
							detail = args.path || '';
						} else if (toolName === 'edit') {
							detail = args.path || '';
						} else if (toolName === 'web_search' || toolName === 'fetch_content') {
							detail = args.query || args.url || JSON.stringify(args).slice(0, 150);
						} else {
							detail = JSON.stringify(args).slice(0, 150);
						}
						this.addLog('stdout', `▶ ${toolName}: ${detail}`);
					} else if (eventType === 'tool_execution_end') {
						const toolName = parsed.toolName || '';
						const isError = parsed.isError;
						const result = parsed.result;
						let detail = '';
						if (result?.content?.[0]?.text) {
							detail = result.content[0].text.slice(0, 300);
						}
						const status = isError ? '✗' : '✓';
						this.addLog(
							isError ? 'stderr' : 'stdout',
							`${status} ${toolName} ${isError ? 'FAILED' : 'done'}${detail ? ': ' + detail : ''}`
						);
					} else if (eventType === 'tool_execution_update') {
						// Show bash output as it streams
						const toolName = parsed.toolName || '';
						if (toolName === 'bash' && parsed.partialResult?.content?.[0]?.text) {
							const output = parsed.partialResult.content[0].text;
							// Only log the last line to avoid spam
							const lines = output.trim().split('\n');
							const lastLine = lines[lines.length - 1]?.trim();
							if (lastLine) {
								this.addLog('stdout', `  │ ${lastLine.slice(0, 200)}`);
							}
						}
					} else if (eventType === 'agent_start') {
						this.addLog('system', '── agent started ──');
					} else if (eventType === 'agent_end') {
						this.addLog('system', '── agent finished ──');
					} else if (eventType === 'turn_start') {
						this.addLog('system', `── turn ${parsed.turnIndex ?? ''} ──`);
					} else if (eventType === 'auto_compaction_start') {
						this.addLog('system', `⚡ auto-compaction started (${parsed.reason})`);
					} else if (eventType === 'auto_compaction_end') {
						this.addLog('system', `⚡ auto-compaction ${parsed.aborted ? 'aborted' : 'done'}`);
					} else if (eventType === 'extension_error') {
						this.addLog('stderr', `Extension error [${parsed.event}]: ${parsed.error}`);
					} else {
						this.addLog('stdout', `[${eventType}] ${line.slice(0, 200)}`);
					}
				} catch {
					this.addLog('stdout', line.slice(0, 300));
				}
			}
			this.processBuffer();
		});

		this.process.stderr!.on('data', (chunk: Buffer) => {
			const msg = chunk.toString().trim();
			if (msg) {
				this.addLog('stderr', msg);
				console.error('[pi stderr]', msg);
			}
		});

		this.process.on('exit', (code, signal) => {
			const reason = signal ? `signal ${signal}` : `code ${code}`;
			this.addLog('system', `Process exited (${reason})`);
			this.process = null;
			this._startedAt = null;

			if (this._autoRestart && !this.restarting) {
				this.addLog('system', 'Auto-restarting in 2s...');
				this._restartCount++;
				this.restarting = true;
				setTimeout(() => {
					this.restarting = false;
					this.start().catch((err) => {
						this.addLog('system', `Restart failed: ${err.message}`);
					});
				}, 2000);
			}
		});

		this.process.on('error', (err) => {
			this.addLog('stderr', `Process error: ${err.message}`);
			if (err.message.includes('ENOENT')) {
				this.addLog('stderr', `pi binary not found at: ${piBinary}`);
				this.addLog('stderr', `PATH: ${process.env.PATH}`);
			}
		});

		// Wait a bit for pi to initialize
		await new Promise((resolve) => setTimeout(resolve, 1000));
		this.addLog('system', 'Ready');
	}

	private processBuffer(): void {
		while (true) {
			const newlineIndex = this.buffer.indexOf('\n');
			if (newlineIndex === -1) break;

			let line = this.buffer.slice(0, newlineIndex);
			this.buffer = this.buffer.slice(newlineIndex + 1);
			if (line.endsWith('\r')) line = line.slice(0, -1);
			if (!line.trim()) continue;

			try {
				const event = JSON.parse(line) as PiEvent;

				if (event.type === 'response' && event.id) {
					const waiter = this.responseWaiters.get(event.id as string);
					if (waiter) {
						this.responseWaiters.delete(event.id as string);
						waiter(event);
						continue;
					}
				}

				for (const listener of this.listeners) {
					try {
						listener(event);
					} catch {
						// Listener threw (e.g. closed SSE stream) — remove it
						this.listeners.delete(listener);
					}
				}
			} catch {
				// not JSON, ignore
			}
		}
	}

	private send(command: Record<string, unknown>): void {
		if (!this.process?.stdin?.writable) {
			throw new Error('Pi process not running');
		}
		const jsonStr = JSON.stringify(command);
		// Don't log get_state polling — too noisy
		if (command.type !== 'get_state') {
			this.addLog('system', `→ ${jsonStr.slice(0, 200)}`);
		}
		this.process.stdin.write(jsonStr + '\n');
	}

	private async sendAndWait(command: Record<string, unknown>): Promise<PiEvent> {
		const id = `req-${++this.requestId}`;
		const commandWithId = { ...command, id };

		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.responseWaiters.delete(id);
				reject(new Error(`Timeout waiting for response to ${command.type}`));
			}, 10000);

			this.responseWaiters.set(id, (response) => {
				clearTimeout(timeout);
				resolve(response);
			});

			this.send(commandWithId);
		});
	}

	subscribe(callback: EventCallback): () => void {
		this.listeners.add(callback);
		return () => this.listeners.delete(callback);
	}

	async prompt(message: string): Promise<PiEvent> {
		return this.sendAndWait({ type: 'prompt', message });
	}

	async promptAndCollect(message: string, timeoutMs = 120000): Promise<string> {
		let responseText = '';
		let resolvePromise: (text: string) => void;
		let rejectPromise: (err: Error) => void;

		const promise = new Promise<string>((resolve, reject) => {
			resolvePromise = resolve;
			rejectPromise = reject;
		});

		const timeout = setTimeout(() => {
			unsubscribe();
			rejectPromise(new Error('Timeout waiting for pi response'));
		}, timeoutMs);

		const unsubscribe = this.subscribe((event: PiEvent) => {
			if (event.type === 'message_update') {
				const delta = event.assistantMessageEvent as Record<string, unknown>;
				if (delta?.type === 'text_delta') {
					responseText += delta.delta as string;
				}
			} else if (event.type === 'agent_end') {
				clearTimeout(timeout);
				unsubscribe();
				resolvePromise(responseText);
			} else if (event.type === 'response' && event.command === 'prompt' && !event.success) {
				clearTimeout(timeout);
				unsubscribe();
				rejectPromise(new Error((event.error as string) || 'Prompt failed'));
			}
		});

		this.send({ type: 'prompt', message });
		return promise;
	}

	async abort(): Promise<void> {
		this.send({ type: 'abort' });
	}

	async getState(): Promise<PiEvent> {
		return this.sendAndWait({ type: 'get_state' });
	}

	async newSession(): Promise<PiEvent> {
		return this.sendAndWait({ type: 'new_session' });
	}

	async restart(): Promise<void> {
		this.addLog('system', 'Manual restart requested');
		this._autoRestart = false;
		this.restarting = true;

		if (this.process) {
			this.process.kill('SIGTERM');
			// Wait for exit
			await new Promise<void>((resolve) => {
				const check = setInterval(() => {
					if (!this.process) {
						clearInterval(check);
						resolve();
					}
				}, 100);
				setTimeout(() => {
					clearInterval(check);
					resolve();
				}, 5000);
			});
		}

		this.restarting = false;
		this._restartCount++;
		await this.start();
	}

	stop(): void {
		this._autoRestart = false;
		this.restarting = true;
		this.addLog('system', 'Manual stop requested');
		if (this.process) {
			this.process.kill('SIGTERM');
			this.process = null;
		}
		this._startedAt = null;
	}

	clearLogs(): void {
		this._logs = [];
		this.addLog('system', 'Logs cleared');
	}
}

// Singleton
let _piManager: PiRpcManager | null = null;

export function getPiManager(): PiRpcManager {
	if (!_piManager) {
		_piManager = new PiRpcManager();
	}
	return _piManager;
}

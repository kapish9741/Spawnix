import { spawn, type ChildProcess } from "node:child_process";
import readline from "node:readline";

export type ManagedProcessState = "STARTING" | "RUNNING" | "RETRYING" | "STOPPED" | "FAILED";

export interface ManagedProcessOptions {
  /** Short label for logs. Must not contain secrets. */
  label: string;
  command: string;
  /** Argument vector. Passed to spawn() directly: no shell, no interpolation. */
  args: string[];
  /** Total attempts including the first (bounded retry policy). */
  maxAttempts: number;
  baseBackoffMs: number;
  maxBackoffMs: number;
  /** A run lasting at least this long resets the attempt counter (it was healthy). */
  healthyAfterMs: number;
  /** Strings that must be scrubbed from any stderr we keep or log (stream keys, URLs with keys). */
  redact?: string[];
  onStdoutLine?: (line: string) => void;
  onStateChange?: (state: ManagedProcessState, detail?: string) => void;
}

const STOP_GRACE_MS = 3000;
const STDERR_TAIL_LINES = 20;

/**
 * Supervises a long-running child process (FFmpeg) with bounded exponential backoff.
 * Never uses a shell; arguments are passed as an array.
 */
export class ManagedProcess {
  state: ManagedProcessState = "STOPPED";
  attempts = 0;
  lastError?: string;
  pid?: number;

  private child: ChildProcess | null = null;
  private stopping = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private startedAt = 0;
  private stderrTail: string[] = [];

  constructor(private readonly opts: ManagedProcessOptions) {}

  start(): void {
    if (this.child || this.retryTimer) return; // idempotent
    this.stopping = false;
    this.attempts = 0;
    this.launch();
  }

  /** Resolves once the process has exited (SIGTERM, then SIGKILL after a grace period). */
  async stop(): Promise<void> {
    this.stopping = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const child = this.child;
    if (!child) {
      this.setState("STOPPED");
      return;
    }
    await new Promise<void>((resolve) => {
      const kill = setTimeout(() => child.kill("SIGKILL"), STOP_GRACE_MS);
      child.once("exit", () => {
        clearTimeout(kill);
        resolve();
      });
      child.kill("SIGTERM");
    });
  }

  /** Recent stderr with secrets removed, for status/error reporting. */
  recentStderr(): string[] {
    return [...this.stderrTail];
  }

  private redact(text: string): string {
    let out = text;
    for (const secret of this.opts.redact ?? []) {
      if (secret) out = out.split(secret).join("[redacted]");
    }
    return out;
  }

  private setState(state: ManagedProcessState, detail?: string) {
    this.state = state;
    this.opts.onStateChange?.(state, detail);
  }

  private launch(): void {
    this.attempts += 1;
    this.startedAt = Date.now();
    this.stderrTail = [];
    this.setState(this.attempts === 1 ? "STARTING" : "RETRYING");

    let child: ChildProcess;
    try {
      child = spawn(this.opts.command, this.opts.args, { stdio: ["ignore", "pipe", "pipe"], shell: false });
    } catch (err) {
      this.handleExit(null, err instanceof Error ? err.message : String(err));
      return;
    }
    this.child = child;
    this.pid = child.pid;

    let announcedRunning = false;
    const markRunning = () => {
      if (!announcedRunning) {
        announcedRunning = true;
        this.setState("RUNNING");
      }
    };

    if (child.stdout) {
      readline.createInterface({ input: child.stdout }).on("line", (line) => {
        markRunning();
        this.opts.onStdoutLine?.(line);
      });
    }
    if (child.stderr) {
      readline.createInterface({ input: child.stderr }).on("line", (line) => {
        this.stderrTail.push(this.redact(line).slice(0, 500));
        if (this.stderrTail.length > STDERR_TAIL_LINES) this.stderrTail.shift();
      });
    }

    child.once("error", (err) => {
      // e.g. ENOENT (ffmpeg missing); "exit" may not follow.
      if (this.child === child) this.handleExit(null, err.message);
    });
    child.once("exit", (code, signal) => {
      if (this.child === child) this.handleExit(code, signal ? `terminated by ${signal}` : undefined);
    });
  }

  private handleExit(code: number | null, reason?: string): void {
    this.child = null;
    this.pid = undefined;

    if (this.stopping) {
      this.setState("STOPPED");
      return;
    }

    const lastLine = this.stderrTail[this.stderrTail.length - 1];
    this.lastError = this.redact(reason ?? lastLine ?? `exited with code ${code}`);

    if (Date.now() - this.startedAt >= this.opts.healthyAfterMs) this.attempts = 0;

    if (this.attempts >= this.opts.maxAttempts) {
      console.warn(`[${this.opts.label}] giving up after ${this.attempts} attempts: ${this.lastError}`);
      this.setState("FAILED", this.lastError);
      return;
    }

    const backoff = Math.min(this.opts.maxBackoffMs, this.opts.baseBackoffMs * 2 ** Math.max(0, this.attempts - 1));
    console.warn(`[${this.opts.label}] exited (${this.lastError}); retry ${this.attempts}/${this.opts.maxAttempts - 1} in ${backoff}ms`);
    this.setState("RETRYING", this.lastError);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.stopping) this.launch();
    }, backoff);
  }
}

import { localize } from '../i18n/core';
import { spawn, ChildProcess } from 'node:child_process';
import { currentExecution } from '../pipeline/executionContext';
import { currentTargetBudget } from '../pipeline/targetBudget';
import { currentImportFixtures, importFixtureEnvironment } from '../pipeline/importFixtures';
import { closeResourceLease, createResourceLease, resourceLeaseEnvironment, ResourceLifecycle } from '../pipeline/isolatedResources';
import { preparePythonToolProcess } from '../pipeline/pythonTools';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { currentProcessTiming, emitProcessTiming } from './processTiming';

export interface ProcessExitDetails {
    code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; stdout: string; stderr: string;
}

/** A runner-owned timeout, distinguishable without parsing localized error text. */
export class ProcessTimeoutError extends Error {
    constructor(readonly timeoutMs: number) {
        super(localize("執行超時 (超過 {0} 秒)", timeoutMs / 1000));
        this.name = 'ProcessTimeoutError';
    }
}

/** Kill only the child tree owned by this runner. */
export function killProcessTree(proc: ChildProcess): Promise<void> {
    if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) { return Promise.resolve(); }
    if (process.platform === 'win32') {
        return new Promise(resolve => {
            const killer = spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
                windowsHide: true, stdio: 'ignore', shell: false
            });
            killer.on('error', () => { proc.kill(); resolve(); });
            killer.on('close', code => {
                if (code !== 0) { proc.kill(); }
                resolve();
            });
        });
    } else {
        try { process.kill(-proc.pid, 'SIGKILL'); }
        catch { proc.kill('SIGKILL'); }
        return Promise.resolve();
    }
}

/** Argument-array execution with cancellation scoped to the originating run. */
export async function runSpawn(
    command: string,
    args: string[],
    options: { cwd?: string; env?: NodeJS.ProcessEnv; timeout?: number; input?: string; onExit?: (detail: ProcessExitDetails) => void }
): Promise<{ stdout: string; stderr: string; code: number | null; resourceLifecycle?: ResourceLifecycle }> {
    const context = currentExecution();
    const budget = currentTargetBudget();
    context?.throwIfCancelled();
    budget?.assertRemaining();
    const lease = createResourceLease(currentImportFixtures());
    let processFailure: { error: unknown } | undefined;
    const observer = currentProcessTiming();
    const started = observer ? performance.now() : 0;
    const moduleIndex = args.indexOf('-m');
    const operation = observer ? path.basename(args.find(arg => /\.py$/i.test(arg))
        ?? (moduleIndex >= 0 ? `module:${args[moduleIndex + 1]}` : command)) : '';
    let timeoutMs: number | null = null, limitedByTarget = false, exitCode: number | null = null;
    try {
        const result = await new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
            context?.throwIfCancelled();
            budget?.assertRemaining();
            const remaining = budget?.remainingMs() ?? Infinity;
            const requestedTimeout = options.timeout && options.timeout > 0 ? options.timeout : Infinity;
            const timeout = Math.min(requestedTimeout, remaining);
            limitedByTarget = Boolean(budget) && remaining <= requestedTimeout;
            timeoutMs = Number.isFinite(timeout) ? timeout : null;
            emitProcessTiming(observer, { operation, phase: 'requested', status: 'requested', elapsedMs: 0, timeoutMs, limitedByTarget });
            const prepared = preparePythonToolProcess(args, resourceLeaseEnvironment(importFixtureEnvironment(options.env ?? process.env), lease));
            const proc = spawn(command, prepared.args, {
                cwd: options.cwd, env: prepared.env,
                detached: process.platform !== 'win32', shell: false, windowsHide: true
            });
            let stdout = '';
            let stderr = '';
            let settled = false;
            let terminationReason: Error | undefined;
            let terminationCleanup: Promise<void> | undefined;
            let release: (() => void) | undefined;
            let timer: NodeJS.Timeout | undefined;
            const cleanup = () => {
                if (timer) { clearTimeout(timer); }
                timer = undefined;
                release?.();
                release = undefined;
            };
            const terminate = (reason: Error) => {
                if (settled || terminationReason) { return; }
                terminationReason = reason;
                cleanup();
                // Wait for close before rejecting, so the caller cannot start its
                // next stage while this owned process tree is still being killed.
                terminationCleanup = killProcessTree(proc);
            };
            release = context?.onCancel(() => terminate(new Error(localize("使用者強制中止"))));
            if (!terminationReason && Number.isFinite(timeout)) {
                timer = setTimeout(() => terminate(limitedByTarget ? budget!.deadlineError()
                    : new ProcessTimeoutError(timeout)), Math.max(1, timeout));
            }
            proc.stdout.on('data', data => { stdout += data.toString(); });
            proc.stderr.on('data', data => { stderr += data.toString(); });
            proc.stdin.on('error', error => {
                if ((error as NodeJS.ErrnoException).code !== 'EPIPE') { terminate(error); }
            });
            const observeExit = (code: number | null, signal: NodeJS.Signals | null) => {
                exitCode = code;
                // Diagnostic observers cannot change the process verdict or cleanup.
                try { options.onExit?.({ code, signal, stdout, stderr,
                    timedOut: terminationReason instanceof ProcessTimeoutError
                        || terminationReason instanceof Error && (terminationReason as { category?: string }).category === 'timeout' }); } catch { /* Diagnostics only. */ }
            };
            proc.on('error', error => {
                // An error during termination must not let a repair overlap the
                // still-closing process. The close handler owns that rejection.
                if (terminationReason) { return; }
                settled = true; cleanup(); observeExit(proc.exitCode, proc.signalCode); reject(error);
            });
            proc.on('close', async (code, signal) => {
                if (settled) { return; }
                settled = true;
                cleanup();
                await terminationCleanup;
                observeExit(code, signal);
                if (context?.cancelled) { reject(new Error(localize("使用者強制中止"))); }
                else if (terminationReason) { reject(terminationReason); }
                else { resolve({ stdout, stderr, code }); }
            });
            proc.stdin.end(options.input);
        });
        return { ...result, ...(lease ? { resourceLifecycle: lease.lifecycle } : {}) };
    } catch (error) {
        processFailure = { error }; throw error;
    } finally {
        // A timeout/cancellation settles only after close and tree termination.
        // The owning host also cleans workers killed before Python's finally.
        let cleanupFailure: { error: unknown } | undefined;
        try { await closeResourceLease(lease, context ? event => context.recordResourceLifecycle(event) : undefined, processFailure); }
        catch (error) { cleanupFailure = { error }; throw error; }
        finally {
            const failure = cleanupFailure ?? processFailure;
            const error = failure?.error;
            let errorClass = 'unknown', category: unknown;
            try {
                errorClass = error instanceof Error ? error.constructor.name : typeof error;
                category = (error as { category?: unknown } | null | undefined)?.category;
            } catch { /* Error reflection is diagnostic only. */ }
            emitProcessTiming(observer, { operation, phase: 'finished', elapsedMs: observer ? performance.now() - started : 0,
                timeoutMs, limitedByTarget, exitCode,
                status: failure ? context?.cancelled ? 'cancelled' : error instanceof ProcessTimeoutError
                    || category === 'timeout' ? 'timeout' : 'failed'
                    : exitCode === 0 ? 'completed' : 'nonzero-exit',
                ...(failure ? { errorClass } : {}) }, error);
        }
    }
}

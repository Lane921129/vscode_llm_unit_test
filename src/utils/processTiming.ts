import { AsyncLocalStorage } from 'node:async_hooks';

export interface ProcessTiming {
    operation: string;
    phase: 'requested' | 'finished';
    status: 'requested' | 'completed' | 'nonzero-exit' | 'failed' | 'timeout' | 'cancelled';
    elapsedMs: number;
    timeoutMs: number | null;
    limitedByTarget: boolean;
    exitCode?: number | null;
    errorClass?: string;
}
type Observer = (event: ProcessTiming) => void;
const observers = new AsyncLocalStorage<Observer>();
const failures = new WeakMap<object, ProcessTiming>();

export function runWithProcessTiming<T>(observer: Observer, operation: () => T): T { return observers.run(observer, operation); }
export function currentProcessTiming(): Observer | undefined { return observers.getStore(); }
export function emitProcessTiming(observer: Observer | undefined, event: ProcessTiming, error?: unknown): void {
    if (!observer) { return; }
    if (error && (typeof error === 'object' || typeof error === 'function')) { failures.set(error, event); }
    // Diagnostic observers cannot alter execution verdicts, cancellation or cleanup.
    try { observer(event); } catch { /* Best-effort diagnostics only. */ }
}
export function processFailureTiming(error: unknown): ProcessTiming | undefined {
    return error && (typeof error === 'object' || typeof error === 'function') ? failures.get(error) : undefined;
}

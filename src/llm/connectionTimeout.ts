import { AnalysisStageError } from '../utils/executionFailureCategory';

/** Minimum 30-second allowance for provider discovery and basic probes. */
export const CONNECTION_DISCOVERY_TIMEOUT_MS = 30_000;
export const MODEL_QUALIFICATION_TIMEOUT_MS = 60_000;
/** Generated probe code gets the same minimum execution allowance as normal tests. */
export const MODEL_QUALIFICATION_EXECUTION_TIMEOUT_MS = 30_000;

export type FetchLike<TResponse> = (
    input: string,
    init: RequestInit
) => Promise<TResponse>;

export interface StatusResponse {
    status: number;
    /** Read only for Retry-After on 429/503. */
    headers?: { get(name: string): string | null } | null;
    /** A discarded retry must release its connection without awaiting cleanup. */
    body?: { cancel(): Promise<unknown> } | null;
}

export interface JsonResponse extends StatusResponse {
    ok: boolean;
    json(): Promise<unknown>;
}

/** Never let a broken or locked response body extend the caller's deadline. */
export function discardProviderResponse(response: StatusResponse): void {
    try { void response.body?.cancel().catch(() => undefined); } catch { /* Preserve the original result. */ }
}

/** One allowance covers dispatch, any retries/fallbacks, and the complete JSON
 * body. The race also bounds transports which ignore AbortSignal. Only successful
 * responses are decoded; rejected provider bodies never become diagnostics. */
export async function requestJsonWithTimeout<TResponse extends JsonResponse>(
    request: (signal: AbortSignal) => Promise<TResponse>, timeoutMs: number,
    signal?: AbortSignal | null
): Promise<{ response: TResponse; payload?: unknown }> {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
        throw new TypeError('Provider response timeout must be a bounded positive integer.');
    }
    const controller = new AbortController();
    const deadlineAt = Date.now() + timeoutMs;
    let response: TResponse | undefined;
    let discarded: TResponse | undefined;
    const discard = () => {
        if (response && discarded !== response) { discarded = response; discardProviderResponse(response); }
    };
    let rejectAbort!: (error: Error) => void;
    const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
    const cancel = () => {
        if (controller.signal.aborted) { return; }
        controller.abort();
        discard();
        rejectAbort(new DOMException('Provider response was cancelled or exceeded its deadline.', 'AbortError'));
    };
    const timer = setTimeout(cancel, timeoutMs);
    signal?.addEventListener('abort', cancel, { once: true });
    const operation = async () => {
        if (controller.signal.aborted) { return aborted; }
        response = await request(controller.signal);
        if (Date.now() >= deadlineAt) { cancel(); }
        if (controller.signal.aborted) { discard(); return aborted; }
        if (!response.ok) { discard(); return { response }; }
        let payload: unknown;
        try { payload = await response.json(); }
        catch {
            if (Date.now() >= deadlineAt) { cancel(); }
            if (controller.signal.aborted) { return aborted; }
            // Native JSON parser errors may contain the provider's private text.
            throw new Error('Provider returned an invalid JSON response.');
        }
        if (Date.now() >= deadlineAt) { cancel(); }
        if (controller.signal.aborted) { return aborted; }
        return { response, payload };
    };
    try {
        if (signal?.aborted) { cancel(); }
        return await Promise.race([operation(), aborted]);
    } catch (error) {
        if (!controller.signal.aborted) {
            controller.abort();
            discard();
        }
        throw error;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
    }
}

/** JSON counterpart of fetchWithTimeout: the timer outlives HTTP headers. */
export function fetchJsonWithTimeout<TResponse extends JsonResponse>(
    fetcher: FetchLike<TResponse>, input: string, init: RequestInit, timeoutMs: number
): Promise<{ response: TResponse; payload?: unknown }> {
    return requestJsonWithTimeout(signal => fetcher(input, { ...init, signal }), timeoutMs, init.signal);
}

export const RETRYABLE_PROVIDER_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);
export const GENERATION_RETRY_MAX_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 750;
const RETRY_MAX_DELAY_MS = 8_000;
/** Rate limit and overload: the provider needs seconds, not the sub-second backoff used for other transient failures. */
export const OVERLOAD_PROVIDER_STATUS_CODES = new Set([429, 503]);
export const OVERLOAD_RETRY_MAX_ATTEMPTS = 4;
export const OVERLOAD_RETRY_DELAYS_MS = [5_000, 10_000, 20_000] as const;
export const RETRY_AFTER_MAX_MS = 60_000;

/** Retry-After as delta-seconds or an HTTP date, capped at 60 seconds; undefined when absent or unreadable. */
export function parseRetryAfterMs(value: string | null | undefined, now = Date.now()): number | undefined {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) { return undefined; }
    const milliseconds = /^\d+(?:\.\d+)?$/.test(text) ? Number(text) * 1000 : Date.parse(text) - now;
    if (!Number.isFinite(milliseconds)) { return undefined; }
    return Math.min(RETRY_AFTER_MAX_MS, Math.max(0, Math.round(milliseconds)));
}

/** Convert the user's per-generation allowance into one absolute deadline. */
export function deadlineAtFromTimeoutSeconds(timeoutSeconds: number, now = Date.now()): number {
    return now + Math.max(0, Math.floor(timeoutSeconds * 1000));
}

/** Remaining allowance for a request that may use retries or output fallbacks. */
export function remainingDeadlineMs(deadlineAt: number, now = Date.now()): number {
    return Math.max(0, deadlineAt - now);
}

/**
 * Run exactly one provider request with its own deadline.
 *
 * Discovery and qualification are separate network phases. Reusing one
 * AbortController would let a slow model-list request consume the model's
 * whole generation budget and incorrectly mark a usable model unqualified.
 */
export async function fetchWithTimeout<TResponse>(
    fetcher: FetchLike<TResponse>,
    input: string,
    init: RequestInit,
    timeoutMs: number
): Promise<TResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetcher(input, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Retry only transient provider-side failures for an idempotent probe request.
 * Authentication, quota and malformed-request errors deliberately remain a
 * single attempt so the user receives their actionable error without delay.
 */
export async function fetchWithServerRetry<TResponse extends StatusResponse>(
    fetcher: FetchLike<TResponse>,
    input: string,
    init: RequestInit,
    timeoutMs: number,
    maxAttempts = 2,
    wait: (milliseconds: number) => Promise<void> = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
): Promise<TResponse> {
    return retryTransientProviderRequest(
        () => fetchWithTimeout(fetcher, input, init, timeoutMs),
        { maxAttempts, wait }
    );
}

export interface ProviderRetryEvent {
    /** 1-based ordinal of the retry which is about to start. */
    retryAttempt: number;
    maxAttempts: number;
    delayMs: number;
    reason: string;
    /** Set when the delay came from the provider's Retry-After header. */
    retryAfter?: boolean;
}

export interface ProviderRetryOptions {
    maxAttempts?: number;
    /** Receives the caller's signal so a long backoff ends as soon as the request is cancelled. */
    wait?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
    random?: () => number;
    onRetry?: (event: ProviderRetryEvent) => void;
    /** Avoid retrying cancellation/timeout errors supplied by the caller. */
    isCancelled?: () => boolean;
    /** Aborting it interrupts a backoff wait; the next check then stops retrying. */
    signal?: AbortSignal;
    /** Remaining request/target allowance. A backoff that does not fit ends retrying as the last attempt would. */
    remainingMs?: () => number;
}

function abortableWait(milliseconds: number, signal?: AbortSignal): Promise<void> {
    return new Promise<void>(resolve => {
        if (signal?.aborted) { resolve(); return; }
        const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
        const timer = setTimeout(done, milliseconds);
        signal?.addEventListener('abort', done, { once: true });
    });
}

/**
 * Bounded exponential backoff for model-generation REST requests.
 *
 * Generation has no external side effect in this extension, so replaying a
 * request after a transient transport or provider failure is safe. The caller
 * retains ownership of the total deadline and cancellation signal; this helper
 * only decides which failures merit another attempt.
 */
export async function retryTransientProviderRequest<TResponse extends StatusResponse>(
    request: () => Promise<TResponse>,
    options: ProviderRetryOptions = {}
): Promise<TResponse> {
    const maxAttempts = Math.max(1, options.maxAttempts ?? GENERATION_RETRY_MAX_ATTEMPTS);
    const wait = options.wait ?? abortableWait;
    const random = options.random ?? Math.random;
    const cancelled = () => Boolean(options.isCancelled?.() || options.signal?.aborted);
    // A backoff longer than the remaining request/target allowance would only end in a timeout; stop instead.
    const fits = (delayMs: number) => options.remainingMs === undefined || delayMs < options.remainingMs();

    let attempt = 1;
    while (true) {
        // A response can arrive just before a deadline and spend the remaining
        // time in backoff. Do not launch one more request after that deadline.
        // Keep the first attempt unchanged so an already-aborted caller retains
        // its original, actionable abort error.
        if (attempt > 1 && cancelled()) {
            throw new Error('Provider request was cancelled or exceeded its deadline');
        }
        try {
            const response = await request();
            // 429/503 get up to four attempts (unless the caller allows only one); other statuses keep their limit.
            const overload = OVERLOAD_PROVIDER_STATUS_CODES.has(response.status);
            const limit = overload && maxAttempts > 1 ? Math.max(maxAttempts, OVERLOAD_RETRY_MAX_ATTEMPTS) : maxAttempts;
            if (!RETRYABLE_PROVIDER_STATUS_CODES.has(response.status) || attempt >= limit) {
                return response;
            }
            const retryAfterMs = overload ? parseRetryAfterMs(response.headers?.get?.('retry-after')) : undefined;
            const delayMs = retryAfterMs ?? (overload ? overloadRetryDelay(attempt, random) : retryDelay(attempt, random));
            if (!fits(delayMs)) { return response; }
            discardProviderResponse(response);
            options.onRetry?.({
                retryAttempt: attempt + 1,
                maxAttempts: limit,
                delayMs,
                reason: `HTTP ${response.status}`,
                ...(retryAfterMs !== undefined ? { retryAfter: true } : {})
            });
            await wait(delayMs, options.signal);
        } catch (error) {
            if (error instanceof AnalysisStageError || cancelled() || attempt >= maxAttempts) {
                throw error;
            }
            const delayMs = retryDelay(attempt, random);
            if (!fits(delayMs)) { throw error; }
            options.onRetry?.({
                retryAttempt: attempt + 1,
                maxAttempts,
                delayMs,
                reason: 'network error'
            });
            await wait(delayMs, options.signal);
        }
        attempt++;
    }
}

/** 5, 10, 20 seconds for the 1st, 2nd and 3rd failed attempt, with the same jitter as retryDelay. */
function overloadRetryDelay(failedAttempt: number, random: () => number): number {
    const base = OVERLOAD_RETRY_DELAYS_MS[Math.min(OVERLOAD_RETRY_DELAYS_MS.length - 1, Math.max(0, failedAttempt - 1))];
    const jitter = Math.max(0, Math.min(1, random()));
    return Math.round(base * (0.5 + jitter * 0.5));
}

function retryDelay(failedAttempt: number, random: () => number): number {
    const exponential = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** Math.max(0, failedAttempt - 1));
    // Full jitter prevents a batch of models from retrying at exactly the same
    // moment. Clamp injectable test doubles to keep the result bounded.
    const jitter = Math.max(0, Math.min(1, random()));
    return Math.round(exponential * (0.5 + jitter * 0.5));
}

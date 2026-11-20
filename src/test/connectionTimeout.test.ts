import * as assert from 'assert';
import { test } from 'node:test';
import { CONNECTION_DISCOVERY_TIMEOUT_MS, deadlineAtFromTimeoutSeconds, MODEL_QUALIFICATION_EXECUTION_TIMEOUT_MS, MODEL_QUALIFICATION_TIMEOUT_MS, fetchWithServerRetry, fetchWithTimeout, remainingDeadlineMs, retryTransientProviderRequest, parseRetryAfterMs } from '../llm/connectionTimeout';

test('uses a fresh active AbortSignal for an individual provider request', async () => {
    let seenSignal: AbortSignal | undefined;
    const result = await fetchWithTimeout(
        async (_input, init) => {
            seenSignal = init.signal as AbortSignal;
            return 'ok';
        },
        'https://provider.test/models',
        { method: 'GET' },
        100
    );

    assert.strictEqual(result, 'ok');
    assert.ok(seenSignal);
    assert.strictEqual(seenSignal?.aborted, false);
});

test('aborts an individual request only after its own deadline', async () => {
    await assert.rejects(
        fetchWithTimeout(
            async (_input, init) => new Promise<string>((_resolve, reject) => {
                (init.signal as AbortSignal).addEventListener('abort', () => reject(new Error('timed out')));
            }),
            'https://provider.test/generate',
            { method: 'POST' },
            5
        ),
        /timed out/
    );
    assert.ok(MODEL_QUALIFICATION_TIMEOUT_MS > CONNECTION_DISCOVERY_TIMEOUT_MS);
    assert.ok(MODEL_QUALIFICATION_EXECUTION_TIMEOUT_MS >= 30_000);
});

test('retries a transient provider error once before accepting the probe response', async () => {
    let attempts = 0;
    const response = await fetchWithServerRetry(
        async () => ({ status: ++attempts === 1 ? 500 : 200 }),
        'https://provider.test/generate',
        { method: 'POST' },
        100,
        2,
        async () => undefined
    );

    assert.strictEqual(response.status, 200);
    assert.strictEqual(attempts, 2);
});

test('does not retry authentication or malformed-request responses', async () => {
    let attempts = 0;
    const response = await fetchWithServerRetry(
        async () => ({ status: (++attempts, 400) }),
        'https://provider.test/generate',
        { method: 'POST' },
        100,
        2,
        async () => undefined
    );

    assert.strictEqual(response.status, 400);
    assert.strictEqual(attempts, 1);
});

test('uses bounded exponential jitter for transient generation responses (HTTP 500 keeps the short schedule)', async () => {
    let attempts = 0;
    const delays: number[] = [];
    const retries: string[] = [];
    const response = await retryTransientProviderRequest(
        async () => ({ status: ++attempts < 3 ? 500 : 200 }),
        {
            maxAttempts: 3,
            random: () => 0,
            wait: async milliseconds => { delays.push(milliseconds); },
            onRetry: event => { retries.push(`${event.reason}:${event.retryAttempt}/${event.maxAttempts}`); }
        }
    );

    assert.strictEqual(response.status, 200);
    assert.strictEqual(attempts, 3);
    assert.deepStrictEqual(delays, [375, 750]);
    assert.deepStrictEqual(retries, ['HTTP 500:2/3', 'HTTP 500:3/3']);
});

test('does not launch another provider retry after the shared deadline expires during backoff', async () => {
    let attempts = 0;
    let expired = false;
    await assert.rejects(
        retryTransientProviderRequest(
            async () => ({ status: (++attempts, 503) }),
            {
                maxAttempts: 3,
                isCancelled: () => expired,
                wait: async () => { expired = true; }
            }
        ),
        /deadline/
    );
    assert.strictEqual(attempts, 1);
});

test('keeps one absolute deadline when a request changes output format', () => {
    const deadline = deadlineAtFromTimeoutSeconds(30, 1_000);
    assert.strictEqual(deadline, 31_000);
    assert.strictEqual(remainingDeadlineMs(deadline, 1_500), 29_500);
    assert.strictEqual(remainingDeadlineMs(deadline, 31_001), 0);
});

test('retries a transient transport failure but not a cancelled request', async () => {
    let attempts = 0;
    const recovered = await retryTransientProviderRequest(
        async () => {
            attempts++;
            if (attempts === 1) { throw new Error('connection reset'); }
            return { status: 200 };
        },
        { random: () => 0, wait: async () => undefined }
    );
    assert.strictEqual(recovered.status, 200);
    assert.strictEqual(attempts, 2);

    attempts = 0;
    await assert.rejects(
        retryTransientProviderRequest(
            async () => { attempts++; throw new Error('aborted'); },
            { isCancelled: () => true, wait: async () => undefined }
        ),
        /aborted/
    );
    assert.strictEqual(attempts, 1);
});

const headersOf = (values: Record<string, string>) => ({ get: (name: string) => values[name.toLowerCase()] ?? null });

test('HTTP 429 with Retry-After: 2 waits two seconds and then succeeds', async () => {
    let attempts = 0;
    const delays: number[] = [];
    const retries: string[] = [];
    const response = await retryTransientProviderRequest(
        async () => (++attempts === 1 ? { status: 429, headers: headersOf({ 'retry-after': '2' }) } : { status: 200 }),
        { maxAttempts: 3, random: () => 0, wait: async ms => { delays.push(ms); },
            onRetry: event => { retries.push(`${event.reason}:${event.delayMs}:${event.retryAttempt}/${event.maxAttempts}:${event.retryAfter}`); } }
    );
    assert.strictEqual(response.status, 200);
    assert.strictEqual(attempts, 2);
    assert.deepStrictEqual(delays, [2000]);
    assert.deepStrictEqual(retries, ['HTTP 429:2000:2/4:true']);
});

test('repeated HTTP 503 backs off 5, 10 and 20 seconds and gives up only after the fourth attempt fails', async () => {
    let attempts = 0;
    const delays: number[] = [];
    const retries: string[] = [];
    const response = await retryTransientProviderRequest(
        async () => ({ status: (++attempts, 503) }),
        { maxAttempts: 3, random: () => 1, wait: async ms => { delays.push(ms); },
            onRetry: event => { retries.push(`${event.retryAttempt}/${event.maxAttempts}`); } }
    );
    assert.strictEqual(response.status, 503);
    assert.strictEqual(attempts, 4);
    assert.deepStrictEqual(delays, [5000, 10000, 20000]);
    assert.deepStrictEqual(retries, ['2/4', '3/4', '4/4']);
});

test('the 503 backoff keeps the existing jitter (half to full base delay)', async () => {
    const delays: number[] = [];
    await retryTransientProviderRequest(async () => ({ status: 503 }),
        { maxAttempts: 3, random: () => 0, wait: async ms => { delays.push(ms); } });
    assert.deepStrictEqual(delays, [2500, 5000, 10000]);
});

test('cancelling during a long 503 backoff stops at once without another attempt', async () => {
    let attempts = 0;
    const controller = new AbortController();
    const started = Date.now();
    setTimeout(() => controller.abort(), 20);
    await assert.rejects(retryTransientProviderRequest(
        async () => ({ status: (++attempts, 503) }),
        { maxAttempts: 3, random: () => 1, signal: controller.signal, isCancelled: () => controller.signal.aborted }
    ));
    assert.strictEqual(attempts, 1, 'no request after cancellation');
    assert.ok(Date.now() - started < 2000, 'the real 5 s wait was interrupted');
});

test('a backoff longer than the remaining target allowance is not waited; the last response is returned', async () => {
    let attempts = 0;
    const delays: number[] = [];
    const response = await retryTransientProviderRequest(
        async () => ({ status: (++attempts, 503) }),
        { maxAttempts: 3, random: () => 1, remainingMs: () => 7_000, wait: async ms => { delays.push(ms); } }
    );
    assert.strictEqual(response.status, 503);
    assert.strictEqual(attempts, 2, 'the 10 s second backoff does not fit 7 s');
    assert.deepStrictEqual(delays, [5000]);
});

test('Retry-After accepts seconds or an HTTP date and is capped at 60 seconds', () => {
    const now = Date.parse('2026-11-20T12:00:00Z');
    assert.strictEqual(parseRetryAfterMs('2', now), 2000);
    assert.strictEqual(parseRetryAfterMs('600', now), 60_000);
    assert.strictEqual(parseRetryAfterMs('Fri, 20 Nov 2026 12:00:30 GMT', now), 30_000);
    assert.strictEqual(parseRetryAfterMs('Fri, 20 Nov 2026 11:59:00 GMT', now), 0);
    assert.strictEqual(parseRetryAfterMs('soon', now), undefined);
    assert.strictEqual(parseRetryAfterMs(null, now), undefined);
});

test('HTTP 500 keeps three attempts and the 750 ms schedule', async () => {
    let attempts = 0;
    const delays: number[] = [];
    const response = await retryTransientProviderRequest(async () => ({ status: (++attempts, 500) }),
        { maxAttempts: 3, random: () => 1, wait: async ms => { delays.push(ms); } });
    assert.strictEqual(response.status, 500);
    assert.strictEqual(attempts, 3);
    assert.deepStrictEqual(delays, [750, 1500]);
});

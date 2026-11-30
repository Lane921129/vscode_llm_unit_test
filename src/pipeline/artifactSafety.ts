import { createHash } from 'node:crypto';

export const WITHHELD_SENSITIVE_CONTENT = '[withheld-sensitive-content]';

/** Ignore empty/implausibly short configuration values that would match ordinary identifiers. */
export function normalizeKnownSecrets(values: readonly string[]): readonly string[] {
    return [...new Set(values.filter(value => typeof value === 'string' && value.length >= 8))];
}

/** Shared high-confidence credential detection for generated candidates and persisted journals. */
export function containsCredential(text: string, knownSecrets: readonly string[] = []): boolean {
    return knownSecrets.some(secret => secret.length >= 8 && text.includes(secret))
        || /\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{20,}|AKIA[A-Z0-9]{16})\b/.test(text)
        || /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/.test(text)
        || /\bBearer\s+[A-Za-z0-9._~+/-]{24,}/i.test(text)
        || /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*['"]?\s*[:=]\s*['"][A-Za-z0-9_./+\-=]{24,}['"]/i.test(text);
}

/** Redact only matching strings, including nested data and sensitive object keys. */
export function redactCredentialStrings(value: unknown, knownSecrets: readonly string[] = []): unknown {
    if (typeof value === 'string') {
        return containsCredential(value, knownSecrets) ? WITHHELD_SENSITIVE_CONTENT : value;
    }
    if (Array.isArray(value)) { return value.map(item => redactCredentialStrings(item, knownSecrets)); }
    if (!value || typeof value !== 'object') { return value; }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
        const safeKey = containsCredential(key, knownSecrets)
            ? `[withheld-sensitive-key-${createHash('sha256').update(key).digest('hex').slice(0, 16)}]` : key;
        const contextualCredential = typeof item === 'string'
            && containsCredential(`${key} = ${JSON.stringify(item)}`, knownSecrets);
        return [safeKey, contextualCredential ? WITHHELD_SENSITIVE_CONTENT : redactCredentialStrings(item, knownSecrets)];
    }));
}

/** Report text keeps useful project-relative links; sensitive lines and email
 * follow the existing diagnostic privacy rules without changing source data. */
export function redactReportText(text: string, knownSecrets: readonly string[] = []): string {
    return text.split('\n').map(line => redactReportEmails(String(redactCredentialStrings(line, knownSecrets)))).join('\n');
}

const EMAIL_LOCAL_CHARACTER = /[A-Z0-9._%+-]/i;
const EMAIL_AT_START = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iy;

/** Try each local-part run once. A failed domain cannot become valid by
 * retrying every suffix of the same run; a successful match keeps the legacy
 * greedy end and resumes there, including inside a partially consumed run. */
function redactReportEmails(text: string): string {
    let cursor = 0, emitted = 0;
    const pieces: string[] = [];
    while (cursor < text.length) {
        while (cursor < text.length && !EMAIL_LOCAL_CHARACTER.test(text[cursor])) { cursor++; }
        const start = cursor;
        while (cursor < text.length && EMAIL_LOCAL_CHARACTER.test(text[cursor])) { cursor++; }
        if (text[cursor] === '@') {
            EMAIL_AT_START.lastIndex = start;
            const match = EMAIL_AT_START.exec(text);
            if (match) {
                pieces.push(text.slice(emitted, start), '[redacted-email]');
                cursor = EMAIL_AT_START.lastIndex;
                emitted = cursor;
                continue;
            }
        }
        cursor++;
    }
    return pieces.length ? pieces.join('') + text.slice(emitted) : text;
}

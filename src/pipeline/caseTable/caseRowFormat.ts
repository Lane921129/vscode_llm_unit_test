/** Repair transport formatting only. Row fields and Python literals keep their original validators. */
export interface CaseParseRepair { line: number; kind: 'code-fence' | 'json-array' | 'string-newlines' }
export interface CaseRowFrame { raw: string; json: string; line: number }
export interface CaseRowFrames { frames: CaseRowFrame[]; parseRepair: CaseParseRepair[] }

/** JSON permits escaped newlines, but never a physical newline inside a string. */
function escapeStringNewlines(text: string): { text: string; changed: boolean; outside: boolean } {
    let quoted = false, escaped = false, changed = false, outside = false;
    const parts: string[] = [];
    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (character === '\r' || character === '\n') {
            if (character === '\r' && text[index + 1] === '\n') { index++; }
            if (quoted && !escaped) { parts.push('\\n'); changed = true; }
            else { parts.push(character === '\r' ? '\r' : '\n'); outside = true; }
            escaped = false;
            continue;
        }
        parts.push(character);
        if (quoted) {
            if (escaped) { escaped = false; }
            else if (character === '\\') { escaped = true; }
            else if (character === '"') { quoted = false; }
        } else if (character === '"') { quoted = true; }
    }
    return { text: parts.join(''), changed, outside };
}

function object(value: unknown): boolean {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isObjectLine(text: string): boolean {
    try { return object(JSON.parse(text)); } catch { return false; }
}

/** Find the closing brace while respecting JSON strings, including the malformed newlines being repaired. */
function objectEnd(lines: readonly string[], start: number): number | undefined {
    let depth = 0, quoted = false, escaped = false;
    for (let line = start; line < lines.length; line++) {
        // An independently valid row must survive an earlier unterminated string.
        if (line > start && (isObjectLine(lines[line].trim()) || (!quoted && lines[line].trim().startsWith('```')))) { return undefined; }
        for (const character of lines[line]) {
            if (quoted) {
                if (escaped) { escaped = false; }
                else if (character === '\\') { escaped = true; }
                else if (character === '"') { quoted = false; }
            } else if (character === '"') { quoted = true; }
            else if (character === '{' || character === '[') { depth++; }
            else if (character === '}' || character === ']') { if (--depth === 0) { return line; } }
        }
    }
    return undefined;
}

/** Extract original array item text so a rejection still points to the actual response. */
function arrayFrames(text: string): CaseRowFrame[] {
    const frames: CaseRowFrame[] = [];
    let depth = 0, quoted = false, escaped = false, start = -1, line = 1, startLine = 1;
    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (quoted) {
            if (escaped) { escaped = false; }
            else if (character === '\\') { escaped = true; }
            else if (character === '"') { quoted = false; }
        } else if (character === '"') { quoted = true; }
        else if (character === '[' || character === '{') {
            if (depth === 1) { start = index; startLine = line; }
            depth++;
        } else if (character === ']' || character === '}') {
            depth--;
            if (depth === 1 && start >= 0) {
                const raw = text.slice(start, index + 1);
                frames.push({ raw, json: escapeStringNewlines(raw).text, line: startLine });
                start = -1;
            }
        }
        if (character === '\n') { line++; }
    }
    return frames;
}

export function caseRowFrames(text: string): CaseRowFrames {
    const parseRepair: CaseParseRepair[] = [];
    const original = text.split(/\r?\n/);
    const lines = [...original];
    const first = lines.findIndex(line => line.trim().length > 0);
    let last = lines.length - 1;
    while (last >= 0 && !lines[last].trim()) { last--; }
    if (first >= 0 && first < last && /^```[^`]*$/.test(lines[first].trim()) && lines[last].trim() === '```') {
        lines[first] = ' '.repeat(lines[first].length);
        lines[last] = ' '.repeat(lines[last].length);
        parseRepair.push({ line: first + 1, kind: 'code-fence' });
    }
    const joined = lines.join('\n');
    if (joined.trim().startsWith('[')) {
        const repaired = escapeStringNewlines(joined);
        let array: unknown;
        try { array = JSON.parse(repaired.text); } catch { array = undefined; }
        if (Array.isArray(array) && array.every(object)) {
            const arrayLine = Math.max(1, lines.findIndex(line => line.trim().length > 0) + 1);
            parseRepair.push({ line: arrayLine, kind: 'json-array' });
            if (repaired.changed) { parseRepair.push({ line: arrayLine, kind: 'string-newlines' }); }
            return { frames: arrayFrames(joined), parseRepair };
        }
        if (Array.isArray(array)) {
            return { frames: [{ raw: joined.trim(), json: joined.trim(), line: Math.max(1, first + 1) }], parseRepair };
        }
    }
    const frames: CaseRowFrame[] = [];
    for (let index = 0; index < lines.length; index++) {
        const raw = original[index];
        if (!lines[index].trim() || lines[index].trim().startsWith('```')) { continue; }
        const end = raw.trim().startsWith('{') ? objectEnd(original, index) : undefined;
        if (end !== undefined && end >= index) {
            const combined = original.slice(index, end + 1).join('\n');
            const repaired = escapeStringNewlines(combined);
            if (repaired.changed && !repaired.outside) {
                try {
                    JSON.parse(repaired.text);
                    frames.push({ raw: combined, json: repaired.text, line: index + 1 });
                    parseRepair.push({ line: index + 1, kind: 'string-newlines' });
                    index = end;
                    continue;
                } catch {
                    // Preserve the original failure and allow following independent rows.
                    frames.push({ raw, json: raw.trim(), line: index + 1 });
                    continue;
                }
            }
        }
        frames.push({ raw, json: raw.trim(), line: index + 1 });
    }
    return { frames, parseRepair };
}

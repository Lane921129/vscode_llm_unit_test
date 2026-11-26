/**
 * Spec-drafter role (PR #26 Section 2).
 *
 * Runs ONLY when a target function has no docstring, no requirements, and no
 * comments. Drafts are saved to spec_draft.md for human confirmation and are
 * NEVER fed into any spec oracle prompt or basis check.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export const SPEC_DRAFT_FILE = 'spec_draft.md';
export const SPEC_DRAFT_MAX_LINES = 6;
export type SpecDraftsSetting = 'auto' | 'off';

export interface SpecDraftItem {
    id: string;
    text: string;
}

const SYSTEM = [
    'You draft a specification for a Python function so that a human can confirm or correct it.',
    'The code may contain bugs. Describe the behavior the function is meant to have, judging from its name, parameters, docstring and comments.',
    'Mark every statement that you could only take from the code itself with "(from code)", so the human checks it first.'
].join('\n');

export function getSpecDraftPrompt(source: string): { system: string; user: string } {
    const user = [
        'Function:',
        source,
        '',
        'Write at most 6 lines. Each line is one testable statement about inputs and outputs, in the form:',
        'D1: <statement>',
        "Use the user's language (Traditional Chinese). Output only those lines."
    ].join('\n');
    return { system: SYSTEM, user };
}

/** True if Python source contains any `#` comment outside string literals. */
export function hasPythonComments(source: string): boolean {
    let i = 0;
    const len = source.length;
    while (i < len) {
        const ch = source[i];
        if (ch === '#') { return true; }
        if (ch === '"' || ch === "'") {
            const triple = source.slice(i, i + 3) === ch.repeat(3);
            const delim = triple ? ch.repeat(3) : ch;
            i += delim.length;
            while (i < len) {
                if (source[i] === '\\') { i += 2; continue; }
                if (source.slice(i, i + delim.length) === delim) { i += delim.length; break; }
                if (!triple && source[i] === '\n') { i += 1; break; }
                i += 1;
            }
            continue;
        }
        i += 1;
    }
    return false;
}

export function shouldDraftSpec(options: {
    docstring: string | null | undefined;
    requirementsCount: number;
    targetSource: string;
    comments?: readonly string[];
}): boolean {
    if (options.docstring?.trim()) { return false; }
    if (options.requirementsCount > 0) { return false; }
    if (options.comments ? options.comments.length > 0 : hasPythonComments(options.targetSource)) { return false; }
    return true;
}

const DRAFT_LINE = /^(?:[-*+]\s+)?\**(D[1-9]\d*)\**\s*[:：]\s*(.+)$/;

export function parseSpecDraftResponse(response: string): SpecDraftItem[] {
    const items: SpecDraftItem[] = [];
    const seen = new Set<string>();
    for (const raw of response.split(/\r?\n/)) {
        if (items.length >= SPEC_DRAFT_MAX_LINES) { break; }
        const m = DRAFT_LINE.exec(raw.trim());
        if (!m) { continue; }
        const [, id, text] = m;
        if (seen.has(id) || !text.trim()) { continue; }
        seen.add(id);
        items.push({ id, text: text.trim() });
    }
    return items;
}

export function writeSpecDraft(directory: string, items: readonly SpecDraftItem[]): string {
    const filePath = path.join(directory, SPEC_DRAFT_FILE);
    const content = items.map(item => `${item.id}: ${item.text}`).join('\n') + (items.length ? '\n' : '');
    fs.writeFileSync(filePath, content, 'utf8');
    return filePath;
}

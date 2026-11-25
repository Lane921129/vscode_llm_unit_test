/**
 * Persistent user decisions for case-table rows (PR #26 Section 5).
 *
 * Stored at `<projectRoot>/.llm-unit-test/decisions.json` (decisions-v1).
 * Reused on subsequent runs so confirmed rows skip the oracle and carry
 * oracleSource = 'user'. Evaluation scripts (eval_seeded_bugs.py) never read
 * this file.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CaseCall, needsSetup } from './caseTable';

export const DECISIONS_VERSION = 'decisions-v1';
export const DECISIONS_DIR = '.llm-unit-test';
export const DECISIONS_FILE = 'decisions.json';

export type UserVerdict = 'program-right' | 'program-wrong' | 'expected-behavior' | 'bug';

export interface UserDecisionEntry {
    targetFile: string;
    funcName: string;
    callKey: string;
    verdict: UserVerdict;
    decidedAt: string;
    requirementId?: string;
}

export interface UserDecisionsFile {
    version: typeof DECISIONS_VERSION;
    decisions: UserDecisionEntry[];
}

export function decisionsFilePath(projectRoot: string): string {
    return path.join(projectRoot, DECISIONS_DIR, DECISIONS_FILE);
}

export function normalizeTargetFileKey(filePath: string, projectRoot: string): string {
    const rel = path.relative(projectRoot, filePath);
    const chosen = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : path.basename(filePath);
    return chosen.replace(/\\/g, '/');
}

export function canonicalCallKey(call: CaseCall): string {
    if (needsSetup(call)) {
        return `setup:${call.needsSetup.trim()}`;
    }
    return `call:${call.args.trim()}|${call.kwargs.trim()}`;
}

export function readUserDecisions(projectRoot: string): UserDecisionsFile {
    const file = decisionsFilePath(projectRoot);
    if (!fs.existsSync(file)) {
        return { version: DECISIONS_VERSION, decisions: [] };
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<UserDecisionsFile>;
        if (parsed.version === DECISIONS_VERSION && Array.isArray(parsed.decisions)) {
            return { version: DECISIONS_VERSION, decisions: parsed.decisions };
        }
    } catch {
        // Damaged file falls back to empty decisions rather than crashing user workflow
    }
    return { version: DECISIONS_VERSION, decisions: [] };
}

export function writeUserDecisions(projectRoot: string, data: UserDecisionsFile): string {
    const file = decisionsFilePath(projectRoot);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
    return file;
}

export function recordUserDecision(projectRoot: string, entry: Omit<UserDecisionEntry, 'decidedAt'> & { decidedAt?: string }): UserDecisionsFile {
    const data = readUserDecisions(projectRoot);
    const full: UserDecisionEntry = {
        ...entry,
        decidedAt: entry.decidedAt ?? new Date().toISOString()
    };
    const idx = data.decisions.findIndex(
        d => d.targetFile === full.targetFile && d.funcName === full.funcName && d.callKey === full.callKey
    );
    if (idx >= 0) {
        data.decisions[idx] = full;
    } else {
        data.decisions.push(full);
    }
    writeUserDecisions(projectRoot, data);
    return data;
}

export function findUserDecision(
    decisions: readonly UserDecisionEntry[],
    filePath: string,
    projectRoot: string,
    funcName: string,
    call: CaseCall
): UserDecisionEntry | undefined {
    const targetFile = normalizeTargetFileKey(filePath, projectRoot);
    const key = canonicalCallKey(call);
    return decisions.find(d => d.targetFile === targetFile && d.funcName === funcName && d.callKey === key);
}

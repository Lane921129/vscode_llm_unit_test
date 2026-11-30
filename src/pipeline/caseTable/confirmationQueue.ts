/**
 * Batch confirmation queue (PR #26 Sections 3 & 4).
 *
 * Collects spec-mismatch rows, needs-review rows, and spec drafts into
 * `confirmation_queue.json` (confirmation-queue-v1) with stable hash IDs and
 * status transitions (open -> answered | skipped).
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CaseCall, CaseOutcome, CaseRow, needsSetup, ReferenceOutcome } from './caseTable';
import { SpecDraftItem } from '../../roles/specDrafter';
import { EquivalentCandidate } from './bugPatterns';
import { appendConfirmedRequirement } from './requirements';
import { canonicalCallKey, normalizeTargetFileKey, recordUserDecision, UserVerdict } from './userDecisions';

export const CONFIRMATION_QUEUE_VERSION = 'confirmation-queue-v1';
export const CONFIRMATION_QUEUE_FILE = 'confirmation_queue.json';
export type ConfirmationQueueSetting = 'auto' | 'off';

export type ConfirmationItemType = 'mismatch' | 'needs-review' | 'draft' | 'timeout';
export type ConfirmationItemStatus = 'open' | 'answered' | 'skipped';

export interface SuggestedFixInfo {
    line: number;
    before: string;
    after: string;
    patternId: string;
}

export interface ConfirmationQueueItem {
    id: string;
    type: ConfirmationItemType;
    status: ConfirmationItemStatus;
    targetFile: string;
    funcName: string;
    targetDirectory: string;
    rowId?: string;
    draftId?: string;
    call?: CaseCall;
    callDisplay?: string;
    originalActual?: CaseOutcome | null;
    specExpected?: CaseOutcome | null;
    oracleSource?: string | null;
    bases?: string[];
    reason?: string;
    suggestedFix?: SuggestedFixInfo | null;
    equivalentCandidates?: EquivalentCandidate[];
    referenceResults?: ReferenceOutcome[];
    timeoutMs?: number;
    elapsedMs?: number;
    draftText?: string;
    answer?: {
        action: string;
        confirmedText?: string;
        requirementId?: string;
        answeredAt: string;
    };
}

export interface ConfirmationQueueFile {
    version: typeof CONFIRMATION_QUEUE_VERSION;
    updatedAt: string;
    items: ConfirmationQueueItem[];
}

export function stableConfirmationId(targetKey: string, type: ConfirmationItemType, itemKey: string): string {
    return createHash('sha256').update(`${targetKey}::${type}::${itemKey}`).digest('hex').slice(0, 16);
}

function formatCallDisplay(call: CaseCall): string {
    return needsSetup(call) ? `<needs-setup: ${call.needsSetup}>` : `${call.args} ${call.kwargs}`;
}

function readSuggestedFixesByRow(targetDirectory: string): Map<string, { suggestedFix: SuggestedFixInfo; equivalentCandidates?: EquivalentCandidate[] }> {
    const map = new Map<string, { suggestedFix: SuggestedFixInfo; equivalentCandidates?: EquivalentCandidate[] }>();
    const pfPath = path.join(targetDirectory, 'pattern_findings.json');
    if (!fs.existsSync(pfPath)) { return map; }
    try {
        const data = JSON.parse(fs.readFileSync(pfPath, 'utf8')) as {
            findings?: Array<{ rowId?: string; verdict?: string; source?: string; decision?: string; patternId?: string; line?: number; before?: string; after?: string;
                equivalentCandidates?: EquivalentCandidate[] }>;
        };
        for (const f of data.findings ?? []) {
            if (f.rowId && (f.verdict === 'candidate' || f.decision === 'alternative-supported')
                && typeof f.line === 'number' && typeof f.before === 'string' && typeof f.after === 'string') {
                const equivalentCandidates = Array.isArray(f.equivalentCandidates) ? f.equivalentCandidates.filter(candidate => candidate
                    && typeof candidate.id === 'string' && typeof candidate.patternId === 'string' && Number.isInteger(candidate.line)
                    && typeof candidate.before === 'string' && typeof candidate.after === 'string') : [];
                map.set(f.rowId, { suggestedFix: { line: f.line, before: f.before, after: f.after, patternId: f.patternId ?? 'pattern-fix' },
                    ...(equivalentCandidates.length ? { equivalentCandidates } : {}) });
            }
        }
    } catch {
        // Ignore unreadable pattern_findings.json
    }
    return map;
}

export function buildTargetConfirmationItems(options: {
    filePath: string;
    projectRoot: string;
    funcName: string;
    targetDirectory: string;
    rows: readonly CaseRow[];
    drafts: readonly SpecDraftItem[];
}): ConfirmationQueueItem[] {
    const { filePath, projectRoot, funcName, targetDirectory, rows, drafts } = options;
    const targetFile = normalizeTargetFileKey(filePath, projectRoot);
    const targetKey = `${targetFile}::${funcName}`;
    const fixes = readSuggestedFixesByRow(targetDirectory);
    const items: ConfirmationQueueItem[] = [];

    for (const row of rows) {
        if (row.specFirst?.status === 'spec-ambiguous') {
            const callKey = canonicalCallKey(row.call);
            items.push({ id: stableConfirmationId(targetKey, 'needs-review', `${row.id}::${callKey}::spec-first`),
                type: 'needs-review', status: 'open', targetFile, funcName, targetDirectory, rowId: row.id,
                call: row.call, callDisplay: formatCallDisplay(row.call), originalActual: row.actual ?? null,
                oracleSource: 'spec-first', reason: 'spec-ambiguous: 規格對此輸入沒有明確答案', referenceResults: row.specFirst.results });
        }
        if (row.oracleStatus === 'spec-mismatch') {
            const callKey = canonicalCallKey(row.call);
            const bases = (row.predictions ?? []).map(p => p.basis).filter(Boolean);
            items.push({
                id: stableConfirmationId(targetKey, 'mismatch', `${row.id}::${callKey}`),
                type: 'mismatch',
                status: 'open',
                targetFile,
                funcName,
                targetDirectory,
                rowId: row.id,
                call: row.call,
                callDisplay: formatCallDisplay(row.call),
                originalActual: row.actual ?? null,
                specExpected: row.expected ? { kind: row.expected.kind, value: row.expected.value } : null,
                oracleSource: row.oracleSource ?? 'spec-oracle',
                bases,
                suggestedFix: fixes.get(row.id)?.suggestedFix ?? null,
                ...(fixes.get(row.id)?.equivalentCandidates ? { equivalentCandidates: fixes.get(row.id)!.equivalentCandidates } : {})
            });
        } else if (row.oracleStatus === 'needs-review') {
            const callKey = canonicalCallKey(row.call);
            const bases = (row.predictions ?? []).map(p => p.basis).filter(Boolean);
            items.push({
                id: stableConfirmationId(targetKey, 'needs-review', `${row.id}::${callKey}`),
                type: 'needs-review',
                status: 'open',
                targetFile,
                funcName,
                targetDirectory,
                rowId: row.id,
                call: row.call,
                callDisplay: formatCallDisplay(row.call),
                originalActual: row.actual ?? null,
                oracleSource: row.oracleSource ?? 'spec-oracle',
                bases,
                reason: row.oracleSource ?? row.reason ?? 'needs-review'
            });
        } else if (row.status === 'capture-failed' && row.reason === 'capture-timeout') {
            const callKey = canonicalCallKey(row.call);
            items.push({
                id: stableConfirmationId(targetKey, 'timeout', `${row.id}::${callKey}`),
                type: 'timeout',
                status: 'open',
                targetFile,
                funcName,
                targetDirectory,
                rowId: row.id,
                call: row.call,
                callDisplay: formatCallDisplay(row.call),
                reason: '這個輸入在時限內跑不完',
                ...(row.timeoutMs !== undefined ? { timeoutMs: row.timeoutMs } : {}),
                ...(row.elapsedMs !== undefined ? { elapsedMs: row.elapsedMs } : {})
            });
        }
    }

    for (const draft of drafts) {
        items.push({
            id: stableConfirmationId(targetKey, 'draft', draft.id),
            type: 'draft',
            status: 'open',
            targetFile,
            funcName,
            targetDirectory,
            draftId: draft.id,
            draftText: draft.text
        });
    }

    return items;
}

export function readConfirmationQueue(directory: string): ConfirmationQueueFile {
    const file = path.join(directory, CONFIRMATION_QUEUE_FILE);
    if (!fs.existsSync(file)) {
        return { version: CONFIRMATION_QUEUE_VERSION, updatedAt: new Date().toISOString(), items: [] };
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ConfirmationQueueFile>;
        if (parsed.version === CONFIRMATION_QUEUE_VERSION && Array.isArray(parsed.items)) {
            return { version: CONFIRMATION_QUEUE_VERSION, updatedAt: parsed.updatedAt ?? new Date().toISOString(), items: parsed.items };
        }
    } catch {
        // Fallback to empty queue
    }
    return { version: CONFIRMATION_QUEUE_VERSION, updatedAt: new Date().toISOString(), items: [] };
}

export function upsertConfirmationQueue(directory: string, newItems: readonly ConfirmationQueueItem[]): ConfirmationQueueFile {
    const queue = readConfirmationQueue(directory);
    const byId = new Map(queue.items.map(item => [item.id, item]));
    for (const item of newItems) {
        const existing = byId.get(item.id);
        if (existing && existing.status !== 'open') {
            byId.set(item.id, { ...item, status: existing.status, answer: existing.answer });
        } else {
            byId.set(item.id, item);
        }
    }
    const updated: ConfirmationQueueFile = {
        version: CONFIRMATION_QUEUE_VERSION,
        updatedAt: new Date().toISOString(),
        items: [...byId.values()]
    };
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, CONFIRMATION_QUEUE_FILE), JSON.stringify(updated, null, 2) + '\n', 'utf8');
    return updated;
}

export interface AnswerConfirmationOptions {
    queueDirectory: string;
    projectRoot: string;
    itemId: string;
    action: 'program-wrong' | 'program-right' | 'bug' | 'expected-behavior' | 'confirm-draft' | 'delete-draft' | 'skip';
    specText?: string;
    legacyRequirementsFile?: string;
    requirementsFiles?: readonly string[];
    date?: string;
}

export function answerConfirmationItem(options: AnswerConfirmationOptions): {
    queue: ConfirmationQueueFile;
    appendedRequirement?: { filePath: string; id: string; createdNewFile: boolean };
} {
    const queue = readConfirmationQueue(options.queueDirectory);
    const item = queue.items.find(entry => entry.id === options.itemId);
    if (!item) {
        throw new Error(`confirmation-item-not-found: ${options.itemId}`);
    }
    const now = new Date().toISOString();
    if (options.action === 'skip') {
        item.status = 'skipped';
        item.answer = { action: 'skip', answeredAt: now };
        fs.writeFileSync(path.join(options.queueDirectory, CONFIRMATION_QUEUE_FILE), JSON.stringify({ ...queue, updatedAt: now }, null, 2) + '\n', 'utf8');
        return { queue };
    }

    let appendedRequirement: { filePath: string; id: string; createdNewFile: boolean } | undefined;
    const textToWrite = (options.specText ?? (options.action === 'confirm-draft' ? item.draftText : ''))?.trim();

    if ((options.action === 'program-right' || options.action === 'expected-behavior' || options.action === 'confirm-draft') && textToWrite) {
        appendedRequirement = appendConfirmedRequirement({
            projectRoot: options.projectRoot,
            legacyFile: options.legacyRequirementsFile,
            files: options.requirementsFiles,
            content: textToWrite,
            targetFile: item.targetFile,
            funcName: item.funcName,
            date: options.date
        });
    }

    const verdictMap: Partial<Record<AnswerConfirmationOptions['action'], UserVerdict>> = {
        'program-wrong': 'program-wrong',
        'program-right': 'program-right',
        'bug': 'bug',
        'expected-behavior': 'expected-behavior'
    };
    const verdict = verdictMap[options.action];
    if (verdict && item.call) {
        recordUserDecision(options.projectRoot, {
            targetFile: item.targetFile,
            funcName: item.funcName,
            callKey: canonicalCallKey(item.call),
            verdict,
            ...(appendedRequirement ? { requirementId: appendedRequirement.id } : {})
        });
    }

    item.status = 'answered';
    item.answer = {
        action: options.action,
        ...(textToWrite ? { confirmedText: textToWrite } : {}),
        ...(appendedRequirement ? { requirementId: appendedRequirement.id } : {}),
        answeredAt: now
    };
    queue.updatedAt = now;
    fs.writeFileSync(path.join(options.queueDirectory, CONFIRMATION_QUEUE_FILE), JSON.stringify(queue, null, 2) + '\n', 'utf8');
    return { queue, appendedRequirement };
}

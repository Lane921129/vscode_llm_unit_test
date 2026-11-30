import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { getSpecReferencePrompt, privateReferenceText, ReferenceRule, DroppedReferenceRule } from '../../roles/specReference';
import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { ProcessTimeoutError } from '../../utils/processRunner';
import { currentExecution } from '../executionContext';
import { currentTargetBudget } from '../targetBudget';
import { pythonToolPath } from '../pythonTools';
import { CaseOutcome, CaseRow, needsSetup, ReferenceOutcome, ReferenceRowEvidence } from './caseTable';
import { CaseTableFacts, CaseTableParameter } from './caseTableFacts';
import type { CapturedCase, RowDecision } from './runRowStage';
import { SpecSources } from './specSources';
import { readSpecFirstSamples, specFirstSkipReason } from './specFirstSettings';
import { ReferenceSample, sampleSpecReferences } from './specReferenceSamples';

export interface SpecFirstReport {
    applied: boolean; skippedReason: string | null; samples: number; validSamples: number;
    rules: (ReferenceRule & { sample: number })[];
    droppedRules: (DroppedReferenceRule & { sample: number })[];
    rowsChecked: number; matched: number; escalated: number; confirmedMismatch: number; ambiguous: number; silent: number; errors: number;
}
export interface ReferenceAssessment extends ReferenceRowEvidence { expected?: CaseOutcome }
interface Options {
    facts: CaseTableFacts; spec: SpecSources; directory: string; samples: number; knownSecrets?: readonly string[];
    ask: (system: string, user: string, options: { role: 'spec-reference'; temperature: number }) => Promise<string>;
    runTool: (script: string, args: string[], input?: string) => Promise<{ code: number | null; stdout: string; stderr: string }>;
}

/** One target's independent references. No source or actual is ever sent to its model/worker. */
export function createSpecFirst(options: Options) {
    const wanted = readSpecFirstSamples(options.samples);
    const report: SpecFirstReport = { applied: false, skippedReason: specFirstSkipReason(options.facts, options.spec) ?? null,
        samples: wanted, validSamples: 0, rules: [], droppedRules: [], rowsChecked: 0, matched: 0, escalated: 0,
        confirmedMismatch: 0, ambiguous: 0, silent: 0, errors: 0 };
    const samples: ReferenceSample[] = [], assessments = new Map<string, ReferenceAssessment>();
    const confirmed = new Set<string>(), cache = new Map<string, ReferenceOutcome[]>();
    const decisionCache = new Map<string, RowDecision>();
    let parameters: CaseTableParameter[] = [];
    const safe = (text: string) => privateReferenceText(text, options.knownSecrets);
    const codeHash = (sample: ReferenceSample) => createHash('sha256').update(safe(sample.code)).digest('hex');
    const publish = () => fs.writeFileSync(path.join(options.directory, 'spec_first.json'), safe(JSON.stringify({ ...report,
        sampleRecords: samples.map(sample => ({ index: sample.index, valid: sample.valid, reason: sample.reason, codeSha256: codeHash(sample) })),
        rows: [...assessments].map(([rowId, result]) => ({ rowId, ...result })) }, null, 2)) + '\n', 'utf8');
    function recalculate() {
        const values = [...assessments.values()];
        report.rowsChecked = values.length;
        report.matched = values.filter(row => row.status === 'spec-matched').length;
        report.escalated = values.filter(row => row.status === 'escalate').length;
        report.ambiguous = values.filter(row => row.status === 'spec-ambiguous').length;
        report.silent = values.filter(row => row.results.some(result => result.status === 'silent')).length;
        report.errors = values.filter(row => row.results.some(result => result.status === 'error')).length;
        report.confirmedMismatch = confirmed.size;
        publish();
    }
    const malformed = () => new AnalysisStageError('tool', 'spec-reference', 'Malformed specification reference tool report.', { reasonCode: 'spec-reference-tool-malformed' });
    async function tool(request: object, compare = false): Promise<Record<string, unknown>> {
        const run = await options.runTool(pythonToolPath(compare ? 'caseOracleCompare' : 'specReference'), [], JSON.stringify(request));
        let value: unknown;
        try { value = JSON.parse(run.stdout); } catch { throw malformed(); }
        if (!value || typeof value !== 'object' || Array.isArray(value)) { throw malformed(); }
        const result = value as Record<string, unknown>;
        if (!compare && (request as { operation?: string }).operation === 'contract'
            && result.version === 'spec-reference-v1' && result.error === 'invalid-parameters' && (run.code === 1 || run.code === 0)) { return result; }
        if (run.code !== 0) { throw malformed(); }
        if (result.error || (!compare && result.version !== 'spec-reference-v1')) { throw malformed(); }
        return result;
    }
    async function prepare() {
        currentExecution()?.throwIfCancelled();
        currentTargetBudget()?.assertRemaining();
        publish();
        if (report.skippedReason) { return; }
        const contract = await tool({ version: 'spec-reference-request-v1', operation: 'contract', parameters: options.facts.parameters,
            methodKind: options.facts.methodKind });
        if (contract.error === 'invalid-parameters') { report.skippedReason = 'unsupported-parameter-contract'; publish(); return; }
        const expectedParameters = options.facts.methodKind === 'class' ? options.facts.parameters.slice(1) : options.facts.parameters;
        if (typeof contract.signature !== 'string' || !/^reference\([^\r\n]*\)$/.test(contract.signature)
            || !Array.isArray(contract.defaults) || !Array.isArray(contract.parameters)
            || JSON.stringify(contract.parameters) !== JSON.stringify(expectedParameters)
            || contract.defaults.length !== expectedParameters.length
            || contract.defaults.some((item, index) => !item || item.name !== expectedParameters[index].name
                || !(item.value === null || typeof item.value === 'string'))) { throw malformed(); }
        parameters = contract.parameters as CaseTableParameter[];
        const input = { functionName: options.facts.target, signature: contract.signature,
            defaults: contract.defaults as { name: string; value: string | null }[], specification: options.spec };
        const prompt = getSpecReferencePrompt(input, options.knownSecrets);
        fs.writeFileSync(path.join(options.directory, 'spec_reference_prompt.json'), JSON.stringify(prompt, null, 2) + '\n', 'utf8');
        await sampleSpecReferences(input, options.spec, wanted, options.ask, async code => {
            if (safe(code) !== code) { return { valid: false, reason: 'sensitive-reference-code' }; }
            const result = await tool({ version: 'spec-reference-request-v1', operation: 'validate', code, parameters });
            if (typeof result.valid !== 'boolean' || (result.reason !== undefined && typeof result.reason !== 'string')) { throw malformed(); }
            return { valid: result.valid, ...(typeof result.reason === 'string' ? { reason: result.reason } : {}) };
        }, { knownSecrets: options.knownSecrets, onSample: sample => {
            samples.push(sample);
            if (sample.code) {
                const originalIsSafe = safe(sample.code) === sample.code;
                fs.writeFileSync(path.join(options.directory, `spec_reference_${sample.index}${originalIsSafe ? '.py' : '.rejected.txt'}`), safe(sample.code), 'utf8');
            }
            fs.writeFileSync(path.join(options.directory, `spec_reference_${sample.index}.json`), safe(JSON.stringify({
                index: sample.index, valid: sample.valid, reason: sample.reason, codeSha256: codeHash(sample),
                rules: sample.rules, droppedRules: sample.droppedRules }, null, 2)) + '\n', 'utf8');
            report.validSamples = samples.filter(item => item.valid).length;
            report.rules = samples.flatMap(item => item.rules.map(rule => ({ sample: item.index, ...rule })));
            report.droppedRules = samples.flatMap(item => item.droppedRules.map(rule => ({ sample: item.index, ...rule })));
            publish();
        } });
        report.applied = report.validSamples >= 2;
        report.skippedReason = report.applied ? null : 'insufficient-valid-samples';
        publish();
    }
    const key = (row: CaseRow) => createHash('sha256').update(JSON.stringify({ id: row.id, call: row.call })).digest('hex');
    const failed = (reason: string) => samples.filter(sample => sample.valid).map(sample => ({ sample: sample.index, status: 'error' as const, reason }));
    async function assess(cases: CapturedCase[]): Promise<Map<string, ReferenceAssessment>> {
        if (!report.applied) { return new Map(); }
        const requested = new Map<string, CapturedCase>();
        for (const item of cases) {
            if (!cache.has(key(item.row))) {
                if (needsSetup(item.row.call)) { cache.set(key(item.row), failed('reference-inputs-not-literal')); }
                else if (item.row.mocks.length > 0) { cache.set(key(item.row), failed('row-uses-mocks')); }
                else { requested.set(key(item.row), item); }
            }
        }
        if (requested.size) {
            const budget = currentTargetBudget();
            currentExecution()?.throwIfCancelled(); budget?.assertRemaining();
            const reserve = budget ? Math.min(120000, budget.limits.timeoutMs / 3) : 0;
            const phaseMs = Math.min(110000, (budget?.remainingMs() ?? Infinity) - reserve);
            if (phaseMs < 1000) { for (const hash of requested.keys()) { cache.set(hash, failed('target-time-reserved')); } }
            else {
                let result: Record<string, unknown> | undefined;
                try { result = await tool({ version: 'spec-reference-request-v1', samples: samples.filter(sample => sample.valid)
                    .map(sample => ({ index: sample.index, code: sample.code })), parameters,
                rows: [...requested.values()].map(({ row }) => ({ id: row.id, ...(!needsSetup(row.call) ? row.call : {}) })),
                phaseTimeoutSeconds: phaseMs / 1000 }); }
                catch (error) {
                    currentExecution()?.throwIfCancelled(); budget?.assertRemaining();
                    if (!(error instanceof ProcessTimeoutError)) { throw error; }
                    for (const hash of requested.keys()) { cache.set(hash, failed('host-timeout')); }
                }
                if (result) {
                    if (!Array.isArray(result.rows) || result.rows.length !== requested.size) { throw malformed(); }
                    const wantedRows = new Map([...requested].map(([hash, item]) => [item.row.id, hash]));
                    const seen = new Set<string>();
                    for (const raw of result.rows) {
                        if (!raw || typeof raw !== 'object' || typeof raw.rowId !== 'string' || !wantedRows.has(raw.rowId)
                            || seen.has(raw.rowId) || !Array.isArray(raw.results) || raw.results.length !== report.validSamples) { throw malformed(); }
                        const ids = new Set<number>();
                        for (const outcome of raw.results) {
                            if (!outcome || !samples.some(sample => sample.valid && sample.index === outcome.sample) || ids.has(outcome.sample)
                                || !['return', 'raise', 'silent', 'error'].includes(outcome.status)
                                || (['return', 'raise'].includes(outcome.status) && typeof outcome.value !== 'string')
                                || (outcome.reason !== undefined && typeof outcome.reason !== 'string')) { throw malformed(); }
                            ids.add(outcome.sample);
                        }
                        seen.add(raw.rowId); cache.set(wantedRows.get(raw.rowId)!, raw.results as ReferenceOutcome[]);
                    }
                }
            }
        }
        const comparison = await tool({ operation: 'reference-consensus', rows: cases.map(item => ({ rowId: item.row.id,
            results: cache.get(key(item.row)), actual: item.capture.actual, actualMro: item.capture.exception?.mro })) }, true);
        if (!Array.isArray(comparison.rows) || comparison.rows.length !== cases.length) { throw malformed(); }
        const byId = new Map(cases.map(item => [item.row.id, item]));
        const result = new Map<string, ReferenceAssessment>();
        for (const raw of comparison.rows) {
            const item = byId.get(raw?.rowId);
            if (!item || result.has(raw.rowId) || !['spec-matched', 'escalate', 'spec-ambiguous'].includes(raw.classification)
                || typeof raw.representationOnly !== 'boolean'
                || (raw.classification !== 'spec-ambiguous' && (!raw.expected || !['return', 'raise'].includes(raw.expected.kind)
                    || typeof raw.expected.value !== 'string'))) { throw malformed(); }
            const assessment: ReferenceAssessment = { status: raw.classification, representationOnly: raw.representationOnly,
                results: cache.get(key(item.row))!, ...(raw.expected ? { expected: raw.expected as CaseOutcome } : {}) };
            result.set(raw.rowId, assessment); assessments.set(raw.rowId, assessment);
        }
        recalculate();
        return result;
    }
    function annotate(item: CapturedCase, assessment: ReferenceAssessment): CaseRow {
        return { ...item.row, specFirst: { status: assessment.status, representationOnly: assessment.representationOnly, results: assessment.results } };
    }
    function matched(item: CapturedCase, assessment: ReferenceAssessment): RowDecision {
        const row = annotate(item, assessment), actual = item.capture.actual!;
        return { row: { ...row, actual, oracleStatus: 'spec-matched', oracleSource: 'spec-first',
            expected: { ...actual, source: 'spec', confirmedBySpec: true }, predictions: prediction(assessment.expected!) },
        expectation: { ...actual, exceptionReference: item.capture.exception?.reference ?? null } };
    }
    function prediction(expected: CaseOutcome) {
        const rule = samples.find(sample => sample.valid)!.rules[0];
        return [{ ...expected, basis: rule.quote, basisVerified: true, basisSource: rule.basisSource }];
    }
    const decisionKey = (row: CaseRow) => key(row) + JSON.stringify(row.actual);
    function recordDecision(decision: RowDecision) {
        const row = decision.row;
        if (row.oracleSource === 'spec-first') { decisionCache.set(decisionKey(row), decision); }
        if (row.oracleSource === 'spec-first' && row.oracleStatus === 'spec-mismatch') { confirmed.add(row.id); }
        else { confirmed.delete(row.id); }
        recalculate();
    }
    function cachedDecision(item: CapturedCase): RowDecision | undefined {
        const saved = decisionCache.get(decisionKey({ ...item.row, actual: item.capture.actual }));
        if (!saved) { return; }
        return { ...saved, row: { ...item.row, actual: item.capture.actual, expected: saved.row.expected,
            predictions: saved.row.predictions, oracleStatus: saved.row.oracleStatus, oracleSource: saved.row.oracleSource,
            downgradeReason: saved.row.downgradeReason } };
    }
    return { report, prepare, assess, annotate, matched, prediction, recordDecision, cachedDecision, publish, privateText: safe };
}
export type SpecFirst = ReturnType<typeof createSpecFirst>;

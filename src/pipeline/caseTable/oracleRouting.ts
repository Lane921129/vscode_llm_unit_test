import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { isExecutionCancelled } from '../executionContext';
import * as fs from 'fs';
import * as path from 'path';
import { getRelationPrompt, getSpecPredictionPrompt, parseRelationPrediction, parseSpecPrediction, SPEC_PREDICTION_TEMPERATURE } from '../../roles/specOracle';
import { CaseOutcome, CaseRow } from './caseTable';
import { PatternFinding, PatternFindingsReport, PatternOptions, countPairwiseVotes, sourceEdit, otherEquivalentCandidates } from './bugPatterns';
import { createPatternSource, PatternGroup } from './patternSource';
import { collectPairwiseVotes } from './pairwiseVoting';
import { CapturedCase, MutantAlternative, RowDecision, observedExpectation } from './runRowStage';
import { OracleComparison } from './oracleDecision';
import { OptionalModelFailureRecord, optionalModelRequestFailure } from './optionalModelFailure';
import { basisSource, hasSpecSource } from './specSources';
import { NonSuspiciousScan, readNonSuspiciousScan, readPairwiseBudget } from './caseTableSettings';
import { seedReferenceDecisions, reuseReferenceFinding } from './specFirstRouting';

export type OracleRouting = 'suspicious-first' | 'all-rows';
export const readOracleRouting = (value: unknown): OracleRouting => value === 'all-rows' ? 'all-rows' : 'suspicious-first';

/** Count each original candidate across rows before choosing a representative.
 * Python merges equal outcomes per row, not globally equivalent implementations.
 */
export function planPatternComparisons(groups: PatternGroup[], cases: CapturedCase[], consumed: Set<string>) {
    const order = new Map(cases.map((item, index) => [item.row.id, index]));
    const priority = (item: CapturedCase) => item.row.origin === 'analyst' ? 0
        : item.row.origin === 'docstring-example' ? 1 : item.row.origin === 'variant' ? 3 : 2;
    const candidates = new Map<string, { candidate: PatternGroup['candidate']; rows: Map<string, PatternGroup> }>();
    for (const group of groups) {
        for (const candidate of group.candidates) {
            const entry = candidates.get(candidate.id) ?? { candidate, rows: new Map<string, PatternGroup>() };
            if (!entry.rows.has(group.item.row.id)) { entry.rows.set(group.item.row.id, group); }
            candidates.set(candidate.id, entry);
        }
    }
    const result: Array<PatternGroup & { differingRows: number }> = [];
    const sorted = [...candidates.values()].sort((a, b) => a.rows.size - b.rows.size || a.candidate.rank - b.candidate.rank);
    for (const { candidate, rows } of sorted) {
        if (consumed.has(candidate.id)) { continue; }
        const group = [...rows.values()].sort((a, b) => priority(a.item) - priority(b.item)
            || order.get(a.item.row.id)! - order.get(b.item.row.id)!)[0];
        const merged = group.candidates.map(item => item.id);
        // Equality of outcomes is scoped to this row. A member judged at a
        // different row cannot suppress a new candidate sharing this outcome.
        merged.forEach(id => consumed.add(id));
        consumed.add(candidate.id);
        result.push({ ...group, candidate, differingRows: rows.size,
            difference: { ...group.difference, candidateId: candidate.id } });
    }
    return result;
}
type Source = NonNullable<PatternFinding['source']>;
interface Options extends Omit<PatternOptions, 'ask'> {
    patterns: boolean;
    pairwiseBudget?: number;
    nonSuspiciousScan?: NonSuspiciousScan;
    remainingLogicalRequests?: () => number;
    preparedSource?: ReturnType<typeof createPatternSource>;
    compare: (request: object) => Promise<OracleComparison>;
    ask: (system: string, user: string, options: { role: 'analyst-spec' | 'analyst-spec-pairwise'; temperature: number;
        step?: 'spec-prediction' | 'relation' | 'scan' }) => Promise<string>;
}

export function applySuspiciousPairwise(prior: RowDecision, alternative: CaseOutcome, finding: PatternFinding): RowDecision {
    if (prior.row.oracleStatus === 'spec-mismatch') { return prior; }
    if (finding.alternativeVotes >= 2 && finding.observedVotes === 0) {
        if (prior.row.oracleStatus === 'spec-matched' && prior.row.expected?.confirmedBySpec) {
            return { row: { ...prior.row, oracleStatus: 'needs-review' }, expectation: prior.expectation };
        }
        return { row: { ...prior.row, oracleStatus: 'spec-mismatch', oracleSource: finding.source,
            expected: { ...alternative, source: 'spec', confirmedBySpec: true, votes: finding.alternativeVotes } }, expectation: null };
    }
    if (finding.observedVotes > 0 && prior.row.actual && prior.row.oracleStatus !== 'needs-review') {
        return { row: { ...prior.row, oracleStatus: 'spec-matched', oracleSource: finding.source,
            expected: { ...prior.row.actual, source: 'spec', confirmedBySpec: false, preferredBySpec: true, votes: 1 } }, expectation: prior.expectation };
    }
    return prior;
}

/** Routes concrete hypotheses, never free-form implementation or new prompts. */
export function createSuspiciousDecider(options: Options) {
    const source = options.patterns ? options.preparedSource ?? createPatternSource(options, true) : undefined;
    const captures = new Map<string, CapturedCase>();
    const seenPairs = new Set<string>();
    const consumedCandidates = new Set<string>();
    const relationRows = new Set<string>();
    const judgedRows = new Set<string>();
    const scannedRows = new Set<string>();
    const scanSetting = readNonSuspiciousScan(options.nonSuspiciousScan);
    const requestFailures: OptionalModelFailureRecord[] = [];
    const report: PatternFindingsReport = { version: 'pattern-findings-v1', routing: 'suspicious-first',
        candidateCount: 0, distinguishableCandidates: 0, budget: readPairwiseBudget(options.pairwiseBudget), usedGroups: 0, budgetExhausted: false,
        unjudgedGroups: 0, skippedSourceRows: { relation: 0, prediction: 0 }, relationCheckedRows: 0, scan: { checkedRows: 0, disagreements: 0, unverifiedDisagreements: 0, escalated: 0, skippedForBudget: 0 }, findings: [] };
    const publish = () => {
        report.budgetExhausted = report.usedGroups >= report.budget;
        if (source?.executions.length) { report.differentialExecutions = source.executions; }
        if (options.specFirst) { report.specFirst = options.specFirst.report; }
        fs.writeFileSync(path.join(options.directory, 'pattern_findings.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    };
    publish();
    const verified = (basis: string) => basisSource(basis, options.spec, true) !== undefined;
    function failure(error: unknown, rowId: string, step: OptionalModelFailureRecord['step']): string {
        const reasonCode = optionalModelRequestFailure(error);
        if (!reasonCode) { throw error; }
        requestFailures.push({ rowId, step, reasonCode });
        return reasonCode;
    }
    async function compare(item: CapturedCase, alternative: CaseOutcome) {
        return options.compare({ actual: item.capture.actual, actualMro: item.capture.exception?.mro ?? [], predictions: [alternative] });
    }
    const recordBasis = (decisions: Map<string, RowDecision>, id: string, basis: string) => {
        if (basisSource(basis, options.spec, true) === 'comment') {
            const prior = decisions.get(id)!;
            decisions.set(id, { ...prior, row: { ...prior.row, commentBased: true } });
        }
    };
    async function judge(decisions: Map<string, RowDecision>, item: CapturedCase, alternative: CaseOutcome, origin: Source,
        metadata: Partial<PatternFinding> = {}) {
        alternative = { kind: alternative.kind, value: alternative.value };
        const current = decisions.get(item.row.id)!;
        if (origin !== 'spec-first' && reuseReferenceFinding(options.specFirst, current, item, alternative, report.findings, origin, metadata)) {
            publish(); return;
        }
        const key = JSON.stringify([item.row.id, alternative]);
        if (seenPairs.has(key)) { return; }
        seenPairs.add(key);
        if (origin === 'mutant-pairwise') { report.mutantGroups = (report.mutantGroups ?? 0) + 1; }
        else {
            if (report.usedGroups >= report.budget) { report.unjudgedGroups++; return; }
            report.usedGroups++;
        }
        judgedRows.add(item.row.id);
        const prior = decisions.get(item.row.id)!;
        const finding: PatternFinding = { ...metadata, rowId: item.row.id, source: origin,
            originalActual: item.capture.actual!, candidateActual: alternative, votes: [], observedVotes: 0,
            alternativeVotes: 0, decision: 'inconclusive', priorStatus: prior.row.oracleStatus };
        try {
            const voting = origin === 'spec-first' && options.specFirst ? { ...options,
                ask: (system: string, user: string, request: { role: 'analyst-spec-pairwise'; temperature: number }) =>
                    options.ask(system, options.specFirst!.privateText(user), request) } : options;
            await collectPairwiseVotes(voting, item.row, item.capture.actual!, alternative, finding.votes, true);
            const counts = countPairwiseVotes(finding.votes);
            finding.observedVotes = counts.observed;
            finding.alternativeVotes = counts.alternative;
            finding.decision = counts.alternative >= 2 && counts.observed === 0 ? 'alternative-supported'
                : counts.observed > 0 ? 'observed-preferred' : 'inconclusive';
            const next = applySuspiciousPairwise(prior, alternative, finding);
            decisions.set(item.row.id, next);
            finding.resultStatus = next.row.oracleStatus;
        } catch (error) {
            const counts = countPairwiseVotes(finding.votes);
            finding.observedVotes = counts.observed;
            finding.alternativeVotes = counts.alternative;
            finding.reasonCode = failure(error, item.row.id, 'pairwise');
            finding.decision = 'request-failed';
        }
        if (finding.votes.some(vote => vote.basisSource === 'comment')) { recordBasis(decisions, item.row.id, finding.votes.find(vote => vote.basisSource === 'comment')!.basis); }
        report.findings.push(finding);
        publish();
    }
    async function decide(cases: CapturedCase[], mutants: readonly MutantAlternative[] = []): Promise<Map<string, RowDecision>> {
        const decisions = new Map<string, RowDecision>();
        for (const item of cases) { captures.set(item.row.id, item); }
        await seedReferenceDecisions(options.specFirst, cases, decisions, async item => {
            if (item.row.origin === 'docstring-example' && item.row.docstringExpected) { judgedRows.add(item.row.id); }
            return item.row.origin === 'docstring-example' && item.row.docstringExpected
                ? await options.decideExpected(item.row, item.capture) : observedExpectation(item.row, item.capture);
        }, (item, alternative) => judge(decisions, item, alternative, 'spec-first'), id => judgedRows.add(id));
        if (!hasSpecSource(options.spec) || options.fallbackSpec === false) { publish(); return decisions; }
        const mutantRows = new Set(mutants.map(mutant => mutant.rowId));
        const candidateRows = new Set<string>(mutantRows);
        for (const mutant of mutants) {
            const item = cases.find(entry => entry.row.id === mutant.rowId);
            if (!item) { continue; }
            await judge(decisions, item, mutant.outcome, 'mutant-pairwise', { candidateId: mutant.mutantId,
                patternId: 'mutant-pairwise', line: mutant.line, before: mutant.before, after: mutant.after });
        }
        const sourceCases = cases.filter(item => !mutantRows.has(item.row.id));
        if (source && sourceCases.length) {
            const groups = await source.differences(sourceCases);
            report.candidateCount = source.candidateCount;
            report.distinguishableCandidates = source.distinguishableCandidates;
            for (const { candidate, candidates, difference, item, differingRows } of planPatternComparisons(groups, cases, consumedCandidates)) {
                candidateRows.add(item.row.id);
                await judge(decisions, item, difference.candidateActual, 'pattern-fix', { ...difference,
                    patternId: candidate.patternId, rank: candidate.rank, line: candidate.line, before: candidate.before,
                    after: candidate.after, edit: sourceEdit(options.source, candidate.source), differingRows,
                    equivalentCandidates: otherEquivalentCandidates(candidates, candidate.id) });
            }
        }
        // Generated variants retain the generator's operator-priority order.
        for (const item of cases) {
            const row = item.row;
            if (row.origin !== 'variant' || !row.parentRowId || candidateRows.has(row.id) || relationRows.has(row.id)
                || (row.specFirst && row.specFirst.status !== 'spec-ambiguous')) { continue; }
            const parent = captures.get(row.parentRowId);
            if (!parent || report.relationCheckedRows! >= 12) { continue; }
            if (report.usedGroups >= report.budget) { report.skippedSourceRows!.relation++; continue; }
            relationRows.add(row.id);
            judgedRows.add(row.id);
            report.relationCheckedRows!++;
            try {
                const prompt = getRelationPrompt(options.spec, parent.row, row, options.target);
                const prediction = parseRelationPrediction(await options.ask(prompt.system, prompt.user,
                    { role: 'analyst-spec', step: 'relation', temperature: SPEC_PREDICTION_TEMPERATURE }));
                if (!prediction) { continue; }
                recordBasis(decisions, row.id, prediction.basis);
                const relationSource = basisSource(prediction.basis, options.spec, true);
                const relationPrior = decisions.get(row.id)!;
                decisions.set(row.id, { ...relationPrior, row: { ...relationPrior.row, predictions: [{ kind: parent.capture.actual!.kind,
                    value: `relation:${prediction.relation}`, basis: prediction.basis, basisVerified: verified(prediction.basis),
                    ...(relationSource ? { basisSource: relationSource } : {}) }] } });
                if (prediction.relation === 'unspecified' || !verified(prediction.basis)) { continue; }
                const comparison = await compare(item, parent.capture.actual!);
                if (!comparison.parsed || !comparison.actualLiteral) { continue; }
                const same = comparison.matchesActual;
                if (prediction.relation === 'same' && !same) { await judge(decisions, item, parent.capture.actual!, 'relation-pairwise'); }
                else if (prediction.relation === 'different' && same) {
                    const prior = decisions.get(row.id)!;
                    if (prior.row.oracleStatus !== 'spec-mismatch') {
                        decisions.set(row.id, { ...prior, row: { ...prior.row, oracleStatus: 'needs-review', oracleSource: 'relation' } });
                    }
                }
            } catch (error) { failure(error, row.id, 'relation'); }
        }
        for (const item of cases) {
            const row = item.row;
            if (['analyst', 'variant', 'docstring-example'].includes(row.origin) || candidateRows.has(row.id)
                || (row.specFirst && row.specFirst.status !== 'spec-ambiguous')) { continue; }
            if (report.usedGroups >= report.budget) { report.skippedSourceRows!.prediction++; continue; }
            judgedRows.add(row.id);
            try {
                const prompt = getSpecPredictionPrompt(options.spec, row, options.target);
                const prediction = parseSpecPrediction(await options.ask(prompt.system, prompt.user,
                    { role: 'analyst-spec', step: 'spec-prediction', temperature: SPEC_PREDICTION_TEMPERATURE }));
                if (!prediction) { continue; }
                recordBasis(decisions, row.id, prediction.basis);
                const predictionSource = basisSource(prediction.basis, options.spec, true);
                const predictionPrior = decisions.get(row.id)!;
                decisions.set(row.id, { ...predictionPrior, row: { ...predictionPrior.row, predictions: [{ ...prediction,
                    basisVerified: verified(prediction.basis), ...(predictionSource ? { basisSource: predictionSource } : {}) }] } });
                const comparison = await compare(item, prediction);
                if (!comparison.parsed || !comparison.actualLiteral) { continue; }
                if (comparison.matchesActual) {
                    const prior = decisions.get(row.id)!;
                    const source = basisSource(prediction.basis, options.spec, true);
                    decisions.set(row.id, { ...prior, row: { ...prior.row, predictions: [{ ...prediction, basisVerified: verified(prediction.basis), ...(source ? { basisSource: source } : {}) }],
                        oracleStatus: 'spec-matched', oracleSource: 'spec-oracle',
                        expected: { ...item.capture.actual!, source: 'spec', confirmedBySpec: false, votes: 1 } } });
                } else { await judge(decisions, item, prediction, 'prediction-pairwise'); }
            } catch (error) { failure(error, row.id, 'spec-prediction'); }
        }
        publish();
        return decisions;
    }
    // Called after candidate/relation/prediction/mutant and QA work, never before it.
    async function scan(cases: CapturedCase[]): Promise<Map<string, RowDecision>> {
        const decisions = new Map(cases.map(item => [item.row.id, {
            row: item.row,
            expectation: item.row.oracleStatus === 'spec-mismatch' || item.row.oracleStatus === 'needs-review'
                ? null : { ...item.capture.actual!, exceptionReference: item.capture.exception?.reference ?? null }
        } as RowDecision]));
        if (scanSetting === 'off' || !hasSpecSource(options.spec) || options.fallbackSpec === false) { return decisions; }
        const priority = (item: CapturedCase) => ({ analyst: 0, reviewer: 1, 'quality-analyst': 2, variant: 3, 'docstring-example': 4 })[item.row.origin];
        const eligible = cases.filter(item => item.capture.actual && !judgedRows.has(item.row.id) && !scannedRows.has(item.row.id)
            && item.row.oracleSource !== 'user' && !['spec-mismatch', 'needs-review'].includes(item.row.oracleStatus ?? ''))
            .sort((a, b) => priority(a) - priority(b));
        const metrics = report.scan!;
        const log = (item: CapturedCase, status: string, prediction?: CaseOutcome & { basis: string }) => {
            fs.appendFileSync(path.join(options.directory, 'scan_events.jsonl'), JSON.stringify({ rowId: item.row.id, source: 'scan',
                status, actual: item.capture.actual, ...(prediction ? { prediction } : {}) }) + '\n', 'utf8');
        };
        for (let index = 0; index < eligible.length && scannedRows.size < 40; index++) {
            const item = eligible[index];
            if ((options.remainingLogicalRequests?.() ?? Infinity) < 8) {
                metrics.skippedForBudget += Math.min(eligible.length - index, 40 - scannedRows.size); break;
            }
            scannedRows.add(item.row.id);
            metrics.checkedRows++;
            try {
                const prompt = getSpecPredictionPrompt(options.spec, item.row, options.target);
                const prediction = parseSpecPrediction(await options.ask(prompt.system, prompt.user,
                    { role: 'analyst-spec', step: 'scan', temperature: SPEC_PREDICTION_TEMPERATURE }));
                if (!prediction) { log(item, 'unknown'); continue; }
                const comparison = await compare(item, prediction);
                if (!comparison.parsed || !comparison.actualLiteral) { log(item, 'unknown', prediction); continue; }
                if (comparison.matchesActual) { log(item, 'matched', prediction); continue; }
                metrics.disagreements++;
                if (!verified(prediction.basis)) {
                    metrics.unverifiedDisagreements++; log(item, 'unverified-disagreement', prediction); continue;
                }
                if (report.usedGroups >= report.budget) {
                    metrics.skippedForBudget++; log(item, 'pairwise-budget', prediction); continue;
                }
                metrics.escalated++;
                log(item, 'escalated', prediction);
                await judge(decisions, item, prediction, 'scan');
                recordBasis(decisions, item.row.id, prediction.basis);
            } catch (error) {
                // Scanning is optional. Exhausted count/token budgets cannot discard
                // already measured tests; deadlines and cancellation still propagate.
                if (!isExecutionCancelled() && error instanceof AnalysisStageError && error.stage === 'target-budget' && error.category === 'budget') {
                    metrics.skippedForBudget += Math.min(eligible.length - index, 40 - scannedRows.size + 1); break;
                }
                log(item, failure(error, item.row.id, 'scan'));
            } finally { publish(); }
        }
        publish();
        return decisions;
    }
    return Object.assign(decide, { report, requestFailures, scan });
}

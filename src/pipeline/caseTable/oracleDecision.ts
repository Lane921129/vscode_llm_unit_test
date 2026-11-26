/**
 * Spec-oracle grading per architecture 1.3, used as the row stage's decideExpected hook.
 *
 * k independent predictions per row (each with at most one format correction),
 * compared in Python (3.3). Grades:
 *   spec-matched        consistent and equal to the captured outcome -> formal test, expected from spec
 *   spec-mismatch       consistent, different, every basis verified  -> NOT in formal tests; spec value goes to test_spec_mismatch.py
 *   needs-review        consistent, different, basis unverified      -> formal test with the observed value, listed for review
 *   prediction-unstable inconsistent or missing predictions          -> formal test with the observed value
 * Observed values are never used to correct a prediction.
 */
import { pythonToolPath } from '../pythonTools';
import { runSpawn } from '../../utils/processRunner';
import { CaseOutcome, CasePrediction, CaseRow } from './caseTable';
import { CaptureReport } from './rowExecution';
import { RowExpectation } from './rowToTest';
import { observedExpectation } from './runRowStage';
import { SpecSources, basisSource, basisVerified, hasSpecSource } from './specSources';
import {
    RelationPrediction, SPEC_PREDICTION_COUNT, SPEC_PREDICTION_TEMPERATURE, SpecPrediction,
    getRelationCorrectionPrompt, getRelationPrompt, getSpecPredictionCorrectionPrompt, getSpecPredictionPrompt,
    parseRelationPrediction, parseSpecPrediction
} from '../../roles/specOracle';
import { OptionalModelFailureRecord, optionalModelRequestFailure } from './optionalModelFailure';

const UNEXPECTED_BUILTIN_EXCEPTIONS = new Set(['TypeError', 'AttributeError', 'IndexError', 'KeyError']);

export interface OracleComparison {
    parsed: boolean;
    consistent: boolean;
    matchesActual: boolean;
    actualLiteral: boolean;
}

export interface SpecDeciderOptions {
    spec: SpecSources;
    functionName: string;
    ask: (system: string, user: string, options: { role: 'analyst-spec' | 'analyst-spec-correction'; temperature?: number; step?: 'spec-prediction' | 'relation' }) => Promise<string>;
    /** Test seam; defaults to python_scripts/case_oracle_compare.py. */
    compare?: (request: object) => Promise<OracleComparison>;
    python: string;
    k?: number;
    rowsById?: ReadonlyMap<string, CaseRow>;
}

export function isUnexpectedBuiltinException(spec: SpecSources, row: CaseRow, capture: CaptureReport): boolean {
    if (row.origin !== 'variant' && row.category !== 'edge-variant') { return false; }
    if (capture.actual?.kind !== 'raise' || !UNEXPECTED_BUILTIN_EXCEPTIONS.has(capture.actual.value)) { return false; }
    const doc = spec.docstring ?? '';
    const hasReturnContract = Boolean(spec.returns?.trim())
        || /\bReturns?\s*:/i.test(doc)
        || /\bReturn\b/i.test(doc)
        || spec.requirements.some(r => /\breturns?\b/i.test(r.text));
    if (!hasReturnContract) { return false; }
    return !doc.includes(capture.actual.value) && !spec.requirements.some(r => r.text.includes(capture.actual!.value));
}

export function createSpecDecider(options: SpecDeciderOptions) {
    const k = options.k ?? SPEC_PREDICTION_COUNT;
    const compare = options.compare ?? (async (request: object) => {
        const run = await runSpawn(options.python, ['-B', pythonToolPath('caseOracleCompare')], { timeout: 10000, input: JSON.stringify(request) });
        const report = JSON.parse(run.stdout);
        if (report.error) { throw new Error(`case-oracle-compare-failed: ${report.error}`); }
        return report as OracleComparison;
    });

    async function predictOnce(row: CaseRow): Promise<SpecPrediction | null> {
        const prompt = getSpecPredictionPrompt(options.spec, row, options.functionName);
        const first = await options.ask(prompt.system, prompt.user, { role: 'analyst-spec', temperature: SPEC_PREDICTION_TEMPERATURE, step: 'spec-prediction' });
        const parsed = parseSpecPrediction(first);
        if (parsed) { return parsed; }
        const correction = getSpecPredictionCorrectionPrompt(options.spec, row, options.functionName, first);
        return parseSpecPrediction(await options.ask(correction.system, correction.user, { role: 'analyst-spec-correction', temperature: SPEC_PREDICTION_TEMPERATURE, step: 'spec-prediction' }));
    }

    /** Rows whose spec requests failed for a model reason: they keep the observed value (observed-unconfirmed). */
    const requestFailures: OptionalModelFailureRecord[] = [];
    const capturedActuals = new Map<string, CaseOutcome>();

    async function predictRelationOnce(originalRow: CaseRow, variantRow: CaseRow): Promise<RelationPrediction | null> {
        const prompt = getRelationPrompt(options.spec, originalRow, variantRow, options.functionName);
        const first = await options.ask(prompt.system, prompt.user, { role: 'analyst-spec', temperature: SPEC_PREDICTION_TEMPERATURE, step: 'relation' });
        const parsed = parseRelationPrediction(first);
        if (parsed) { return parsed; }
        const correction = getRelationCorrectionPrompt(options.spec, originalRow, variantRow, options.functionName, first);
        return parseRelationPrediction(await options.ask(correction.system, correction.user, { role: 'analyst-spec-correction', temperature: SPEC_PREDICTION_TEMPERATURE, step: 'relation' }));
    }

    function applyUnexpectedExceptionFallback(row: CaseRow, capture: CaptureReport, observed: { row: CaseRow; expectation: RowExpectation }): { row: CaseRow; expectation: RowExpectation } {
        if (isUnexpectedBuiltinException(options.spec, row, capture)) {
            return { row: { ...observed.row, oracleStatus: 'needs-review', oracleSource: 'unexpected-exception' }, expectation: observed.expectation };
        }
        return observed;
    }

    async function decideExpected(row: CaseRow, capture: CaptureReport): Promise<{ row: CaseRow; expectation: RowExpectation | null }> {
        if (capture.actual) { capturedActuals.set(row.id, capture.actual); }
        const baseObserved = observedExpectation(row, capture);
        const record = (prediction: SpecPrediction): CasePrediction => {
            const source = basisSource(prediction.basis, options.spec);
            if (source === 'comment') {
                row = { ...row, commentBased: true };
                baseObserved.row = { ...baseObserved.row, commentBased: true };
            }
            return { ...prediction, basisVerified: basisVerified(prediction.basis, options.spec), ...(source ? { basisSource: source } : {}) };
        };

        if (row.origin === 'docstring-example' && row.docstringExpected) {
            const comparison = await compare({ actual: capture.actual, actualMro: capture.exception?.mro ?? [], predictions: [row.docstringExpected] });
            const recorded: CasePrediction[] = [{ ...row.docstringExpected, basis: 'docstring example', basisVerified: true, basisSource: 'docstring' }];
            if (comparison.matchesActual) {
                return {
                    row: { ...baseObserved.row, predictions: recorded, expected: { ...capture.actual!, source: 'spec', confirmedBySpec: true },
                        oracleStatus: 'spec-matched', oracleSource: 'docstring-example' },
                    expectation: baseObserved.expectation
                };
            }
            return {
                row: { ...baseObserved.row, predictions: recorded, expected: { ...row.docstringExpected, source: 'spec', confirmedBySpec: true },
                    oracleStatus: 'spec-mismatch', oracleSource: 'docstring-example' },
                expectation: null
            };
        }

        if ((row.origin === 'variant' || row.category === 'edge-variant') && row.parentRowId) {
            const parentRow = options.rowsById?.get(row.parentRowId);
            const parentActual = capturedActuals.get(row.parentRowId);
            if (!hasSpecSource(options.spec) || !parentRow || !parentActual) {
                return applyUnexpectedExceptionFallback(row, capture, baseObserved);
            }
            const relationPredictions: RelationPrediction[] = [];
            let missingRelation = false;
            try {
                for (let attempt = 0; attempt < k; attempt++) {
                    const pred = await predictRelationOnce(parentRow, row);
                    if (pred) {
                        relationPredictions.push(pred);
                        record({ kind: parentActual.kind, value: `relation:${pred.relation}`, basis: pred.basis });
                    } else { missingRelation = true; }
                }
            } catch (error) {
                const reasonCode = optionalModelRequestFailure(error);
                if (!reasonCode) { throw error; }
                requestFailures.push({ rowId: row.id, step: 'spec-prediction', reasonCode });
                baseObserved.row = { ...baseObserved.row, predictions: relationPredictions.map(item => record({
                    kind: parentActual.kind, value: `relation:${item.relation}`, basis: item.basis })) };
                return applyUnexpectedExceptionFallback(row, capture, baseObserved);
            }
            const recorded: CasePrediction[] = relationPredictions.map(item => record({
                kind: parentActual.kind, value: `relation:${item.relation}`, basis: item.basis,
            }));
            const observedWithRel = observedExpectation({ ...row, predictions: recorded }, capture);
            const consistent = !missingRelation && relationPredictions.length === k
                && relationPredictions.every(item => item.relation === relationPredictions[0].relation);
            if (!consistent || relationPredictions[0].relation === 'unspecified') {
                return applyUnexpectedExceptionFallback(row, capture, observedWithRel);
            }
            if (!recorded.every(item => item.basisVerified)) {
                return { row: { ...observedWithRel.row, oracleStatus: 'needs-review', oracleSource: 'relation' }, expectation: observedWithRel.expectation };
            }
            const comparison = await compare({ actual: capture.actual, actualMro: capture.exception?.mro ?? [], predictions: [parentActual] });
            const relation = relationPredictions[0].relation;
            const contradicts = (relation === 'same' && !comparison.matchesActual) || (relation === 'different' && comparison.matchesActual);
            if (contradicts) {
                return {
                    row: {
                        ...observedWithRel.row,
                        ...(relation === 'same' ? { expected: { ...parentActual, source: 'spec' as const, confirmedBySpec: true } } : {}),
                        oracleStatus: 'spec-mismatch',
                        oracleSource: 'relation'
                    },
                    expectation: null
                };
            }
            return {
                row: { ...observedWithRel.row, expected: { ...capture.actual!, source: 'spec', confirmedBySpec: true },
                    oracleStatus: 'spec-matched', oracleSource: 'relation' },
                expectation: observedWithRel.expectation
            };
        }

        if (!hasSpecSource(options.spec)) {
            return baseObserved;
        }

        const predictions: SpecPrediction[] = [];
        let missing = false;
        try {
            for (let attempt = 0; attempt < k; attempt++) {
                const prediction = await predictOnce(row);
                if (prediction) { predictions.push(prediction); record(prediction); } else { missing = true; }
            }
        } catch (error) {
            const reasonCode = optionalModelRequestFailure(error);
            if (!reasonCode) { throw error; }
            requestFailures.push({ rowId: row.id, step: 'spec-prediction', reasonCode });
            baseObserved.row = { ...baseObserved.row, predictions: predictions.map(record) };
            return baseObserved;
        }
        const recorded: CasePrediction[] = predictions.map(record);
        const observed = observedExpectation({ ...row, predictions: recorded }, capture);
        if (missing) { return { row: { ...observed.row, oracleStatus: 'prediction-unstable' }, expectation: observed.expectation }; }
        const comparison = await compare({ actual: capture.actual, actualMro: capture.exception?.mro ?? [], predictions });
        if (!comparison.consistent) { return { row: { ...observed.row, oracleStatus: 'prediction-unstable' }, expectation: observed.expectation }; }
        if (!comparison.actualLiteral) { return observed; }
        if (comparison.matchesActual) {
            return { row: { ...observed.row, expected: { ...capture.actual!, source: 'spec', confirmedBySpec: true }, oracleStatus: 'spec-matched', oracleSource: 'spec-oracle' },
                expectation: observed.expectation };
        }
        if (recorded.every(item => item.basisVerified)) {
            const spec = predictions[0];
            return { row: { ...observed.row, expected: { kind: spec.kind, value: spec.value, source: 'spec', confirmedBySpec: true },
                oracleStatus: 'spec-mismatch', oracleSource: 'spec-oracle' }, expectation: null };
        }
        return { row: { ...observed.row, oracleStatus: 'needs-review', oracleSource: 'spec-oracle' }, expectation: observed.expectation };
    }
    return Object.assign(decideExpected, { requestFailures, compare });
}

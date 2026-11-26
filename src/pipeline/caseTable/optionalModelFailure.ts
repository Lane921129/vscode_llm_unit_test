import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { isExecutionCancelled } from '../executionContext';

/**
 * Reason code when an optional v2 model request failed for a model reason (model-api, model-format, or a request
 * timeout after the provider retries). Such a failure only affects its row or round. Cancellation, the target budget
 * (including its deadline, which is also a timeout) and every non-model failure return undefined and must propagate.
 */
export function optionalModelRequestFailure(error: unknown): string | undefined {
    if (isExecutionCancelled() || !(error instanceof AnalysisStageError) || error.stage === 'target-budget') { return undefined; }
    if (error.category !== 'model-api' && error.category !== 'model-format' && error.category !== 'timeout') { return undefined; }
    const diagnostic = error.diagnostic as { reasonCode?: unknown; httpStatus?: unknown } | undefined;
    if (typeof diagnostic?.reasonCode === 'string' && diagnostic.reasonCode) { return diagnostic.reasonCode; }
    return typeof diagnostic?.httpStatus === 'number' ? `http-${diagnostic.httpStatus}` : error.category;
}

export interface OptionalModelFailureRecord {
    rowId: string;
    step: 'spec-prediction' | 'relation' | 'pairwise' | 'row-setup' | 'row-fix' | 'quality-analyst' | 'coverage-followup' | 'scan';
    reasonCode: string;
}

/** Counts per reason code for v2_result.json and final_report.md. */
export function summarizeOptionalModelFailures(records: readonly OptionalModelFailureRecord[]) {
    const reasonCodes: Record<string, number> = {};
    for (const record of records) { reasonCodes[record.reasonCode] = (reasonCodes[record.reasonCode] ?? 0) + 1; }
    return { count: records.length, reasonCodes, rows: records.map(record => ({ ...record })) };
}

import { AnalysisStageError } from '../../utils/executionFailureCategory';

export function readPairwiseBudget(value: unknown): number {
    if (value === undefined) { return 32; }
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 64) {
        throw new AnalysisStageError('environment', 'case-table-config', 'pairwiseBudget must be an integer between 1 and 64.',
            { reasonCode: 'pairwise-budget-invalid' });
    }
    return value;
}

import { AnalysisStageError } from '../../utils/executionFailureCategory';
import type { CaseTableFacts } from './caseTableFacts';
import { hasSpecSource, SpecSources } from './specSources';

export type SpecFirstSetting = 'off' | 'auto';
export type SpecFirstSkipReason = 'no-spec' | 'has-dependencies' | 'instance-method' | 'async';
export function readSpecFirst(value: unknown): SpecFirstSetting {
    if (value === undefined || value === 'off') { return 'off'; }
    if (value === 'auto') { return 'auto'; }
    throw new AnalysisStageError('environment', 'case-table-config', 'specFirst must be off or auto.', { reasonCode: 'spec-first-invalid' });
}
export function readSpecFirstSamples(value: unknown): number {
    if (value === undefined) { return 3; }
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 5) { return value; }
    throw new AnalysisStageError('environment', 'case-table-config', 'specFirstSamples must be an integer between 1 and 5.', { reasonCode: 'spec-first-samples-invalid' });
}
export function specFirstSkipReason(facts: Pick<CaseTableFacts, 'dependencies' | 'methodKind' | 'isAsync'>,
    spec: SpecSources): SpecFirstSkipReason | undefined {
    if (!hasSpecSource(spec)) { return 'no-spec'; }
    if (facts.dependencies.length) { return 'has-dependencies'; }
    if (facts.methodKind === 'instance') { return 'instance-method'; }
    if (facts.isAsync) { return 'async'; }
    return undefined;
}

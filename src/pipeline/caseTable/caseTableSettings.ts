import { AnalysisStageError } from '../../utils/executionFailureCategory';
import type { BugPatternsSetting } from './bugPatterns';
import type { SpecFirstSetting } from './specFirstSettings';

export type OracleMode = 'teacher' | 'hybrid';
export function readOracleMode(value: unknown): OracleMode {
    if (value === undefined || value === 'teacher') { return 'teacher'; }
    if (value === 'hybrid') { return 'hybrid'; }
    throw new AnalysisStageError('environment', 'case-table-config', 'oracleMode must be teacher or hybrid.',
        { reasonCode: 'oracle-mode-invalid' });
}

export function resolveOracleModeSettings(options: {
    oracleMode?: OracleMode;
    specFirst?: SpecFirstSetting;
    bugPatterns?: BugPatternsSetting;
    nonSuspiciousScan?: NonSuspiciousScan;
}): {
    oracleMode: OracleMode;
    specFirst: SpecFirstSetting;
    bugPatterns: BugPatternsSetting;
    nonSuspiciousScan: NonSuspiciousScan;
} {
    const oracleMode: OracleMode = options.oracleMode ?? 'hybrid';
    if (oracleMode === 'teacher') {
        return {
            oracleMode,
            specFirst: options.specFirst ?? 'auto',
            bugPatterns: options.bugPatterns ?? 'off',
            nonSuspiciousScan: options.nonSuspiciousScan ?? 'off'
        };
    }
    return {
        oracleMode,
        specFirst: options.specFirst ?? 'off',
        bugPatterns: options.bugPatterns ?? 'auto',
        nonSuspiciousScan: options.nonSuspiciousScan ?? 'auto'
    };
}

export type NonSuspiciousScan = 'auto' | 'off';
export function readNonSuspiciousScan(value: unknown): NonSuspiciousScan {
    if (value === undefined || value === 'auto') { return 'auto'; }
    if (value === 'off') { return 'off'; }
    throw new AnalysisStageError('environment', 'case-table-config', 'nonSuspiciousScan must be auto or off.',
        { reasonCode: 'non-suspicious-scan-invalid' });
}

export function readPairwiseBudget(value: unknown): number {
    if (value === undefined) { return 32; }
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 64) {
        throw new AnalysisStageError('environment', 'case-table-config', 'pairwiseBudget must be an integer between 1 and 64.',
            { reasonCode: 'pairwise-budget-invalid' });
    }
    return value;
}

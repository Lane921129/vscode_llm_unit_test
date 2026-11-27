export const MODEL_REQUEST_STEPS = ['analyst', 'review', 'setup', 'spec-prediction', 'relation', 'pairwise', 'scan',
    'quality-analyst', 'bug-fixer', 'other'] as const;
export type ModelRequestStep = typeof MODEL_REQUEST_STEPS[number] | 'spec-first';
export type ModelRequestsByStep = Record<typeof MODEL_REQUEST_STEPS[number], number> & { 'spec-first'?: number };
export const emptyModelRequestSteps = (): ModelRequestsByStep => Object.fromEntries(MODEL_REQUEST_STEPS.map(step => [step, 0])) as ModelRequestsByStep;

export function modelRequestStep(role: string, explicit?: 'spec-prediction' | 'relation' | 'scan'): ModelRequestStep {
    if (explicit) { return explicit; }
    if (role === 'spec-reference') { return 'spec-first'; }
    if (role.startsWith('analyst-scenario')) { return 'analyst'; }
    if (role.startsWith('case-table-review')) { return 'review'; }
    if (role === 'writer-row-setup') { return 'setup'; }
    if (role === 'analyst-spec-pairwise') { return 'pairwise'; }
    if (role.startsWith('analyst-spec')) { return 'spec-prediction'; }
    if (role.startsWith('quality-analyst')) { return 'quality-analyst'; }
    if (role === 'bug-fixer-row') { return 'bug-fixer'; }
    return 'other';
}

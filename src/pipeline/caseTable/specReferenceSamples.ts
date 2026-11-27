import { getSpecReferencePrompt, parseSpecReference, SpecReferenceInput, ReferenceRule, DroppedReferenceRule } from '../../roles/specReference';
import { SPEC_PREDICTION_TEMPERATURE } from '../../roles/specOracle';
import { SpecSources } from './specSources';
import { optionalModelRequestFailure } from './optionalModelFailure';
import { readSpecFirstSamples } from './specFirstSettings';
import { currentExecution } from '../executionContext';
import { currentTargetBudget } from '../targetBudget';

export interface ReferenceSample {
    index: number; code: string; rules: ReferenceRule[]; droppedRules: DroppedReferenceRule[];
    valid: boolean; reason?: string;
}
export async function sampleSpecReferences(input: SpecReferenceInput, spec: SpecSources, count: number,
    ask: (system: string, user: string, options: { role: 'spec-reference'; temperature: number }) => Promise<string>,
    validateCode: (code: string) => Promise<{ valid: boolean; reason?: string }>,
    options: { knownSecrets?: readonly string[]; onSample?: (sample: ReferenceSample) => void } = {}): Promise<ReferenceSample[]> {
    count = readSpecFirstSamples(count);
    const prompt = getSpecReferencePrompt(input, options.knownSecrets), samples: ReferenceSample[] = [];
    const add = (sample: ReferenceSample) => { samples.push(sample); options.onSample?.(sample); };
    for (let index = 1; index <= count; index++) {
        currentExecution()?.throwIfCancelled();
        currentTargetBudget()?.assertRemaining();
        let response: string;
        try { response = await ask(prompt.system, prompt.user, { role: 'spec-reference', temperature: index === 1 ? SPEC_PREDICTION_TEMPERATURE : 0.6 }); }
        catch (error) {
            const reason = optionalModelRequestFailure(error);
            if (!reason) { throw error; }
            add({ index, code: '', rules: [], droppedRules: [], valid: false, reason }); continue;
        }
        const parsed = parseSpecReference(response, spec, options.knownSecrets);
        if (parsed.reason) { add({ index, ...parsed, valid: false }); continue; }
        const validation = await validateCode(parsed.code);
        add({ index, ...parsed, ...validation });
    }
    return samples;
}

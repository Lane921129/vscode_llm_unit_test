import { getSpecReferencePrompt, parseSpecReference, SpecReferenceInput, ReferenceRule, DroppedReferenceRule } from '../../roles/specReference';
import { SPEC_PREDICTION_TEMPERATURE } from '../../roles/specOracle';
import { SpecSources } from './specSources';
import { optionalModelRequestFailure } from './optionalModelFailure';
import { readSpecFirstSamples } from './specFirstSettings';

export interface ReferenceSample {
    index: number; code: string; rules: ReferenceRule[]; droppedRules: DroppedReferenceRule[];
    valid: boolean; reason?: string;
}
export async function sampleSpecReferences(input: SpecReferenceInput, spec: SpecSources, count: number,
    ask: (system: string, user: string, options: { role: 'spec-reference'; temperature: number }) => Promise<string>,
    validateCode: (code: string) => Promise<{ valid: boolean; reason?: string }>): Promise<ReferenceSample[]> {
    count = readSpecFirstSamples(count);
    const prompt = getSpecReferencePrompt(input), samples: ReferenceSample[] = [];
    for (let index = 1; index <= count; index++) {
        let response: string;
        try { response = await ask(prompt.system, prompt.user, { role: 'spec-reference', temperature: index === 1 ? SPEC_PREDICTION_TEMPERATURE : 0.6 }); }
        catch (error) {
            const reason = optionalModelRequestFailure(error);
            if (!reason) { throw error; }
            samples.push({ index, code: '', rules: [], droppedRules: [], valid: false, reason }); continue;
        }
        const parsed = parseSpecReference(response, spec);
        if (parsed.reason) { samples.push({ index, ...parsed, valid: false }); continue; }
        const validation = await validateCode(parsed.code);
        samples.push({ index, ...parsed, ...validation });
    }
    return samples;
}

import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { CaseTableFacts, readCaseTableFacts } from '../pipeline/caseTable/caseTableFacts';
import { validateCaseTable } from '../pipeline/caseTable/caseTableStore';
import { basisSource, basisVerified, collectSpecSources, hasSpecSource, SpecSources } from '../pipeline/caseTable/specSources';
import { getPairwiseSpecPrompt, getRelationPrompt, getSpecPredictionPrompt } from '../roles/specOracle';
import { shouldDraftSpec } from '../roles/specDrafter';
import { createSuspiciousDecider } from '../pipeline/caseTable/oracleRouting';
import { observedExpectation } from '../pipeline/caseTable/runRowStage';
import { writeSpecMismatchArtifacts } from '../pipeline/caseTable/specMismatchReport';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { createSpecDecider } from '../pipeline/caseTable/oracleDecision';

const baseline = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../test/fixtures/spec-oracle/comments-off.json'), 'utf8')) as {
    spec: SpecSources; row: CaseRow; variant: CaseRow; prompts: Record<'value' | 'pair' | 'relation', { system: string; user: string }>;
};
const comment = 'Return the upper endpoint unchanged.';
const facts: CaseTableFacts = { version: 'case-table-facts-v1', target: 'limit', className: null, methodKind: 'module', isAsync: false,
    signature: baseline.spec.signature, parameters: [], returns: null, docstring: baseline.spec.docstring, branches: [], raises: [], dependencies: [],
    source: 'def limit(value, high=10):\n    # Return the upper endpoint unchanged.\n    # return high - 1\n    return high - 1\n', comments: [comment], commentsTruncated: false };
const outcome = (value: string) => ({ kind: 'return' as const, value });
const prompts = (spec: SpecSources) => ({ value: getSpecPredictionPrompt(spec, baseline.row, 'limit'),
    pair: getPairwiseSpecPrompt(spec, baseline.row, 'limit', outcome('10'), outcome('9')),
    relation: getRelationPrompt(spec, baseline.row, baseline.variant, 'limit') });

test('all three complete prompts retain base bytes when comments are empty or off; auto adds only approved text', () => {
    const off = collectSpecSources(facts, baseline.spec.requirements, 'off');
    assert.deepEqual(prompts(off), baseline.prompts);
    assert.deepEqual(prompts({ ...off, comments: [] }), baseline.prompts);
    const expected = JSON.parse(JSON.stringify(baseline.prompts)) as typeof baseline.prompts;
    for (const prompt of Object.values(expected)) {
        prompt.system = prompt.system.replace('Use only the docstring, type annotations and requirements given.',
            'Use only the docstring, type annotations, requirements and code comments given.');
        prompt.user = prompt.user.replace('R1: Keep high inclusive.', 'R1: Keep high inclusive.\n\nCode comments (written by the developer; they may be outdated, and the docstring and requirements take precedence):\n- ' + comment)
            .replace('copy word for word one passage from the docstring or from a single requirement that decides the answer',
                'copy word for word one passage from the docstring, from a single requirement, or from a single code comment that decides the answer');
    }
    assert.deepEqual(prompts(collectSpecSources(facts, baseline.spec.requirements)), expected);
});

test('comment-only specification, basis provenance precedence, legacy facts and filtered draft predicate', () => {
    const spec = collectSpecSources({ ...facts, docstring: null }, []);
    assert.ok(hasSpecSource(spec));
    assert.ok(basisVerified(comment, spec));
    assert.equal(basisSource(comment, spec, true), 'comment');
    assert.equal(basisSource(comment, { ...spec, requirements: [{ id: 'R1', text: comment }] }), 'requirement');
    assert.equal(basisSource(comment, { ...spec, docstring: comment, requirements: [{ id: 'R1', text: comment }] }), 'docstring');
    assert.equal(basisSource('invented requirement', spec), undefined);
    assert.equal(hasSpecSource(collectSpecSources({ ...facts, docstring: null }, [], 'off')), false);
    const { comments: _comments, commentsTruncated: _truncated, ...legacy } = facts;
    assert.deepEqual(readCaseTableFacts(JSON.stringify(legacy)).comments, []);
    assert.throws(() => readCaseTableFacts(JSON.stringify({ ...facts, commentsTruncated: 1 })), /commentsTruncated/);
    assert.throws(() => readCaseTableFacts(JSON.stringify({ ...facts, comments: ['字'.repeat(601)] })), /comments/);
    const draft = { docstring: null, requirementsCount: 0, targetSource: '# x = 3\ndef f():\n    pass' };
    assert.equal(shouldDraftSpec({ ...draft, comments: [] }), true);
    assert.equal(shouldDraftSpec(draft), false, 'off preserves the old comment predicate');
    assert.equal(shouldDraftSpec({ ...draft, comments: [comment] }), false);
});

test('comment-based pairwise votes persist the row flag, including partial optional failures, and mark reports', async t => {
    for (const fail of [false, true]) {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'comment-votes-'));
        t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
        let pairIndex = 0;
        const decider = createSuspiciousDecider({ source: facts.source, file: 'limit.py', target: 'limit', directory,
            spec: { ...baseline.spec, docstring: null, requirements: [], comments: [comment] }, importPaths: [], dependencies: [], patterns: false,
            runTool: async () => { throw new Error('No pattern tools expected.'); }, decideExpected: async (row, capture) => observedExpectation(row, capture),
            compare: async () => ({ parsed: true, consistent: true, matchesActual: false, actualLiteral: true }),
            ask: async system => {
                if (system.startsWith('You predict')) { return JSON.stringify({ expect: 'return 10', basis: comment }); }
                if (fail && pairIndex === 1) { throw new AnalysisStageError('timeout', 'model-request', 'timeout'); }
                return JSON.stringify({ choice: pairIndex++ % 2 === 0 ? 'B' : 'A', basis: comment });
            } });
        const row: CaseRow = { ...baseline.row, origin: 'quality-analyst' };
        const result = (await decider([{ row, capture: { id: row.id, status: 'captured', actual: outcome('9') } }])).get(row.id)!;
        assert.equal(result.row.commentBased, true);
        assert.ok(decider.report.findings[0].votes.every(vote => vote.basisSource === 'comment'));
        assert.equal(result.row.oracleStatus, fail ? 'observed-unconfirmed' : 'spec-mismatch');
        const stored = validateCaseTable({ version: 'case-table-v1', target: 'limit', rows: [result.row] });
        assert.equal(stored.rows[0].commentBased, true);
        assert.throws(() => validateCaseTable({ ...stored, rows: [{ ...result.row, commentBased: 'true' }] }), /commentBased/);
        if (!fail) {
            writeSpecMismatchArtifacts(directory, 'limit', [result.row], { moduleName: 'limit', target: 'limit', isAsync: false, methodKind: 'module', dependencies: [] }, new Map());
            assert.match(fs.readFileSync(path.join(directory, 'spec_mismatch.md'), 'utf8'), /comment-based/);
            assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'spec_mismatch.json'), 'utf8')).specMismatch[0].commentBased, true);
        }
    }
});

test('legacy value and relation predictions retain comment provenance even when later requests fail', async () => {
    for (const relation of [false, true]) {
        let requests = 0;
        const parent = { ...baseline.row, id: 'C1' };
        const row: CaseRow = relation ? { ...baseline.variant, id: 'C2', parentRowId: 'C1' } : { ...baseline.row };
        const spec = { ...baseline.spec, docstring: null, requirements: [], comments: [comment] };
        const decide = createSpecDecider({ spec, functionName: 'limit', python: 'unused', rowsById: new Map([['C1', parent]]),
            compare: async () => ({ parsed: true, consistent: true, actualLiteral: true, matchesActual: true }),
            ask: async () => {
                if (requests++ > 0) { throw new AnalysisStageError('timeout', 'model-request', 'timeout'); }
                return JSON.stringify(relation ? { relation: 'same', basis: comment } : { expect: 'return 10', basis: comment });
            } });
        if (relation) { await decide({ ...parent, origin: 'docstring-example', docstringExpected: outcome('10') }, { id: 'C1', status: 'captured', actual: outcome('10') }); }
        const result = await decide(row, { id: row.id, status: 'captured', actual: outcome('9') });
        assert.equal(result.row.commentBased, true);
    }
});

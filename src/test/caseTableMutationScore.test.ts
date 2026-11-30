import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const line = (fields: Record<string, string>) => JSON.stringify({ kwargs: '{}', mocks: '', requirement: '', ...fields });

async function run(source: string, target: string, rows: string[]) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-score-'));
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 'sample.py'), source, 'utf8');
    const replies = [rows.join('\n')];
    try {
        const result = await runCaseTablePipeline({ caseTableReview: 'off',
            filePath: path.join(project, 'sample.py'), funcName: target, projectRoot: project, outputPath: path.join(directory, 'out'),
            sessionDate: 'score', pythonExecutable: python, specOracle: 'off', qualityAnalyst: 'off', specDrafts: 'off', log: () => undefined,
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
            requestModel: async () => { const reply = replies.shift(); if (reply === undefined) { throw new Error('unexpected request'); } return reply; }
        });
        const summary = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
        const report = fs.readFileSync(path.join(result.directory, 'final_report.md'), 'utf8');
        return { result, summary, report };
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('no scorable mutants: passing tests stay usable with mutation "not applicable" instead of failed', async () => {
    const { result, summary, report } = await run('def ignore(value):\n    return None\n', 'ignore',
        [line({ scenario: 'any value', category: 'normal', args: '(3,)' })]);
    assert.equal(result.stage!.terminal, 'usable');
    assert.equal(result.stage!.mutation!.score, null);
    assert.equal(summary.mutation.score, null);
    assert.equal(summary.mutation.scoreVersion, 'mutation-score-v2');
    assert.equal(summary.mutation.reasonCode, 'no-scorable-mutants');
    assert.deepEqual(summary.mutation.counts, { killed: 0, survived: 0, timeout: 0, error: 0, notRun: 0 });
    assert.equal(summary.mutation.incomplete, false);
    assert.match(report, /- Mutation score: not applicable \(no-scorable-mutants; mutation-score-v2:/);
});

test('a mutant that never terminates counts as killed, and the target stays usable with a numeric score', async () => {
    // Terminates for every input (int() rejects inf/nan); the `// 2` -> `* 2` mutant loops forever for n > 1.
    const { result, summary, report } = await run('def halvings(n):\n    n = int(n)\n    count = 0\n    while n > 1:\n'
        + '        n = n // 2\n        count += 1\n    return count\n', 'halvings',
        [line({ scenario: 'eight halves three times', category: 'normal', args: '(8,)' }),
            line({ scenario: 'one needs no halving', category: 'boundary', args: '(1,)' })]);
    assert.equal(result.stage!.terminal, 'usable');
    const counts = summary.mutation.counts;
    assert.ok(counts.timeout >= 1, `expected an infinite-loop mutant to time out, got ${JSON.stringify(counts)}`);
    const expected = 100 * (counts.killed + counts.timeout) / (counts.killed + counts.survived + counts.timeout);
    assert.equal(summary.mutation.score, expected);
    assert.equal(result.stage!.mutation!.score, expected);
    assert.match(report, new RegExp(`timeout ${counts.timeout} \\(counted as killed\\)`));
});

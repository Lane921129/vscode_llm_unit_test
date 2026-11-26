import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

test('an immutable dependency patch fails only that row while following rows deliver passing tests', async t => {
    const root = path.resolve(__dirname, '../..');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'immutable-mock-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'sample.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/immutable_mock.py'), filePath);
    let requests = 0;
    const result = await runCaseTablePipeline({ filePath, projectRoot: directory, funcName: 'parse_year', outputPath: path.join(directory, 'out'),
        sessionDate: 'immutable', pythonExecutable: resolvePythonExecutable(undefined, root), specOracle: 'off', qualityAnalyst: 'off',
        caseTableReview: 'off', edgeVariants: 'off', bugPatterns: 'off', commentSpec: 'off', staticChecks: 'off', callChecks: 'off',
        specDrafts: 'off', confirmationQueue: 'off', log: () => undefined, mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
        requestModel: async () => {
            assert.equal(++requests, 1);
            return ["('2024-01-02',)", "('2024-01-02',)", "('',)"].map((args, index) => JSON.stringify({
                scenario: `date ${index}`, category: 'normal', args, kwargs: '{}', requirement: '',
                mocks: index === 0 ? 'datetime.strptime -> None' : ''
            })).join('\n');
        } });
    assert.deepEqual(result.rows.map(row => [row.status, row.reason]), [
        ['capture-failed', 'patch-target-immutable'], ['test-passed', undefined], ['test-passed', undefined]
    ]);
    assert.equal(result.stage?.passingMethods, 2);
    assert.ok(fs.existsSync(result.stage!.testFile!));
    assert.notEqual(result.stage?.reasonCode, 'runner-crashed');
});

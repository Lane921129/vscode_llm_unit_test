import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

test('late blind scan rejects an unanticipated bug and remeasures only retained formal tests', async t => {
    const root = path.resolve(__dirname, '../..');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'case-scan-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'sample.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/scan_bug.py'), filePath);
    let pairwise = 0;
    const result = await runCaseTablePipeline({ filePath, projectRoot: directory, funcName: 'adjust', outputPath: path.join(directory, 'out'),
        sessionDate: 'scan', pythonExecutable: resolvePythonExecutable(undefined, root), specOracle: 'auto', qualityAnalyst: 'off',
        caseTableReview: 'off', edgeVariants: 'off', bugPatterns: 'off', commentSpec: 'off', staticChecks: 'off', callChecks: 'off',
        specDrafts: 'off', log: () => undefined, mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
        requestModel: async (system, user) => {
            const basis = 'Return the supplied value unchanged.';
            if (system.startsWith('You predict')) {
                assert.ok(!user.includes('value + 2'));
                return JSON.stringify({ expect: user.includes('Call: adjust(7)') ? 'return 7' : 'return 0', basis });
            }
            if (system.startsWith('You judge')) { return JSON.stringify({ choice: pairwise++ % 2 === 0 ? 'B' : 'A', basis }); }
            return [0, 7].map(value => JSON.stringify({ scenario: `value ${value}`, category: 'normal', args: `(${value},)`, kwargs: '{}', mocks: '', requirement: '' })).join('\n');
        } });
    assert.equal(result.rows[0].status, 'test-passed');
    assert.equal(result.rows[1].oracleStatus, 'spec-mismatch');
    assert.equal(result.rows[1].oracleSource, 'scan');
    assert.equal(result.rows[1].expected?.value, '7');
    assert.equal(result.rows[1].actual?.value, '9');
    assert.equal(result.rows[1].status, 'captured');
    assert.equal(result.rows[1].testMethod, undefined);
    assert.equal(result.stage!.passingMethods, 1);
    const code = fs.readFileSync(result.stage!.testFile!, 'utf8');
    assert.ok(!code.includes('test_C2'));
    assert.ok(!code.includes('*(7,)'));
    assert.ok(result.stage!.coverage?.available);
    assert.equal(result.stage!.mutation?.run?.testHash, createHash('sha256').update(code).digest('hex'),
        'mutation binds the retained test file');
    assert.equal(result.stage!.mutation?.run?.baselinePassed, true);
    assert.match(fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8'), /scan/);
    const artifact = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
    assert.equal(artifact.modelRequestsByStep.scan, 2);
    assert.equal(artifact.modelRequestsByStep.pairwise, 3);
    assert.equal(result.modelRequests, 6);
});

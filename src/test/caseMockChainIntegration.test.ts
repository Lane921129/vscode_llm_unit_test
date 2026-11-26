import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

test('chain glue from Analyst is normalized before real capture and executable test generation', async t => {
    const root = path.resolve(__dirname, '../..');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'case-chain-glue-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    const filePath = path.join(project, 'auth.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/mock_chain_auth.py'), filePath);
    let requests = 0;
    const result = await runCaseTablePipeline({ filePath, funcName: 'authenticate_user', projectRoot: project,
        outputPath: path.join(directory, 'out'), sessionDate: 'chain', pythonExecutable: resolvePythonExecutable(undefined, root),
        specOracle: 'off', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'off', bugPatterns: 'off',
        commentSpec: 'off', staticChecks: 'off', callChecks: 'off', specDrafts: 'off', confirmationQueue: 'off', log: () => undefined,
        mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 }, requestModel: async () => {
            assert.equal(++requests, 1, 'valid chain rows need no format or fixture repair');
            return ["('user1', 'User One', 'admin')", 'None'].map((value, i) => JSON.stringify({
                scenario: i === 0 ? 'existing user' : 'unknown user', category: 'normal', args: "('user1', 'password')", kwargs: '{}',
                mocks: `_connect -> conn; conn.cursor -> cur; cur.execute -> None; cur.fetchone -> ${value}; conn.close -> None`, requirement: ''
            })).join('\n');
        } });
    assert.deepEqual(result.rows.map(row => row.status), ['test-passed', 'test-passed']);
    assert.deepEqual(result.rows[0].actual, { kind: 'return', value: "{'username': 'user1', 'name': 'User One', 'role': 'admin'}" });
    assert.deepEqual(result.rows[1].actual, { kind: 'return', value: 'None' });
    for (const row of result.rows) {
        assert.deepEqual(row.normalizations, ['chain-glue-mock-dropped']);
        assert.deepEqual(row.mocks.map(mock => mock.dependency), ['cur.execute', 'cur.fetchone', 'conn.close']);
    }
    assert.equal(result.stage?.passingMethods, 2);
    const generated = fs.readFileSync(result.stage!.testFile!, 'utf8');
    assert.ok(generated.includes("mock_0.return_value.cursor.return_value.fetchone.return_value = ('user1', 'User One', 'admin')"));
    assert.equal(typeof result.stage?.mutation?.score, 'number');
});

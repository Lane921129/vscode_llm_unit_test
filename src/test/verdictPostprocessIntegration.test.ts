import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

for (const oracleRouting of ['all-rows', 'suspicious-first'] as const) {
    for (const kind of ['representation-only', 'dependency-failure'] as const) {
        test(`${oracleRouting}: ${kind} becomes reviewable and delivers an observed formal test`, async t => {
            const root = path.resolve(__dirname, '../..');
            const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'weak-verdict-'));
            t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
            const source = path.join(directory, 'sample.py');
            fs.copyFileSync(path.join(root, 'src/test/fixtures/weak_verdict.py'), source);
            const target = kind === 'representation-only' ? 'numeric_text' : 'invoke';
            const expected = kind === 'representation-only' ? '10' : '7';
            const basis = kind === 'representation-only' ? 'Return the numeric value unchanged.' : 'Return the service result for positive values.';
            let pairwise = 0;
            const result = await runCaseTablePipeline({ filePath: source, funcName: target, projectRoot: directory, outputPath: path.join(directory, 'out'),
                pythonExecutable: resolvePythonExecutable(undefined, root), sessionDate: 'weak', oracleRouting,
                specOracle: 'auto', bugPatterns: 'off', qualityAnalyst: 'off', caseTableReview: 'off', edgeVariants: 'off',
                callChecks: 'off', staticChecks: 'off', specDrafts: 'off', log: () => undefined,
                mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
                requestModel: async system => {
                    if (system.startsWith('You predict')) { return JSON.stringify({ expect: `return ${expected}`, basis }); }
                    if (system.startsWith('You judge')) { return JSON.stringify({ choice: pairwise++ % 2 === 0 ? 'B' : 'A', basis }); }
                    return JSON.stringify({ scenario: 'policy example', category: kind === 'dependency-failure' ? 'dependency-failure' : 'normal',
                        args: kind === 'dependency-failure' ? '(7,)' : '(10,)', kwargs: '{}',
                        mocks: kind === 'dependency-failure' ? 'service -> raise RuntimeError' : '', requirement: '' });
                } });
            const row = readCaseTable(result.directory).rows[0];
            assert.equal(result.stage?.terminal, 'usable');
            assert.equal(row.status, 'test-passed');
            assert.equal(row.oracleStatus, 'needs-review');
            assert.equal(row.downgradeReason, kind);
            assert.equal(row.expected?.value, expected, 'the independent prediction remains available for confirmation');
            const code = fs.readFileSync(result.stage!.testFile!, 'utf8');
            if (kind === 'representation-only') {
                assert.equal(row.actual?.value, "'10'");
                assert.ok(code.includes("self.assertEqual(result, '10')"));
            } else {
                assert.equal(row.actual?.kind, 'raise');
                assert.match(code, /assertRaises\(RuntimeError\)/);
            }
            assert.ok(typeof result.stage?.mutation?.score === 'number');
            assert.match(fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8'), new RegExp(`downgrade: ${kind}`));
            const json = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
            assert.deepEqual(json.downgrades, { dependencyFailure: kind === 'dependency-failure' ? 1 : 0, representationOnly: kind === 'representation-only' ? 1 : 0 });
            const mismatch = JSON.parse(fs.readFileSync(path.join(result.directory, 'spec_mismatch.json'), 'utf8'));
            assert.equal(mismatch.specMismatch.length, 0);
            assert.equal(mismatch.needsReview[0].specExpected.value, expected);
            const queue = JSON.parse(fs.readFileSync(path.join(result.directory, 'confirmation_queue.json'), 'utf8'));
            assert.ok(queue.items.some((item: { rowId: string }) => item.rowId === 'C1'));
        });
    }
}

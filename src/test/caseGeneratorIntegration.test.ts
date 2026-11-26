import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable, validateCaseTable } from '../pipeline/caseTable/caseTableStore';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { buildRowTestMethod } from '../pipeline/caseTable/rowToTest';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const row: CaseRow = { id: 'C1', origin: 'analyst', scenario: 'generator', category: 'normal',
    call: { args: '(1, 3)', kwargs: '{}' }, mocks: [], status: 'captured', materialized: 'list' };
const context = { moduleName: 'sample', target: 'ranges', methodKind: 'module' as const, isAsync: false, dependencies: [] };

test('materialization drives list assertions and iteration exceptions; ordinary lists keep old assertions', () => {
    assert.match(buildRowTestMethod(row, context, { kind: 'return', value: '[1, 2]' }), /self\.assertEqual\(list\(result\), \[1, 2\]\)/);
    assert.match(buildRowTestMethod(row, context, { kind: 'raise', value: 'ValueError', exceptionReference: { kind: 'builtin', path: 'ValueError' } }),
        /with self\.assertRaises\(ValueError\):\n\s+list\(target_module\.ranges\(\*\(1, 3\), \*\*\{\}\)\)/);
    const ordinary = { ...row }; delete ordinary.materialized;
    assert.match(buildRowTestMethod(ordinary, context, { kind: 'return', value: '[1, 2]' }), /self\.assertEqual\(result, \[1, 2\]\)/);
    assert.throws(() => validateCaseTable({ version: 'case-table-v1', target: 'ranges', rows: [{ ...row, materialized: 'tuple' }] }), /materialized/);
});

test('real generator rows persist list materialization and deliver passing normal, empty and exception tests', async t => {
    const root = path.resolve(__dirname, '../..');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'case-generator-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'sample.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/generator_rows.py'), filePath);
    let requests = 0;
    const result = await runCaseTablePipeline({ filePath, projectRoot: directory, funcName: 'ranges', outputPath: path.join(directory, 'out'),
        sessionDate: 'generator', pythonExecutable: resolvePythonExecutable(undefined, root), specOracle: 'off', qualityAnalyst: 'off',
        caseTableReview: 'off', edgeVariants: 'off', bugPatterns: 'off', commentSpec: 'off', staticChecks: 'off', callChecks: 'off',
        specDrafts: 'off', confirmationQueue: 'off', log: () => undefined, mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
        requestModel: async () => {
            assert.equal(++requests, 1);
            return ['(1, 4)', '(3, 3)', '(4, 1)'].map((args, index) => JSON.stringify({
                scenario: `range ${index}`, category: 'normal', args, kwargs: '{}', mocks: '', requirement: ''
            })).join('\n');
        } });
    assert.deepEqual(result.rows.map(row => row.status), ['test-passed', 'test-passed', 'test-passed']);
    assert.deepEqual(result.rows.map(row => row.actual), [
        { kind: 'return', value: '[1, 2, 3]' }, { kind: 'return', value: '[]' }, { kind: 'raise', value: 'ValueError' }
    ]);
    assert.ok(readCaseTable(result.directory).rows.every(row => row.materialized === 'list'));
    const code = fs.readFileSync(result.stage!.testFile!, 'utf8');
    assert.match(code, /self\.assertEqual\(list\(result\), \[1, 2, 3\]\)/);
    assert.ok(code.includes('list(target_module.ranges(*(4, 1), **{}))'));
    assert.equal(result.stage?.passingMethods, 3);
});

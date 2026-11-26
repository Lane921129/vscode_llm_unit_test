import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);

test('PR #24 callChecks detects repeatCall, argumentMutation, in-place suppression, and mockCalls assertions', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr24-call-checks-'));
    try {
        const src = path.join(dir, 'toy_calls.py');
        fs.writeFileSync(src, [
            'COUNTER = 0',
            '',
            'def stateful_inc(x: int) -> int:',
            '    global COUNTER',
            '    COUNTER += 1',
            '    return x + COUNTER',
            '',
            'def sneaky_sort(xs: list) -> int:',
            '    """Return smallest element."""',
            '    xs.sort()',
            '    return xs[0]',
            '',
            'def documented_sort(xs: list) -> int:',
            '    """Sort xs in place and return smallest element."""',
            '    xs.sort()',
            '    return xs[0]',
            '',
            'def helper(v):',
            '    return v * 2',
            '',
            'def uses_helper(x: int) -> int:',
            '    return helper(x) + 1',
            ''
        ].join('\n'), 'utf8');

        // 1. repeatCall on stateful function -> needs-review (repeat-call), excluded from formal test
        const r1 = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: src, funcName: 'stateful_inc', projectRoot: dir, outputPath: path.join(dir, 'out1'),
            sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'off', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'auto',
            log: () => {},
            requestModel: async () => '{"scenario":"inc","category":"normal","args":"(1,)","kwargs":"{}","mocks":"","requirement":""}'
        });
        const t1 = readCaseTable(r1.directory);
        assert.equal(t1.rows[0].oracleStatus, 'needs-review');
        assert.equal(t1.rows[0].oracleSource, 'repeat-call');
        const cc1 = JSON.parse(fs.readFileSync(path.join(r1.directory, 'call_checks.json'), 'utf8'));
        assert.ok(cc1.rows[0].repeatCall);
        assert.notEqual(cc1.rows[0].repeatCall.first.value, cc1.rows[0].repeatCall.second.value);

        // 2. argumentMutation without in-place doc -> needs-review (argument-mutation)
        const r2 = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: src, funcName: 'sneaky_sort', projectRoot: dir, outputPath: path.join(dir, 'out2'),
            sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'off', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'auto',
            log: () => {},
            requestModel: async () => '{"scenario":"unsorted","category":"normal","args":"([3, 1, 2],)","kwargs":"{}","mocks":"","requirement":""}'
        });
        const t2 = readCaseTable(r2.directory);
        assert.equal(t2.rows[0].oracleStatus, 'needs-review');
        assert.equal(t2.rows[0].oracleSource, 'argument-mutation');

        // 3. argumentMutation WITH "in place" in docstring -> NOT marked needs-review
        const r3 = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: src, funcName: 'documented_sort', projectRoot: dir, outputPath: path.join(dir, 'out3'),
            sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'off', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'auto',
            log: () => {},
            requestModel: async () => '{"scenario":"unsorted","category":"normal","args":"([3, 1, 2],)","kwargs":"{}","mocks":"","requirement":""}'
        });
        const t3 = readCaseTable(r3.directory);
        assert.notEqual(t3.rows[0].oracleStatus, 'needs-review');
        assert.equal(t3.rows[0].status, 'test-passed');

        // 4. mockCalls records count and emits assert_called + call_count in formal test
        const r4 = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: src, funcName: 'uses_helper', projectRoot: dir, outputPath: path.join(dir, 'out4'),
            sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'off', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'auto',
            log: () => {},
            requestModel: async () => '{"scenario":"mocked helper","category":"normal","args":"(5,)","kwargs":"{}","mocks":"helper -> 10","requirement":""}'
        });
        const cc4 = JSON.parse(fs.readFileSync(path.join(r4.directory, 'call_checks.json'), 'utf8'));
        assert.equal(cc4.rows[0].mockCalls[0].dependency, 'helper');
        assert.equal(cc4.rows[0].mockCalls[0].count, 1);
        const testCode = fs.readFileSync(r4.stage!.testFile!, 'utf8');
        assert.ok(testCode.includes('.assert_called()'));
        assert.ok(testCode.includes('call_count, 1'));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('PR #24 staticChecks writes static_findings.json and appends hints to final_report.md and spec_mismatch.md', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr24-static-'));
    try {
        const src = path.join(dir, 'toy_static.py');
        fs.writeFileSync(src, [
            'def bad_fn(x, bucket=[]):',
            '    if x is 1000:',
            '        return 1',
            '    return len(bucket) + x',
            ''
        ].join('\n'), 'utf8');
        const res = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: src, funcName: 'bad_fn', projectRoot: dir, outputPath: path.join(dir, 'out'),
            sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'off', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'auto',
            log: () => {},
            requestModel: async () => '{"scenario":"simple","category":"normal","args":"(1,)","kwargs":"{}","mocks":"","requirement":""}'
        });
        const sf = JSON.parse(fs.readFileSync(path.join(res.directory, 'static_findings.json'), 'utf8'));
        const rules = new Set(sf.findings.map((f: { rule: string }) => f.rule));
        assert.ok(rules.has('mutable-default'));
        assert.ok(rules.has('is-literal'));
        const report = fs.readFileSync(path.join(res.directory, 'final_report.md'), 'utf8');
        const mismatch = fs.readFileSync(path.join(res.directory, 'spec_mismatch.md'), 'utf8');
        assert.ok(report.includes('## 靜態檢查提示'));
        assert.ok(mismatch.includes('## 靜態檢查提示'));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

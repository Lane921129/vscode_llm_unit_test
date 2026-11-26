import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { createSpecDecider } from '../pipeline/caseTable/oracleDecision';
import { writeSpecMismatchArtifacts } from '../pipeline/caseTable/specMismatchReport';
import { collectSpecSources } from '../pipeline/caseTable/specSources';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { CaseTableFacts } from '../pipeline/caseTable/caseTableFacts';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);

function tempDir(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'edge-oracle-'));
}

const baseFacts: CaseTableFacts = {
    version: 'case-table-facts-v1', target: 'check', className: null, methodKind: 'module', isAsync: false,
    signature: 'check(s: str) -> bool',
    parameters: [{ name: 's', kind: 'positional_or_keyword', annotation: 'str', default: null }],
    returns: 'bool',
    comments: [], commentsTruncated: false,
    docstring: 'Validate string s.\nReject trailing newlines.\nAccept lowercase letters.',
    branches: [], raises: [], dependencies: [],
    source: 'def check(s: str) -> bool:\n    return True\n'
};

test('docstring-example rows grade via oracle compare and write source column in spec_mismatch.md', async () => {
    const dir = tempDir();
    try {
        const spec = collectSpecSources(baseFacts, []);
        const decider = createSpecDecider({
            spec, functionName: 'check', python,
            ask: async () => { throw new Error('docstring-example must not call model'); }
        });
        const matchRow: CaseRow = {
            id: 'C1', origin: 'docstring-example', scenario: 'docstring example #1', category: 'normal',
            call: { args: "('abc',)", kwargs: '{}' }, mocks: [],
            docstringExpected: { kind: 'return', value: 'True' }, status: 'captured'
        };
        const mismatchRow: CaseRow = {
            id: 'C2', origin: 'docstring-example', scenario: 'docstring example #2', category: 'error',
            call: { args: "('bad',)", kwargs: '{}' }, mocks: [],
            docstringExpected: { kind: 'return', value: "ValidationError(func=check, args={'value': 'bad'})" }, status: 'captured'
        };
        const d1 = await decider(matchRow, { id: 'C1', status: 'captured', actual: { kind: 'return', value: 'True' } });
        assert.equal(d1.row.oracleStatus, 'spec-matched');
        assert.equal(d1.row.oracleSource, 'docstring-example');
        assert.ok(d1.expectation);

        const d2 = await decider(mismatchRow, { id: 'C2', status: 'captured', actual: { kind: 'return', value: 'True' } });
        assert.equal(d2.row.oracleStatus, 'spec-mismatch');
        assert.equal(d2.row.oracleSource, 'docstring-example');
        assert.equal(d2.expectation, null);

        writeSpecMismatchArtifacts(dir, 'check', [d1.row, d2.row], {
            moduleName: 'mod', target: 'check', methodKind: 'module', isAsync: false, dependencies: []
        }, new Map());
        const md = fs.readFileSync(path.join(dir, 'spec_mismatch.md'), 'utf8');
        assert.ok(md.includes('| Row | Scenario | Source | Input | Spec expects | Basis | Actual |'));
        assert.ok(md.includes('| C2 | docstring example #2 | docstring-example |'));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('relation comparison handles same-contradiction, different-contradiction, missing-basis, and unspecified', async () => {
    const spec = collectSpecSources(baseFacts, []);
    const parentRow: CaseRow = {
        id: 'C1', origin: 'analyst', scenario: 'valid string', category: 'normal',
        call: { args: "('abc',)", kwargs: '{}' }, mocks: [], status: 'captured'
    };
    const variantRow: CaseRow = {
        id: 'C2', origin: 'variant', parentRowId: 'C1', operator: 'str-trailing-newline',
        scenario: 'variant: trailing newline', category: 'edge-variant',
        call: { args: "('abc\\n',)", kwargs: '{}' }, mocks: [], status: 'captured'
    };
    const rowsById = new Map<string, CaseRow>([['C1', parentRow], ['C2', variantRow]]);

    // 1. same & actuals differ -> spec-mismatch (relation)
    const deciderSame = createSpecDecider({
        spec, functionName: 'check', python, rowsById,
        ask: async () => '{"relation":"same","basis":"Accept lowercase letters."}'
    });
    await deciderSame(parentRow, { id: 'C1', status: 'captured', actual: { kind: 'return', value: 'True' } });
    const resSame = await deciderSame(variantRow, { id: 'C2', status: 'captured', actual: { kind: 'return', value: 'False' } });
    assert.equal(resSame.row.oracleStatus, 'spec-mismatch');
    assert.equal(resSame.row.oracleSource, 'relation');
    assert.equal(resSame.expectation, null);

    // 2. different & actuals equal -> spec-mismatch (relation)
    const deciderDiff = createSpecDecider({
        spec, functionName: 'check', python, rowsById,
        ask: async () => '{"relation":"different","basis":"Reject trailing newlines."}'
    });
    await deciderDiff(parentRow, { id: 'C1', status: 'captured', actual: { kind: 'return', value: 'True' } });
    const resDiff = await deciderDiff(variantRow, { id: 'C2', status: 'captured', actual: { kind: 'return', value: 'True' } });
    assert.equal(resDiff.row.oracleStatus, 'spec-mismatch');
    assert.equal(resDiff.row.oracleSource, 'relation');
    assert.equal(resDiff.expectation, null);

    // 3. basis missing from spec -> needs-review (relation)
    const deciderNoBasis = createSpecDecider({
        spec, functionName: 'check', python, rowsById,
        ask: async () => '{"relation":"different","basis":"Some invented rule not in spec."}'
    });
    await deciderNoBasis(parentRow, { id: 'C1', status: 'captured', actual: { kind: 'return', value: 'True' } });
    const resNoBasis = await deciderNoBasis(variantRow, { id: 'C2', status: 'captured', actual: { kind: 'return', value: 'True' } });
    assert.equal(resNoBasis.row.oracleStatus, 'needs-review');
    assert.equal(resNoBasis.row.oracleSource, 'relation');
    assert.ok(resNoBasis.expectation);

    // 4. unspecified -> observed-unconfirmed
    const deciderUnspec = createSpecDecider({
        spec, functionName: 'check', python, rowsById,
        ask: async () => '{"relation":"unspecified","basis":""}'
    });
    await deciderUnspec(parentRow, { id: 'C1', status: 'captured', actual: { kind: 'return', value: 'True' } });
    const resUnspec = await deciderUnspec(variantRow, { id: 'C2', status: 'captured', actual: { kind: 'return', value: 'False' } });
    assert.equal(resUnspec.row.oracleStatus, 'observed-unconfirmed');
});

test('unexpected built-in exception on variant row marks needs-review unless mentioned in docstring', async () => {
    const noRaiseSpec = collectSpecSources({
        ...baseFacts, docstring: null, returns: 'bytes'
    }, []);
    const variantRow: CaseRow = {
        id: 'C2', origin: 'variant', parentRowId: 'C1', operator: 'arg-none',
        scenario: 'variant: arg None', category: 'edge-variant',
        call: { args: '(None,)', kwargs: '{}' }, mocks: [], status: 'captured'
    };
    const decider = createSpecDecider({
        spec: noRaiseSpec, functionName: 'check', python,
        ask: async () => { throw new Error('must not ask when no docstring/requirements'); }
    });
    const res = await decider(variantRow, {
        id: 'C2', status: 'captured',
        actual: { kind: 'raise', value: 'TypeError' },
        exception: { name: 'TypeError', mro: ['TypeError', 'Exception'], reference: { kind: 'builtin', path: 'TypeError' } }
    });
    assert.equal(res.row.oracleStatus, 'needs-review');
    assert.equal(res.row.oracleSource, 'unexpected-exception');

    const documentedSpec = collectSpecSources({
        ...baseFacts, docstring: 'Returns:\n    bool\nRaises:\n    TypeError: when s is None'
    }, []);
    const deciderDoc = createSpecDecider({
        spec: documentedSpec, functionName: 'check', python,
        ask: async () => '{"relation":"unspecified","basis":""}'
    });
    const resDoc = await deciderDoc(variantRow, {
        id: 'C2', status: 'captured',
        actual: { kind: 'raise', value: 'TypeError' }
    });
    assert.equal(resDoc.row.oracleStatus, 'observed-unconfirmed');
});

test('runCaseTablePipeline runs docstring-example end-to-end and catches mismatch in Python', async () => {
    const dir = tempDir();
    try {
        const src = path.join(dir, 'sample.py');
        const out = path.join(dir, 'out');
        fs.writeFileSync(src, [
            'def is_positive(x: int) -> bool:',
            '    """Return True if x > 0.',
            '',
            '    >>> is_positive(1)',
            '    True',
            '    >>> is_positive(0)',
            '    False',
            '    """',
            '    return x >= 0  # bug: 0 returns True!',
            ''
        ].join('\n'), 'utf8');
        const result = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: src, funcName: 'is_positive', projectRoot: dir, outputPath: out,
            sessionDate: '2026-11-24',
            pythonExecutable: python,
            specOracle: 'auto', bugPatterns: 'off', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {},
            requestModel: async (_sys, user) => {
                if (user.includes('Write at most 8 lines')) {
                    return '{"scenario":"positive","category":"normal","args":"(1,)","kwargs":"{}","mocks":"","requirement":""}';
                }
                if (user.includes('According to the specification')) {
                    return '{"relation":"unspecified","basis":""}';
                }
                return '{"expect":"return True","basis":"Return True if x > 0."}';
            }
        });
        assert.equal(result.specMismatch!.specMismatchCount >= 1, true);
        const md = fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8');
        assert.ok(md.includes('docstring-example'));
        const formalTest = fs.readFileSync(result.stage!.testFile!, 'utf8');
        assert.ok(!formalTest.includes('is_positive(0)'), 'spec-mismatch docstring example stays out of formal test');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const basis = 'Return True for values at or below ceiling, otherwise return False.';

test('source comparison is inactive without a real specification or when either setting is off', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'comparison-settings-'));
    try {
        const requirement = 'Return the supplied number increased by one.';
        for (const setting of [
            { name: 'annotations-only', doc: '', specOracle: 'auto' as const, bugPatterns: 'auto' as const, requests: 1 },
            { name: 'spec-off', doc: requirement, specOracle: 'off' as const, bugPatterns: 'auto' as const, requests: 1 },
            { name: 'patterns-off', doc: requirement, specOracle: 'auto' as const, bugPatterns: 'off' as const, requests: 4 }
        ]) {
            const project = path.join(directory, setting.name);
            fs.mkdirSync(project);
            const file = path.join(project, 'sequence.py');
            fs.writeFileSync(file, `def by_one(value: int) -> int:\n${setting.doc ? `    """${setting.doc}"""\n` : ''}    return value + 1\n`);
            const result = await runCaseTablePipeline({ oracleRouting: 'all-rows', filePath: file, funcName: 'by_one', projectRoot: project,
                outputPath: path.join(directory, 'out'), sessionDate: setting.name, pythonExecutable: python,
                specOracle: setting.specOracle, bugPatterns: setting.bugPatterns,
                edgeVariants: 'off', callChecks: 'off', staticChecks: 'off', caseTableReview: 'off', qualityAnalyst: 'off',
                mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 }, log: () => {},
                requestModel: async system => {
                    assert.ok(!system.startsWith('You judge which'));
                    return system.startsWith('You predict') ? JSON.stringify({ expect: 'return 3', basis: requirement })
                        : JSON.stringify({ scenario: 'ordinary value', category: 'normal', args: '(2,)', kwargs: '{}', mocks: '', requirement: '' });
                } });
            assert.equal(result.modelRequests, setting.requests);
            assert.equal(result.rows[0].status, 'test-passed');
            assert.equal(fs.existsSync(path.join(result.directory, 'pattern_findings.json')), false);
        }
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('source alternatives expose an inclusive endpoint error, retain normal tests and do not flag the clean counterpart', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'source-comparison-'));
    try {
        for (const inclusive of [false, true]) {
            const project = path.join(directory, inclusive ? 'inclusive' : 'exclusive');
            fs.mkdirSync(project);
            const file = path.join(project, 'intervals.py');
            const source = `def within(amount, ceiling):\n    """${basis}"""\n    return amount ${inclusive ? '<=' : '<'} ceiling\n`;
            fs.writeFileSync(file, source, 'utf8');
            const attempts = new Map<string, number>();
            const result = await runCaseTablePipeline({ oracleRouting: 'all-rows', filePath: file, funcName: 'within', projectRoot: project,
                outputPath: path.join(directory, 'out'), sessionDate: inclusive ? 'inclusive' : 'exclusive',
                pythonExecutable: python, specOracle: 'auto', bugPatterns: 'auto', edgeVariants: 'off', callChecks: 'off',
                staticChecks: 'off', caseTableReview: 'off', qualityAnalyst: 'off', log: () => {},
                mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
                requestModel: async (system, user) => {
                    if (system.startsWith('You predict')) {
                        const endpoint = user.includes('within(7, 7)');
                        const key = endpoint ? 'endpoint' : 'normal';
                        const index = attempts.get(key) ?? 0;
                        attempts.set(key, index + 1);
                        return JSON.stringify({ expect: endpoint && index === 1 ? 'return False' : 'return True', basis });
                    }
                    if (system.startsWith('You judge which')) {
                        assert.ok(!user.includes('return amount'));
                        const a = /Outcome A: (.*)/.exec(user)![1];
                        const b = /Outcome B: (.*)/.exec(user)![1];
                        const choice = a === 'return True' ? 'A' : b === 'return True' ? 'B' : 'unspecified';
                        return JSON.stringify({ choice, basis: choice === 'unspecified' ? '' : basis });
                    }
                    return [
                        { scenario: 'endpoint included', category: 'boundary', args: '(7, 7)' },
                        { scenario: 'value below endpoint', category: 'normal', args: '(3, 7)' }
                    ].map(row => JSON.stringify({ kwargs: '{}', mocks: '', requirement: '', ...row })).join('\n');
                } });
            const findings = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
            assert.ok(findings.candidateCount > 0);
            assert.ok(findings.usedGroups <= 12);
            assert.equal(fs.readFileSync(file, 'utf8'), source, 'suggestions never modify the application');
            assert.equal(typeof result.stage?.mutation?.score, 'number', 'accepted tests reach actual mutation measurement');
            const endpoint = result.rows.find(row => row.id === 'C1')!;
            if (!inclusive) {
                assert.equal(endpoint.oracleStatus, 'spec-mismatch');
                assert.equal(endpoint.oracleSource, 'pattern-fix');
                assert.equal(endpoint.expected?.value, 'True');
                assert.equal(endpoint.status, 'captured');
                assert.ok(fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8').includes('建議修正'));
                assert.ok(fs.existsSync(path.join(result.directory, 'test_spec_mismatch.py')));
                assert.ok(!fs.readFileSync(result.stage!.testFile!, 'utf8').includes('test_C1_'));
            } else {
                assert.notEqual(endpoint.oracleStatus, 'spec-mismatch');
                assert.equal(endpoint.status, 'test-passed');
                assert.equal(result.specMismatch?.specMismatchCount, 0);
            }
        }
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

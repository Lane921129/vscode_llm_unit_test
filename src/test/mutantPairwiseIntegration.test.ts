import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { readConfirmationQueue } from '../pipeline/caseTable/confirmationQueue';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const basis = 'Return one when value is positive, otherwise return zero.';
const line = (value: number) => JSON.stringify({ scenario: `value ${value}`, category: 'boundary', args: `(${value},)`, kwargs: '{}', mocks: '', requirement: '' });

for (const mode of ['mutant', 'original', 'no-spec', 'all-rows'] as const) {
    test(`survivor loop with real Python, coverage and mutation: ${mode}`, async () => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mutant-pairwise-'));
        try {
            const file = path.join(directory, 'choice.py');
            fs.writeFileSync(file, `def choose(value):\n${mode === 'no-spec' ? '' : `    """${basis}"""\n`}    if value > 0:\n        return 1\n    return 0\n`);
            let pairwise = 0;
            const result = await runCaseTablePipeline({ filePath: file, funcName: 'choose', projectRoot: directory,
                outputPath: path.join(directory, 'out'), batchDirectory: path.join(directory, 'batch'), sessionDate: 'survivor', pythonExecutable: python,
                specOracle: 'auto', oracleRouting: mode === 'all-rows' ? 'all-rows' : 'suspicious-first', bugPatterns: 'off', commentSpec: 'off',
                edgeVariants: 'off', extendedVariants: 'off', staticChecks: 'off', callChecks: 'off', caseTableReview: 'off',
                qualityAnalyst: 'auto', specDrafts: 'off', confirmationQueue: 'auto',
                mutation: { engine: 'builtin', workers: 1, stageSeconds: 90 }, log: () => {},
                requestModel: async (system, user) => {
                    if (system.startsWith('You are the Quality Analyst')) { return line(0); }
                    if (system.startsWith('You judge which')) {
                        pairwise++;
                        const wanted = mode === 'mutant' ? '1' : '0';
                        return JSON.stringify({ choice: user.includes(`Outcome A: return ${wanted}\n`) ? 'A' : 'B', basis });
                    }
                    if (system.startsWith('You predict')) { return JSON.stringify({ expect: user.includes('choose(1)') ? 'return 1' : 'return 0', basis }); }
                    return [line(1), line(-1)].join('\n');
                } });
            assert.equal(result.stage?.terminal, 'usable');
            assert.equal(result.stage?.coverage?.available, true);
            assert.equal(typeof result.stage?.mutation?.score, 'number');
            const extra = result.rows.find(row => row.origin === 'quality-analyst');
            assert.ok(extra, 'the surviving boundary mutant must produce a supplement');
            if (mode === 'mutant') {
                assert.equal(extra.oracleStatus, 'spec-mismatch');
                assert.equal(extra.oracleSource, 'mutant-pairwise');
                assert.equal(extra.expected?.value, '1');
                assert.equal(pairwise, 3);
                const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
                assert.equal(report.usedGroups, 0);
                assert.equal(report.mutantGroups, 1);
                assert.equal(report.findings[0].source, 'mutant-pairwise');
                const queue = readConfirmationQueue(path.join(directory, 'batch'));
                const item = queue.items.find(item => item.rowId === extra.id)!;
                assert.ok(item?.suggestedFix);
                assert.equal(item.suggestedFix!.before, report.findings[0].before);
                assert.equal(item.suggestedFix!.after, report.findings[0].after);
                assert.match(fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8'), /Suggested changes[\s\S]*Before:[\s\S]*After:/);
                assert.match(fs.readFileSync(path.join(result.directory, 'test_spec_mismatch.py'), 'utf8'), /self.assertEqual\(result, 1\)/);
                assert.ok(!fs.readFileSync(result.stage!.testFile!, 'utf8').includes(`def test_${extra.id.toLowerCase()}(`));
            } else {
                assert.notEqual(extra.oracleStatus, 'spec-mismatch');
                assert.equal(extra.expected?.value, '0');
                assert.equal(extra.status, 'test-passed');
                assert.equal(pairwise, mode === 'original' ? 1 : 0);
                assert.ok(result.stage!.mutation!.score! > 90, 'original-result supplements still improve the measured mutation score');
            }
            assert.equal(result.modelRequestsByStep.pairwise, pairwise);
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    });
}

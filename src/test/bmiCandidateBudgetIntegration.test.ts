import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { PatternCandidate, PatternFindingsReport } from '../pipeline/caseTable/bugPatterns';
import { readConfirmationQueue } from '../pipeline/caseTable/confirmationQueue';
import { runSpawn } from '../utils/processRunner';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

test('BMI boundary bug reaches a C3 mismatch and offers the exact comparison repair without changing representative rank', async t => {
    const root = path.resolve(__dirname, '../..');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pr25c-bmi-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    const before = '    elif 18.5 <= bmi <= 24:', after = '    elif 18.5 <= bmi < 24:';
    const original = fs.readFileSync(path.join(root, 'test/test_mut/bmi.py'), 'utf8');
    assert.ok(original.includes(after));
    const source = original.replace(after, before);
    fs.writeFileSync(path.join(project, 'bmi.py'), source);
    const basis = 'BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重';
    const requirements = path.join(project, 'requirements.md');
    fs.writeFileSync(requirements, `R1: ${basis}\n`);
    const python = resolvePythonExecutable(undefined, root);
    let candidates: PatternCandidate[] = [];
    const result = await runCaseTablePipeline({ filePath: path.join(project, 'bmi.py'), funcName: 'calculate_bmi', projectRoot: project,
        outputPath: path.join(directory, 'out'), batchDirectory: path.join(directory, 'batch'), requirementsFile: requirements,
        sessionDate: 'demo', pythonExecutable: python, oracleRouting: 'suspicious-first', specOracle: 'auto', bugPatterns: 'auto',
        commentSpec: 'off', edgeVariants: 'off', extendedVariants: 'off', staticChecks: 'off', callChecks: 'off',
        caseTableReview: 'off', qualityAnalyst: 'off', specDrafts: 'off', confirmationQueue: 'auto',
        mutation: { engine: 'builtin', workers: 1, stageSeconds: 180 }, log: () => undefined,
        runPythonTool: async (script, args, input) => {
            const run = await runSpawn(python, [script, ...args], { input, timeout: 120000,
                env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
            if (script.endsWith('sstub_candidates.py')) { candidates = JSON.parse(run.stdout).candidates; }
            return run;
        },
        requestModel: async (system, user) => {
            if (system.startsWith('You judge which')) {
                // The fake oracle consults R1 categories, not candidate code or candidate IDs.
                const wanted = user.includes('calculate_bmi(69.36, 170)') ? '體重過重'
                    : user.includes('calculate_bmi(60, 0)') ? null : '健康體位';
                const category = (text: string) => /['"](體重過輕|健康體位|體重過重|肥胖)['"]/.exec(text)?.[1];
                const a = /Outcome A: (.*)/.exec(user)?.[1] ?? '', b = /Outcome B: (.*)/.exec(user)?.[1] ?? '';
                const goodA = wanted && category(a) === wanted, goodB = wanted && category(b) === wanted;
                const choice = goodA && !goodB ? 'A' : goodB && !goodA ? 'B' : goodA && goodB ? 'either' : 'unspecified';
                return JSON.stringify({ choice, basis: choice === 'A' || choice === 'B' ? basis : '' });
            }
            return ['(65, 170)', '(53.465, 170)', '(69.36, 170)', '(60, 0)'].map((args, index) => JSON.stringify({
                scenario: `R1 example ${index + 1}`, category: 'boundary', args, kwargs: '{}', mocks: '', requirement: 'R1'
            })).join('\n');
        }
    });
    const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8')) as PatternFindingsReport;
    const repair = candidates.find(candidate => candidate.before === before && candidate.after === after);
    assert.ok(repair, 'round-robin candidates include the exact chained-comparison repair');
    const finding = report.findings.find(entry => entry.rowId === 'C3' && entry.decision === 'alternative-supported');
    assert.ok(finding);
    assert.equal(finding.differingRows, 1);
    assert.ok(finding.candidateId === repair.id || finding.equivalentCandidates?.some(candidate => candidate.id === repair.id));
    assert.equal(result.rows.find(row => row.id === 'C3')?.oracleStatus, 'spec-mismatch');
    const mismatch = readConfirmationQueue(path.join(directory, 'batch')).items.find(item => item.rowId === 'C3' && item.type === 'mismatch');
    assert.ok(mismatch);
    assert.ok(mismatch.suggestedFix?.after === after || mismatch.equivalentCandidates?.some(candidate => candidate.after === after));
    assert.match(fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8'), /其他等效修正（在已測輸入上結果相同）/);
    assert.equal(report.budget, 32);
    assert.ok(report.usedGroups <= report.budget);
    assert.equal(result.stage?.terminal, 'usable');
    assert.equal(typeof result.stage.mutation?.score, 'number');
    assert.equal(fs.readFileSync(path.join(project, 'bmi.py'), 'utf8'), source, 'suggestions never rewrite the target');
    const exportDirectory = process.env.PR25C_BMI_DEMO_OUTPUT;
    if (exportDirectory) {
        fs.mkdirSync(exportDirectory, { recursive: true });
        for (const file of ['pattern_findings.json', 'spec_mismatch.md', 'case_table.json', 'final_report.md']) {
            fs.copyFileSync(path.join(result.directory, file), path.join(exportDirectory, file));
        }
        fs.copyFileSync(path.join(directory, 'batch/confirmation_queue.json'), path.join(exportDirectory, 'confirmation_queue.json'));
        fs.writeFileSync(path.join(exportDirectory, 'summary.json'), JSON.stringify({ candidateCount: candidates.length,
            repairId: repair.id, differingRows: finding.differingRows, representativeId: finding.candidateId,
            findingIndex: report.findings.indexOf(finding), modelRequests: result.modelRequests, mutation: result.stage.mutation?.score,
            mismatch: { ...mismatch, targetDirectory: '<demo>/bmi/calculate_bmi' } }, null, 2) + '\n');
    }
});

import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { appendConfirmedRequirement, loadRequirementsFiles } from '../pipeline/caseTable/requirements';
import { getSpecDraftPrompt, hasPythonComments, parseSpecDraftResponse, shouldDraftSpec, SPEC_DRAFT_FILE } from '../roles/specDrafter';
import {
    answerConfirmationItem, buildTargetConfirmationItems, CONFIRMATION_QUEUE_FILE,
    readConfirmationQueue, stableConfirmationId, upsertConfirmationQueue
} from '../pipeline/caseTable/confirmationQueue';
import { canonicalCallKey, DECISIONS_DIR, DECISIONS_FILE, normalizeTargetFileKey, readUserDecisions, recordUserDecision } from '../pipeline/caseTable/userDecisions';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);

function tempDir(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('PR #26 multi-file requirements: merges legacy + array, tracks sourceFile, rejects cross-file duplicates', () => {
    const dir = tempDir('pr26-reqs-');
    try {
        const f1 = path.join(dir, 'req_a.md');
        const f2 = path.join(dir, 'req_b.md');
        const fDup = path.join(dir, 'req_dup.md');
        fs.writeFileSync(f1, 'R1: First rule\nR2: Second rule\n', 'utf8');
        fs.writeFileSync(f2, 'R3: Third rule\n', 'utf8');
        fs.writeFileSync(fDup, 'R2: Conflicting rule\n', 'utf8');

        const merged = loadRequirementsFiles(f1, [f2, f1], dir);
        assert.equal(merged.resolvedFiles.length, 2);
        assert.deepEqual(merged.entries.map(e => [e.id, e.sourceFile]), [
            ['R1', 'req_a.md'],
            ['R2', 'req_a.md'],
            ['R3', 'req_b.md']
        ]);

        assert.throws(
            () => loadRequirementsFiles(f1, [fDup], dir),
            /requirements-duplicate-id: R2.*req_dup\.md.*req_a\.md/
        );
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('PR #26 spec-drafter: runs only when no docstring, requirements, or comments; parses up to 6 D lines', () => {
    assert.equal(hasPythonComments('def f(x):\n    return x\n'), false);
    assert.equal(hasPythonComments('def f(x):\n    return "# not a comment"\n'), false);
    assert.equal(hasPythonComments('def f(x):\n    # real comment\n    return x\n'), true);

    assert.equal(shouldDraftSpec({ docstring: null, requirementsCount: 0, targetSource: 'def f(x):\n    return x\n' }), true);
    assert.equal(shouldDraftSpec({ docstring: 'Has doc', requirementsCount: 0, targetSource: 'def f(x):\n    return x\n' }), false);
    assert.equal(shouldDraftSpec({ docstring: null, requirementsCount: 1, targetSource: 'def f(x):\n    return x\n' }), false);
    assert.equal(shouldDraftSpec({ docstring: null, requirementsCount: 0, targetSource: 'def f(x):\n    # note\n    return x\n' }), false);

    const prompt = getSpecDraftPrompt('def f(x):\n    return x + 1\n');
    assert.ok(prompt.system.includes('(from code)'));
    assert.ok(prompt.user.includes('D1: <statement>'));

    const parsed = parseSpecDraftResponse([
        'D1: 輸入整數 x 回傳 x+1 (from code)',
        'D2: 輸入負數時照常加一 (from code)',
        'D3: 三', 'D4: 四', 'D5: 五', 'D6: 六', 'D7: 七（應截斷）'
    ].join('\n'));
    assert.equal(parsed.length, 6);
    assert.equal(parsed[0].id, 'D1');
});

test('PR #26 confirmation queue, write-back, auto-created requirements.md, and decision storage', () => {
    const dir = tempDir('pr26-queue-');
    try {
        const targetDir = path.join(dir, 'batch', 't1');
        const batchDir = path.join(dir, 'batch');
        fs.mkdirSync(targetDir, { recursive: true });

        const items = buildTargetConfirmationItems({
            filePath: path.join(dir, 'mod.py'),
            projectRoot: dir,
            funcName: 'calc',
            targetDirectory: targetDir,
            rows: [
                {
                    id: 'C1', origin: 'analyst', scenario: 'm1', category: 'normal',
                    call: { args: '(1,)', kwargs: '{}' }, mocks: [], status: 'captured',
                    actual: { kind: 'return', value: '2' },
                    expected: { kind: 'return', value: '3', source: 'spec', confirmedBySpec: true },
                    oracleStatus: 'spec-mismatch', oracleSource: 'spec-oracle'
                },
                {
                    id: 'C2', origin: 'analyst', scenario: 'r1', category: 'normal',
                    call: { args: '(2,)', kwargs: '{}' }, mocks: [], status: 'captured',
                    actual: { kind: 'return', value: '4' },
                    oracleStatus: 'needs-review', oracleSource: 'repeat-call'
                }
            ],
            drafts: [{ id: 'D1', text: '輸入正整數回傳加一 (from code)' }]
        });
        assert.equal(items.length, 3);
        assert.deepEqual(items.map(i => i.type), ['mismatch', 'needs-review', 'draft']);
        // Stable hash IDs
        const idAgain = stableConfirmationId('mod.py::calc', 'draft', 'D1');
        assert.equal(items[2].id, idAgain);

        upsertConfirmationQueue(batchDir, items);
        assert.ok(fs.existsSync(path.join(batchDir, CONFIRMATION_QUEUE_FILE)));

        // Answer draft -> auto-creates requirements.md with R1 and HTML comment
        const draftRes = answerConfirmationItem({
            queueDirectory: batchDir,
            projectRoot: dir,
            itemId: items[2].id,
            action: 'confirm-draft',
            date: '2026-11-25'
        });
        assert.equal(draftRes.appendedRequirement?.id, 'R1');
        assert.equal(draftRes.appendedRequirement?.createdNewFile, true);
        const reqPath = path.join(dir, 'requirements.md');
        assert.ok(fs.existsSync(reqPath));
        const reqText1 = fs.readFileSync(reqPath, 'utf8');
        assert.ok(reqText1.includes('<!-- confirmed 2026-11-25 from mod.py::calc -->'));
        assert.ok(reqText1.includes('R1: 輸入正整數回傳加一 (from code)'));

        // Answer mismatch as program-right with spec sentence -> R2 + decision saved
        const misRes = answerConfirmationItem({
            queueDirectory: batchDir,
            projectRoot: dir,
            itemId: items[0].id,
            action: 'program-right',
            specText: '輸入 1 回傳 2',
            requirementsFiles: [reqPath],
            date: '2026-11-25'
        });
        assert.equal(misRes.appendedRequirement?.id, 'R2');
        const decisions = readUserDecisions(dir);
        assert.equal(decisions.decisions.length, 1);
        assert.equal(decisions.decisions[0].verdict, 'program-right');
        assert.ok(fs.existsSync(path.join(dir, DECISIONS_DIR, DECISIONS_FILE)));

        // Skip needs-review
        answerConfirmationItem({ queueDirectory: batchDir, projectRoot: dir, itemId: items[1].id, action: 'skip' });
        const finalQueue = readConfirmationQueue(batchDir);
        assert.equal(finalQueue.items.find(i => i.id === items[0].id)?.status, 'answered');
        assert.equal(finalQueue.items.find(i => i.id === items[1].id)?.status, 'skipped');
        assert.equal(finalQueue.items.find(i => i.id === items[2].id)?.status, 'answered');

        // Confirm appendConfirmedRequirement increments again -> R3
        const r3 = appendConfirmedRequirement({
            projectRoot: dir, files: [reqPath], content: '第三條', targetFile: path.join(dir, 'mod.py'), funcName: 'calc', date: '2026-11-25'
        });
        assert.equal(r3.id, 'R3');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('PR #26 end-to-end: bmi without docs drafts -> confirm 2 items -> rerun uses new spec & user decisions', async () => {
    const dir = tempDir('pr26-e2e-bmi-');
    try {
        // Stripped bmi.py (no docstring, no comments)
        const bmiNoDoc = path.join(dir, 'bmi_nodoc.py');
        fs.writeFileSync(bmiNoDoc, [
            'def calculate_bmi(weight, height):',
            '    if weight <= 0 or height <= 0:',
            '        raise ValueError("weight and height must be positive")',
            '    h_m = height / 100.0',
            '    bmi = round(weight / (h_m ** 2), 2)',
            '    if bmi < 18.5:',
            '        return (bmi, "過輕")',
            '    elif bmi < 24:',
            '        return (bmi, "健康體位")',
            '    elif bmi < 27:',
            '        return (bmi, "過重")',
            '    return (bmi, "肥胖")',
            ''
        ].join('\n'), 'utf8');

        // Run 1: no requirements, no docstring, no comments -> spec-drafter runs and populates confirmation_queue.json
        const batch1 = path.join(dir, 'batch1');
        const run1 = await runCaseTablePipeline({
            filePath: bmiNoDoc, funcName: 'calculate_bmi', projectRoot: dir, outputPath: batch1, batchDirectory: batch1,
            sessionDate: '2026-11-25', pythonExecutable: python,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'off', staticChecks: 'off', bugPatterns: 'off',
            specDrafts: 'auto', confirmationQueue: 'auto',
            log: () => {},
            requestModel: async (sys) => {
                if (sys.startsWith('You draft a specification')) {
                    return 'D1: 體重或身高小於等於 0 時拋出 ValueError (from code)\nD2: BMI 介於 18.5 到 24 之間回傳健康體位 (from code)';
                }
                return [
                    '{"scenario":"normal","category":"normal","args":"(65, 170)","kwargs":"{}","mocks":"","requirement":""}',
                    '{"scenario":"zero height","category":"error","args":"(65, 0)","kwargs":"{}","mocks":"","requirement":""}'
                ].join('\n');
            }
        });
        assert.equal(run1.specOracleUsed, false);
        assert.ok(fs.existsSync(path.join(run1.directory, SPEC_DRAFT_FILE)));
        const q1 = readConfirmationQueue(batch1);
        const draftItems = q1.items.filter(i => i.type === 'draft');
        assert.equal(draftItems.length, 2);

        // User confirms both draft items -> written into requirements.md
        const c1 = answerConfirmationItem({ queueDirectory: batch1, projectRoot: dir, itemId: draftItems[0].id, action: 'confirm-draft', date: '2026-11-25' });
        const c2 = answerConfirmationItem({ queueDirectory: batch1, projectRoot: dir, itemId: draftItems[1].id, action: 'confirm-draft', requirementsFiles: [c1.appendedRequirement!.filePath], date: '2026-11-25' });
        const reqFile = c2.appendedRequirement!.filePath;
        assert.equal(c1.appendedRequirement!.id, 'R1');
        assert.equal(c2.appendedRequirement!.id, 'R2');

        // Run 2: rerun with requirementsFiles: [reqFile] -> specOracleUsed = true, no new draft generated
        const batch2 = path.join(dir, 'batch2');
        let oracleCalls = 0;
        const run2 = await runCaseTablePipeline({
            filePath: bmiNoDoc, funcName: 'calculate_bmi', projectRoot: dir, outputPath: batch2, batchDirectory: batch2,
            sessionDate: '2026-11-25', pythonExecutable: python,
            requirementsFiles: [reqFile],
            // This demonstration asserts value judging for every confirmed spec;
            // suspicious-first intentionally skips ordinary non-suspicious rows.
            oracleRouting: 'all-rows',
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'off', staticChecks: 'off', bugPatterns: 'off',
            specDrafts: 'auto', confirmationQueue: 'auto',
            log: () => {},
            requestModel: async (sys, user) => {
                if (sys.startsWith('You draft a specification')) {
                    throw new Error('spec-drafter must not run when requirements exist');
                }
                if (sys.startsWith('You predict')) {
                    oracleCalls += 1;
                    if (user.includes('(65, 0)')) {
                        return '{"expect":"raise ValueError","basis":"體重或身高小於等於 0 時拋出 ValueError"}';
                    }
                    return '{"expect":"return (22.49, \'健康體位\')","basis":"BMI 介於 18.5 到 24 之間回傳健康體位"}';
                }
                return [
                    '{"scenario":"normal","category":"normal","args":"(65, 170)","kwargs":"{}","mocks":"","requirement":"R2"}',
                    '{"scenario":"zero height","category":"error","args":"(65, 0)","kwargs":"{}","mocks":"","requirement":"R1"}'
                ].join('\n');
            }
        });
        assert.equal(run2.specOracleUsed, true);
        assert.ok(oracleCalls > 0, 'spec oracle used the confirmed requirements');
        assert.equal(fs.existsSync(path.join(run2.directory, SPEC_DRAFT_FILE)), false);

        // User decision reuse: save program-right for (65, 170) and program-wrong for (65, 0)
        const tf = normalizeTargetFileKey(bmiNoDoc, dir);
        recordUserDecision(dir, { targetFile: tf, funcName: 'calculate_bmi', callKey: canonicalCallKey({ args: '(65, 170)', kwargs: '{}' }), verdict: 'program-right' });
        recordUserDecision(dir, { targetFile: tf, funcName: 'calculate_bmi', callKey: canonicalCallKey({ args: '(65, 0)', kwargs: '{}' }), verdict: 'program-wrong' });

        let oracleCallsRun3 = 0;
        const run3 = await runCaseTablePipeline({
            filePath: bmiNoDoc, funcName: 'calculate_bmi', projectRoot: dir, outputPath: path.join(dir, 'batch3'),
            sessionDate: '2026-11-25', pythonExecutable: python,
            requirementsFiles: [reqFile],
            // Keep the same judge route so zero calls prove user-decision reuse.
            oracleRouting: 'all-rows',
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off',
            edgeVariants: 'off', extendedVariants: 'off', callChecks: 'off', staticChecks: 'off', bugPatterns: 'off',
            specDrafts: 'off', confirmationQueue: 'off',
            log: () => {},
            requestModel: async (sys) => {
                if (sys.startsWith('You predict')) { oracleCallsRun3 += 1; }
                return [
                    '{"scenario":"normal","category":"normal","args":"(65, 170)","kwargs":"{}","mocks":"","requirement":"R2"}',
                    '{"scenario":"zero height","category":"error","args":"(65, 0)","kwargs":"{}","mocks":"","requirement":"R1"}'
                ].join('\n');
            }
        });
        assert.equal(oracleCallsRun3, 0, 'both rows reused user decisions without calling oracle');
        const t3 = readCaseTable(run3.directory);
        const rRight = t3.rows.find(r => r.id === 'C1')!;
        const rWrong = t3.rows.find(r => r.id === 'C2')!;
        assert.equal(rRight.oracleSource, 'user');
        assert.equal(rRight.status, 'test-passed');
        assert.equal(rWrong.oracleSource, 'user');
        assert.equal(rWrong.oracleStatus, 'spec-mismatch');
        assert.ok(fs.existsSync(path.join(run3.directory, 'test_spec_mismatch.py')));

        // Confirm eval_seeded_bugs.py does not read decisions.json
        const evalPy = fs.readFileSync(path.join(root, 'python_scripts', 'eval_seeded_bugs.py'), 'utf8');
        assert.ok(!evalPy.includes('decisions.json'), 'eval_seeded_bugs.py must never read decisions.json');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

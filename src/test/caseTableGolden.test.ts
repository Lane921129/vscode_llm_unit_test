/**
 * v2 case-table golden (test/fixtures/golden/v2). Independent of the v1 golden:
 * `npm run test:golden -- --update` never rewrites these files. Record only with
 * UPDATE_CASE_TABLE_GOLDEN=1, and only for an intentional v2 behaviour change.
 * Fixed role replies; capture, isolated test runs and builtin mutation are real.
 */
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { TestFocus } from '../pipeline/testFocus';

const root = path.resolve(__dirname, '../..');
const goldenDirectory = path.join(root, 'test', 'fixtures', 'golden', 'v2');
const update = process.env.UPDATE_CASE_TABLE_GOLDEN === '1';
const python = resolvePythonExecutable(undefined, root);
/** Coverage values differ by environment and stay out of the snapshot; the success path is asserted when coverage is installed. */
const coverageInstalled = spawnSync(python, ['-c', 'import coverage'], { stdio: 'ignore' }).status === 0;
const COVERAGE_MISSING_NOTICE = '[v2 golden] coverage 套件不存在，覆蓋率成功路徑未驗證 (coverage package missing; coverage success path NOT verified)';
const line = (fields: Record<string, string>) => JSON.stringify({ kwargs: '{}', mocks: '', requirement: '', ...fields });

/** PR28 recording is bound to the independently collected pre/post vote
 * evidence. A request delta alone cannot authorize a new snapshot.
 */
function assertApprovedGoldenChange(name: string, current: unknown, previous: unknown): void {
    const evidence = JSON.parse(fs.readFileSync(path.join(root, 'docs/validation/PR28_golden_evidence_2026_11_27.json'), 'utf8'));
    const item = evidence.snapshots.find((entry: { name: string }) => entry.name === name);
    assert.ok(item, 'missing authorized vote evidence');
    const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
    assert.equal(digest(previous), item.beforeSnapshotSha256, 'the baseline must match the audited snapshot');
    assert.equal(digest(current), item.afterSnapshotSha256, 'unapproved golden difference; recording stopped');
    for (const group of item.savedGroups) {
        assert.equal(group.beforeVotes.length, 3);
        assert.equal(group.afterVotes.length, 2);
        assert.deepEqual(group.beforeVotes.slice(0, 2), group.afterVotes);
        assert.ok(group.afterVotes.every((vote: { choice: string }) => vote.choice === 'unspecified'));
        assert.ok(group.oldDecision === group.newDecision || (group.oldDecision === 'observed-preferred' && group.newDecision === 'inconclusive'));
    }
    assert.equal(item.beforeTotal - item.afterTotal, item.savedGroups.length, 'old total - new total must equal skipped third votes');
    assert.equal(item.oldPairwise - item.newPairwise, item.savedGroups.length);
    assert.ok(Object.values(item.otherStepDeltas).every(value => value === 0));
}

const scenarios: Array<{
    name: string;
    source: string;
    target: string;
    qualityAnalyst?: 'auto' | 'off';
    testFocus?: TestFocus;
    caseTableReview?: 'auto' | 'off';
    edgeVariants?: 'auto' | 'off';
    extendedVariants?: 'auto' | 'off';
    callChecks?: 'auto' | 'off';
    staticChecks?: 'auto' | 'off';
    specOracle?: 'auto' | 'off';
    bugPatterns?: 'auto' | 'off';
    oracleRouting?: 'suspicious-first' | 'all-rows';
    commentSpec?: 'auto' | 'off';
    replies: string[];
}> = [
    {
        name: 'bmi', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        replies: [[
            line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '健康下界', category: 'boundary', args: '(53.465, 170)' }),
            line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
            line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })
        ].join('\n')]
    },
    {
        name: 'bmi-boundary-first', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        testFocus: 'boundary',
        replies: [[
            line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '健康下界', category: 'boundary', args: '(53.465, 170)' }),
            line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
            line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })
        ].join('\n')]
    },
    {
        name: 'bmi-quality-analyst', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        qualityAnalyst: 'auto',
        replies: [
            [
                line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
                line({ scenario: '健康下界', category: 'boundary', args: '(53.465, 170)' }),
                line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
                line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' }),
                line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })
            ].join('\n'),
            line({ scenario: '嘗試區分平方等價突變（無法區分）', category: 'normal', args: '(60, 160)' }),
            line({ scenario: '體重過輕區分存活突變', category: 'boundary', args: '(45, 170)' }),
            line({ scenario: '體重過重區分存活突變', category: 'boundary', args: '(75, 170)' })
        ]
    },
    {
        name: 'bmi-case-table-review', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        caseTableReview: 'auto',
        replies: [[
            line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
            line({ scenario: '故意壞列', category: 'error', args: '(1, 2, 3)' })
        ].join('\n'), [
            JSON.stringify({ action: 'add', scenario: '體重過輕', category: 'boundary', args: '(45, 170)', kwargs: '{}', mocks: '', requirement: '' }),
            JSON.stringify({ action: 'flag', id: 'C1', reason: 'Confirm that the normal-weight example represents the intended input range.' })
        ].join('\n')]
    },
    {
        name: 'database', source: path.join(root, 'eval', 'eval_screening', 'vehicle_db.py'), target: 'authenticate_user',
        replies: [[
            line({ scenario: '帳密正確', category: 'normal', args: '("amy", "pw")', mocks: 'cur.fetchone -> ("amy", "Amy", "admin")' }),
            line({ scenario: '查無使用者', category: 'dependency-failure', args: '("amy", "bad")', mocks: 'cur.fetchone -> None' }),
            line({ scenario: '資料庫錯誤', category: 'dependency-failure', args: '("amy", "pw")', mocks: '_connect -> raise sqlite3.OperationalError' }),
            line({ scenario: '未模擬資料庫（隔離擋下）', category: 'normal', args: '("amy", "pw")' })
        ].join('\n')]
    },
    {
        name: 'bmi-edge-variants', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        edgeVariants: 'auto',
        replies: [[
            line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '健康下界', category: 'boundary', args: '(53.465, 170)' }),
            line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })
        ].join('\n')]
    },
    {
        name: 'bmi-extended-checks', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        edgeVariants: 'auto',
        extendedVariants: 'auto',
        callChecks: 'auto',
        staticChecks: 'auto',
        replies: [[
            line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '健康下界', category: 'boundary', args: '(53.465, 170)' }),
            line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })
        ].join('\n')]
    }
    ,{
        name: 'bmi-bug-patterns', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        specOracle: 'auto', bugPatterns: 'auto', oracleRouting: 'all-rows',
        replies: [[line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })].join('\n')]
    }
    ,{
        name: 'bmi-suspicious-first', source: path.join(root, 'test', 'test_mut', 'bmi.py'), target: 'calculate_bmi',
        specOracle: 'auto', bugPatterns: 'auto', extendedVariants: 'auto', edgeVariants: 'auto', callChecks: 'auto',
        oracleRouting: 'suspicious-first', qualityAnalyst: 'auto',
        replies: [[line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2, 3)' })].join('\n'),
            line({ scenario: '補查平方等價突變', category: 'normal', args: '(60, 160)' }),
            line({ scenario: '補查低體重存活突變', category: 'boundary', args: '(45, 170)' }),
            line({ scenario: '補查高體重存活突變', category: 'boundary', args: '(75, 170)' })]
    }
    ,{
        name: 'bmi-comment-spec', source: path.join(root, 'test', 'fixtures', 'python', 'comment_spec_bmi.py'), target: 'calculate_bmi',
        specOracle: 'auto', bugPatterns: 'auto', oracleRouting: 'suspicious-first', commentSpec: 'auto',
        replies: [[line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
            line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' }),
            line({ scenario: '故意壞列', category: 'error', args: '(1, 2, 3)' })].join('\n')]
    }
    ,{
        name: 'condef-multiline', source: path.join(root, 'test', 'fixtures', 'python', 'condef_multiline.py'), target: 'solve',
        replies: ['```json\n[\n' + [
            line({ scenario: '反轉兩行並保留開頭空白', category: 'normal', args: '("""2\nalpha\n beta""",)' }),
            line({ scenario: '保留中間空白行', category: 'normal', args: '("""3\nalpha\n\nbeta""",)' }),
            line({ scenario: '零行', category: 'boundary', args: '("""0\n""",)' }),
            line({ scenario: '空輸入', category: 'boundary', args: "('',)" }),
            line({ scenario: '指定行數不符', category: 'error', args: '("""2\none""",)' }),
            line({ scenario: '行數不是整數', category: 'error', args: '("""one\nalpha""",)' }),
            line({ scenario: '參數過多（故意壞列）', category: 'error', args: '(1, 2)' })
        ].join(',\n').replace(/\\n/g, '\n') + '\n]\n```']
    }
];

for (const scenario of scenarios) {
    test(`v2 golden: ${scenario.name} reaches usable with a measured mutation score`, async (context) => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), `v2-golden-${scenario.name}-`));
        try {
            const project = path.join(directory, 'project');
            fs.mkdirSync(project);
            const file = path.join(project, path.basename(scenario.source));
            fs.copyFileSync(scenario.source, file);
            const replies = [...scenario.replies];
            const result = await runCaseTablePipeline({ oracleRouting: scenario.oracleRouting ?? 'all-rows', caseTableReview: scenario.caseTableReview ?? 'off',
                edgeVariants: scenario.edgeVariants ?? 'off',
                extendedVariants: scenario.extendedVariants ?? 'off',
                callChecks: scenario.callChecks ?? 'off',
                staticChecks: scenario.staticChecks ?? 'off',
                commentSpec: scenario.commentSpec ?? 'off',
                bugPatterns: scenario.bugPatterns ?? 'off',
                specDrafts: 'off',
                confirmationQueue: 'off',
                filePath: file, funcName: scenario.target, projectRoot: project, outputPath: path.join(directory, 'out'),
                sessionDate: 'golden', pythonExecutable: python, specOracle: scenario.specOracle ?? 'off', qualityAnalyst: scenario.qualityAnalyst ?? 'off',
                testFocus: scenario.testFocus,
                requestModel: async (system, user) => {
                    if (scenario.name === 'bmi-comment-spec' && system.startsWith('You judge which')) {
                        return JSON.stringify({ choice: 'A', basis: 'Return the rounded BMI and the corresponding category together.' });
                    }
                    if (scenario.bugPatterns === 'auto' && system.startsWith('You judge which')) { return '{"choice":"unspecified","basis":""}'; }
                    if (scenario.oracleRouting === 'suspicious-first' && system.startsWith('You compare two calls')) { return '{"relation":"unspecified","basis":""}'; }
                    if (scenario.oracleRouting === 'suspicious-first' && system.startsWith('You predict')) { return '{"expect":"unspecified","basis":""}'; }
                    if (scenario.name === 'bmi-bug-patterns' && system.startsWith('You predict')) {
                        return JSON.stringify({ expect: user.includes('(65, 170)') ? "return (22.49, '健康體位')" : "return (31.14, '肥胖')", basis: '計算並回傳 BMI 指數與對應的體重狀態' });
                    }
                    const reply = replies.shift(); if (reply === undefined) { throw new Error('unexpected request'); } return reply;
                },
                log: () => undefined, mutation: { engine: 'builtin', workers: 1, stageSeconds: 120 }
            });
            const stage = result.stage!;
            assert.equal(stage.terminal, 'usable');
            if (scenario.caseTableReview === 'auto') {
                assert.ok(stage.qualityAssessment);
                assert.ok(stage.qualityAssessment.reasons.includes('mutation-threshold-not-met'));
            }
            assert.ok(typeof stage.mutation?.score === 'number');
            assert.ok(result.rows.some(row => row.status === 'test-passed'));
            if (scenario.name === 'bmi-suspicious-first') {
                assert.ok(result.rows.some(row => row.origin === 'quality-analyst'), 'this golden must exercise the survivor loop');
            }
            if (scenario.name === 'condef-multiline') {
                assert.equal(result.modelRequests, 1, 'format repairs need no correction request');
                assert.equal(result.rows.filter(row => row.status === 'test-passed').length, 6);
                assert.equal(result.rows.find(row => row.id === 'C7')?.reason, 'signature-mismatch');
                assert.equal(result.rows[0].actual?.value, "' beta\\nalpha'");
                assert.equal(result.rows[1].actual?.value, "'beta\\n\\nalpha'");
                const rejections = JSON.parse(fs.readFileSync(path.join(result.directory, 'case_table_rejections.json'), 'utf8'));
                assert.deepEqual(rejections.parseRepair.map((repair: { kind: string }) => repair.kind),
                    ['code-fence', 'json-array', 'string-newlines']);
                if (coverageInstalled) { assert.ok(stage.coverage?.available && stage.coverage.linePercent === 100, 'all original fixture paths execute'); }
                else { console.log(COVERAGE_MISSING_NOTICE); }
            }
            if (scenario.name === 'bmi-comment-spec') {
                assert.ok(result.rows.some(row => row.commentBased));
                assert.match(fs.readFileSync(path.join(result.directory, 'final_report.md'), 'utf8'), /comment-based/);
                const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
                assert.ok(report.findings.some((finding: { votes: { basisSource?: string }[] }) => finding.votes.some(vote => vote.basisSource === 'comment')));
            }
            const coverage = stage.coverage;
            if (coverageInstalled) {
                assert.ok(coverage?.available === true, `coverage must be measured when the coverage package is installed; reasonCode=${coverage?.reasonCode ?? 'none'}`);
                assert.ok(typeof coverage.linePercent === 'number' && coverage.linePercent >= 0 && coverage.linePercent <= 100,
                    `linePercent must be 0-100, got ${coverage.linePercent}; reasonCode=${coverage.reasonCode ?? 'none'}`);
                assert.ok(coverage.executableLines > 0, `executableLines must be > 0, got ${coverage.executableLines}; reasonCode=${coverage.reasonCode ?? 'none'}`);
            } else {
                console.log(COVERAGE_MISSING_NOTICE);
                context.diagnostic(COVERAGE_MISSING_NOTICE);
            }
            assert.ok(result.rows.some(row => row.status === 'invalid' || row.status === 'capture-failed'),
                'the deliberately broken row fails on its own');
            if (scenario.caseTableReview === 'auto') {
                assert.ok(result.rows.some(row => row.origin === 'reviewer' && row.status === 'test-passed'));
                assert.ok(result.rows.some(row => row.reviewFlags?.length));
            }
            const run = stage.mutation!.run!;
            const snapshot = {
                scenario: scenario.name, terminal: stage.terminal, reasonCode: stage.reasonCode, modelRequests: result.modelRequests,
                ...(scenario.bugPatterns === 'auto' ? { modelRequestsByStep: result.modelRequestsByStep } : {}),
                rows: readCaseTable(result.directory).rows.map(row => ({ id: row.id, status: row.status, reason: row.reason ?? null,
                    actual: row.actual ?? null, expected: row.expected ?? null, oracleStatus: row.oracleStatus ?? null,
                    ...(row.commentBased ? { commentBased: true } : {}),
                    testMethod: row.testMethod ?? null,
                    ...(scenario.caseTableReview === 'auto' ? { reviewFlags: row.reviewFlags ?? [] } : {}) })),
                testFile: fs.readFileSync(stage.testFile!, 'utf8').replace(/\r\n/g, '\n'),
                ...(scenario.bugPatterns === 'auto' ? { patternFindings: (() => {
                    const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
                    return { candidateCount: report.candidateCount, distinguishableCandidates: report.distinguishableCandidates,
                        budget: report.budget, ...(report.scan ? { scan: report.scan } : {}),
                        ...(report.skippedSourceRows ? { skippedSourceRows: report.skippedSourceRows } : {}),
                        usedGroups: report.usedGroups, budgetExhausted: report.budgetExhausted, unjudgedGroups: report.unjudgedGroups,
                        decisions: report.findings.map((f: { rowId: string; decision: string; equivalentCandidates?: unknown[] }) => ({ rowId: f.rowId, decision: f.decision,
                            ...(f.equivalentCandidates ? { equivalentCandidates: f.equivalentCandidates } : {}) })) };
                })() } : {}),
                mutation: { engine: run.engine, selected: run.counts.selected, executed: run.counts.executed,
                    killed: run.counts.killed, survived: run.counts.survived, score: stage.mutation!.score }
            };
            const goldenFile = path.join(goldenDirectory, `${scenario.name}.json`);
            if (update && fs.existsSync(goldenFile) && ['bmi-bug-patterns', 'bmi-suspicious-first', 'bmi-comment-spec'].includes(scenario.name)) {
                const previous = JSON.parse(fs.readFileSync(goldenFile, 'utf8'));
                assertApprovedGoldenChange(scenario.name, snapshot, previous);
                fs.writeFileSync(goldenFile, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
            }
            if (update && !fs.existsSync(goldenFile)) {
                assert.equal(scenario.name, 'condef-multiline', 'only the newly authorized PR33 golden may be created');
                fs.mkdirSync(goldenDirectory, { recursive: true });
                fs.writeFileSync(goldenFile, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
            }
            assert.ok(fs.existsSync(goldenFile), `missing v2 golden ${goldenFile}; record it with UPDATE_CASE_TABLE_GOLDEN=1`);
            assert.deepEqual(snapshot, JSON.parse(fs.readFileSync(goldenFile, 'utf8')));
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    });
}

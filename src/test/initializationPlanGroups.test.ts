import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { inspectProjectImports } from '../environment/projectImportCheck';
import { INITIALIZATION_FILE_LIMIT, initializationPlanGroups } from '../environment/initializationPlanning';
import { BatchJournal } from '../pipeline/batchJournal';
import { createBatchDirectory } from '../pipeline/analysisOutput';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const python = resolvePythonExecutable(undefined, path.resolve(__dirname, '../..'));

test('up to 64 files stay one call in their original order; more become sorted groups of at most 64', () => {
    const names = (count: number) => Array.from({ length: count }, (_, index) => `/p/m_${String(count - index).padStart(3, '0')}.py`);
    assert.deepEqual(initializationPlanGroups(names(64)), [names(64)], 'unchanged order and a single call at the limit');
    const sixtyFive = initializationPlanGroups(names(65));
    assert.deepEqual(sixtyFive.map(group => group.length), [64, 1]);
    assert.deepEqual(sixtyFive.flat(), [...names(65)].sort());
    const shuffled = [...names(66)].reverse();
    assert.deepEqual(initializationPlanGroups(shuffled), initializationPlanGroups(names(66)), 'grouping is reproducible');
    assert.deepEqual(initializationPlanGroups(names(66)).map(group => group.length), [64, 2]);
});

async function planAndLoad(count: number) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `init-groups-${count}-`)));
    const project = path.join(root, 'project');
    fs.mkdirSync(project);
    const targets = Array.from({ length: count }, (_, index) => {
        const file = path.join(project, `mod_${String(index).padStart(3, '0')}.py`);
        fs.writeFileSync(file, `def target_${index}():\n    return ${index}\n`);
        return { file, target: `target_${index}` };
    });
    const logs: string[] = [];
    try {
        const check = await inspectProjectImports(project, python, targets, path.join(root, 'preflight'), [], text => { logs.push(text); }, '', true);
        return { check, logs, plan: JSON.parse(fs.readFileSync(path.join(root, 'preflight', 'initialization_plan.json'), 'utf8')) };
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

for (const count of [64, 65, 66]) {
    test(`${count} selected files are all planned and all loaded by the guarded preflight`, async () => {
        const { check, logs, plan } = await planAndLoad(count);
        assert.equal(plan.complete, true);
        assert.equal(plan.sources.length, count, 'every selected file is in the merged plan');
        assert.equal(new Set(plan.sources.map((source: { file: string }) => source.file)).size, count);
        assert.equal(check.initializationSources?.length, count);
        assert.equal(check.rows.length, count);
        assert.ok(check.rows.every(row => row.status === 'loaded'), JSON.stringify(check.rows.filter(row => row.status !== 'loaded')));
        assert.equal(logs.some(text => /分成 2 組/.test(text)), count > 64, 'grouping is logged only above the guard');
    });
}

test('a group that still exceeds the guard through its local imports stops with the plain-language file-limit reason', async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'init-file-limit-')));
    try {
        const project = path.join(root, 'project');
        fs.mkdirSync(project);
        for (let index = 0; index < 70; index++) { fs.writeFileSync(path.join(project, `dep_${index}.py`), `VALUE = ${index}\n`); }
        const file = path.join(project, 'wide.py');
        fs.writeFileSync(file, Array.from({ length: 70 }, (_, index) => `import dep_${index}`).join('\n') + '\ndef target():\n    return 1\n');
        await assert.rejects(inspectProjectImports(project, python, [{ file, target: 'target' }], path.join(root, 'preflight'), [], undefined, '', true),
            (error: unknown) => error instanceof AnalysisStageError && error.stage === 'initialization-plan'
                && (error.diagnostic as { reasonCode?: string }).reasonCode === INITIALIZATION_FILE_LIMIT
                && (error.diagnostic as { fileCount?: number }).fileCount === 1 && /64/.test(error.message));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a batch stopped by the file limit says why in the manifest and summary instead of leaving only pending targets', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'batch-file-limit-'));
    try {
        const directory = createBatchDirectory(root, 'fixed-minute', 'project');
        const batch = new BatchJournal(directory, root, { model: 'fixture', buildTimestamp: 'build', python: 'python' });
        batch.discover(path.join(root, 'sample.py'), ['first', 'second']);
        batch.start();
        batch.fail('initialization-plan', { reasonCode: INITIALIZATION_FILE_LIMIT, fileCount: 66, maxFiles: 64 });
        batch.finish('failed');
        const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'batch_manifest.json'), 'utf8'));
        assert.equal(manifest.terminalFailureStage, 'initialization-plan');
        assert.deepEqual({ ...manifest.terminalFailureReason, message: undefined },
            { reasonCode: INITIALIZATION_FILE_LIMIT, fileCount: 66, maxFiles: 64, message: undefined });
        assert.match(manifest.terminalFailureReason.message, /64/);
        assert.match(manifest.terminalFailureReason.message, /66/);
        const summary = fs.readFileSync(path.join(directory, 'batch_summary.md'), 'utf8');
        assert.ok(summary.includes(manifest.terminalFailureReason.message), 'the summary carries the same plain reason');
        assert.match(fs.readFileSync(path.join(directory, '報告.md'), 'utf8'), /^# 批次報告\n\n## 總結/, 'finish writes the readable batch report (PR #31)');
        batch.fail('initialization-plan', { reasonCode: 'something-else' as typeof INITIALIZATION_FILE_LIMIT, fileCount: 1, maxFiles: 64 });
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

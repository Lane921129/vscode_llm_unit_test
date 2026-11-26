import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { createAnalysisDirectory, createBatchDirectory } from '../pipeline/analysisOutput';
import { BatchJournal } from '../pipeline/batchJournal';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

test('numbered source folders reuse full identity and reserve fresh target runs without overwriting', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folders-'));
    try {
        const batch = createBatchDirectory(root, 'fixed', 'project');
        const source = path.join(root, 'a', 'bmi.py');
        const create = (file = source, target = 'calculate_bmi') =>
            createAnalysisDirectory(root, 'fixed', file, target, 'project', root, batch);
        const first = create(), second = create();
        assert.equal(path.relative(batch, first), path.join('bmi', 'calculate_bmi'));
        assert.equal(path.relative(batch, second), path.join('bmi', 'calculate_bmi_2'));
        const mapping = fs.readFileSync(path.join(first, 'target.json'), 'utf8');
        assert.equal(path.basename(create()), 'calculate_bmi_3');
        assert.equal(fs.readFileSync(path.join(first, 'target.json'), 'utf8'), mapping);
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(second, 'target.json'), 'utf8')), JSON.parse(mapping));
        const other = create(path.join(root, 'b', 'bmi.py'));
        assert.equal(path.relative(batch, other), path.join('bmi_2', 'calculate_bmi'));
        assert.equal(path.dirname(create(path.join(root, 'b', 'bmi.py'), 'classify')), path.dirname(other));
        assert.equal(path.dirname(create(source, 'classify')), path.dirname(first));
        assert.equal(createBatchDirectory(root, 'fixed', 'project'), batch + '__run2', 'batch naming stays unchanged');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('sanitized and truncated labels still separate different sources and targets', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'labels-'));
    try {
        const batch = createBatchDirectory(root, 'fixed', 'project');
        const create = (file: string, target: string) =>
            createAnalysisDirectory(root, 'fixed', path.join(root, file), target, 'project', root, batch);
        const a = create('bad:name?.py', 'bad:name?'), b = create('bad*name|.py', 'bad*name|');
        assert.equal(path.relative(batch, a), path.join('bad_name_', 'bad_name_'));
        assert.equal(path.relative(batch, b), path.join('bad_name__2', 'bad_name_'));
        assert.equal(path.basename(create('bad:name?.py', 'bad*name|')), 'bad_name__2');
        const long = 'long_source_name'.repeat(8), target = 'long_function_name'.repeat(8);
        const c = create(long + 'a.py', target + 'a'), d = create(long + 'b.py', target + 'b');
        assert.equal(path.basename(path.dirname(c)), long.slice(0, 16));
        assert.equal(path.basename(path.dirname(d)), long.slice(0, 16) + '_2');
        assert.equal(path.basename(c), target.slice(0, 20));
        assert.equal(path.basename(create(long + 'a.py', target + 'b')), target.slice(0, 20) + '_2');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('unrecognized source folders and colliding target files are preserved', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'conflict-'));
    try {
        const batch = createBatchDirectory(root, 'fixed', 'project');
        fs.mkdirSync(path.join(batch, 'bmi'));
        fs.writeFileSync(path.join(batch, 'bmi', 'source.json'), '{broken');
        fs.writeFileSync(path.join(batch, 'bmi_2'), 'existing file');
        const create = () => createAnalysisDirectory(root, 'fixed', path.join(root, 'bmi.py'), 'calculate_bmi', 'project', root, batch);
        const first = create();
        assert.equal(path.basename(path.dirname(first)), 'bmi_3');
        fs.writeFileSync(path.join(path.dirname(first), 'calculate_bmi_2'), 'existing target file');
        assert.equal(path.basename(create()), 'calculate_bmi_3');
        assert.equal(fs.readFileSync(path.join(batch, 'bmi', 'source.json'), 'utf8'), '{broken');
        assert.equal(fs.readFileSync(path.join(batch, 'bmi_2'), 'utf8'), 'existing file');
        assert.equal(fs.readFileSync(path.join(path.dirname(first), 'calculate_bmi_2'), 'utf8'), 'existing target file');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('historical prepare drives ten fixed-reply targets into numbered folders readable by analyze', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-folders-'));
    const repository = path.resolve(__dirname, '../..');
    const python = resolvePythonExecutable(undefined, repository);
    const script = (code: string, args: string[]) => JSON.parse(execFileSync(python,
        ['-X', 'utf8', '-B', '-c', code, ...args], { cwd: repository, encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024 }));
    try {
        const prepared = path.join(root, 'prepared'), bugs = path.join(repository, 'eval/historical_bugs');
        const preparation = script('import json,sys; from python_scripts.eval_seeded_bugs import prepare_seeded_bugs; print(json.dumps(prepare_seeded_bugs(sys.argv[1],sys.argv[2])))', [prepared, bugs]);
        assert.equal(preparation.bugsPrepared, 10);
        const targets: Record<string, string[]> = JSON.parse(fs.readFileSync(path.join(prepared, 'targets.json'), 'utf8')).targets;
        const directory = createBatchDirectory(root, 'fixed', 'historical');
        const batch = new BatchJournal(directory, prepared, { model: 'fixed-replies', buildTimestamp: 'fixture', python });
        for (const [file, names] of Object.entries(targets)) { batch.discover(path.join(prepared, file), names); }
        batch.start();
        const counts = new Map<string, number>();
        const calls: Record<string, string> = { mac_address: "('00:11:22:33:44:55',)", slug: "('abc',)",
            iban: "('GB82WEST12345698765432',)", uuid: "('123e4567-e89b-12d3-a456-426614174000',)",
            validator: '(None,)', html_quote: "('a\\nb',)", touni: "('abc',)", tob: '(None,)' };
        for (const [id, [file, names]] of Object.entries(targets).entries()) {
            const target = names[0], stem = path.basename(file, '.py'), number = (counts.get(stem) ?? 0) + 1;
            counts.set(stem, number);
            assert.ok(calls[target], target);
            batch.begin(id);
            let requests = 0;
            const result = await runCaseTablePipeline({ oracleRouting: 'all-rows', filePath: path.join(prepared, file), funcName: target,
                projectRoot: prepared, outputPath: root, sessionDate: 'fixed', batchDirectory: directory, pythonExecutable: python,
                specOracle: 'off', qualityAnalyst: 'off', caseTableReview: 'off', edgeVariants: 'off',
                mutation: { engine: 'builtin', workers: 1, stageSeconds: 30 }, log: () => {},
                requestModel: async () => {
                    assert.equal(++requests, 1, 'folder regression needs only its fixed scenario');
                    return JSON.stringify({ scenario: 'folder regression', category: 'normal', args: calls[target], kwargs: '{}', mocks: '', requirement: '' });
                }, onTargetDirectory: output => batch.attach(id, output) });
            assert.equal(path.basename(path.dirname(result.directory)), stem + (number === 1 ? '' : `_${number}`));
            assert.equal(path.basename(result.directory), target);
            batch.refresh(id);
        }
        batch.finish('completed');
        const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'batch_manifest.json'), 'utf8'));
        assert.equal(manifest.finishedTargets, 10);
        assert.ok(manifest.targets.every((entry: { state: string }) => entry.state === 'finished'));
        const analysis = script('import json,sys; from python_scripts.eval_seeded_bugs import analyze_seeded_bugs; print(json.dumps(analyze_seeded_bugs(clean_dir=sys.argv[1],bugs_dir=sys.argv[2],method_results={"v2":{"bugs":sys.argv[3]}},output_dir=sys.argv[4],python=sys.executable)))',
            [path.join(prepared, 'clean'), bugs, directory, path.join(root, 'analysis')]);
        const serialized = JSON.stringify(analysis);
        assert.ok(!serialized.includes('missing-target-run'), 'analyze must locate every target via manifest');
        assert.equal(analysis.methods[0].evaluatedBugs, 10);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

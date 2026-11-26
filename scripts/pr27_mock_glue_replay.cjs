#!/usr/bin/env node
// One-time PR27 evidence replay. Uses the production validator/capture/test/mutation
// tools; no model calls, no second normalization rule, no writes to input data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const { buildCaseRowValidationRequest, applyCaseRowValidation } = require('../out/pipeline/caseTable/caseRowValidation');
const { readCaseTable } = require('../out/pipeline/caseTable/caseTableStore');
const { readCaseTableFacts } = require('../out/pipeline/caseTable/caseTableFacts');
const { buildRowTestMethod, buildCaseTableTestFile } = require('../out/pipeline/caseTable/rowToTest');
const { captureRow, runTestFile, measureCoverage, measureMutation } = require('../out/pipeline/caseTable/rowExecution');
const { runSpawn } = require('../out/utils/processRunner');
const { resolvePythonExecutable } = require('../out/utils/pythonTestEnvironment');

function options(argv) {
    if (argv.includes('--help')) {
        console.log('Compile first: npx tsc -p . --outDir out\n'
            + 'node scripts/pr27_mock_glue_replay.cjs --source <vehicle_db.py> --results <vehicle_db result folder> '
            + '--output <new evidence root> [--python <interpreter>] [--stage-seconds 300] [--target <name> ...]');
        process.exit(0);
    }
    const result = { targets: [] };
    const allowed = new Set(['source', 'results', 'output', 'python', 'stage-seconds', 'target']);
    for (let i = 0; i < argv.length; i += 2) {
        const key = argv[i].replace(/^--/, '');
        if (!argv[i].startsWith('--') || !allowed.has(key) || !argv[i + 1] || argv[i + 1].startsWith('--')) {
            throw new Error('Invalid arguments; use --help.');
        }
        if (key === 'target') { result.targets.push(argv[i + 1]); }
        else { result[key] = argv[i + 1]; }
    }
    for (const key of ['source', 'results', 'output']) {
        if (!result[key]) { throw new Error(`Missing --${key}`); }
        result[key] = path.resolve(result[key]);
    }
    result.python = resolvePythonExecutable(result.python, root);
    result.stageSeconds = Number(result['stage-seconds'] ?? 300);
    if (!Number.isInteger(result.stageSeconds) || result.stageSeconds < 1) { throw new Error('Invalid --stage-seconds'); }
    if (!result.targets.length) { result.targets = ['authenticate_user', 'get_destination_minutes', 'is_car_allowed_for_destination']; }
    return result;
}
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const json = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');

async function replay(settings, target, inputDirectory, directory) {
    fs.mkdirSync(directory);
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    const sourceFile = path.join(project, path.basename(settings.source));
    fs.copyFileSync(settings.source, sourceFile);
    const source = fs.readFileSync(sourceFile, 'utf8');
    const table = readCaseTable(inputDirectory);
    const rows = table.rows.map(row => ({ id: row.id, origin: row.origin, scenario: row.scenario, category: row.category,
        call: row.call, mocks: row.mocks, status: 'proposed' }));
    const tool = async (name, args = [], input) => {
        const result = await runSpawn(settings.python, ['-B', path.join(root, 'python_scripts', name), ...args], {
            cwd: directory, input, timeout: 30000, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
        });
        if (result.code !== 0) { throw new Error(`${name}: tool exited ${result.code}`); }
        return result.stdout;
    };
    const facts = readCaseTableFacts(await tool('case_table_facts.py', [sourceFile, target]));
    const request = buildCaseRowValidationRequest(rows, { source, target, dependencies: facts.dependencies.map(item => item.name) });
    const validation = JSON.parse(await tool('case_row_validator.py', [], JSON.stringify(request)));
    const normalized = applyCaseRowValidation(rows, validation).rows;
    json(path.join(directory, 'validation.json'), validation);
    json(path.join(directory, 'normalized_rows.json'), normalized);
    const artifacts = path.join(directory, 'r');
    fs.mkdirSync(artifacts);
    const runtime = { python: settings.python, sourceFile, target, importPaths: [project, path.dirname(settings.source)], artifacts };
    const context = { moduleName: path.basename(sourceFile, '.py'), target, methodKind: facts.methodKind,
        isAsync: facts.isAsync, dependencies: facts.dependencies };
    const methods = [], passed = [], failures = [];
    for (const row of normalized) {
        if (row.status !== 'proposed') { continue; }
        if ('needsSetup' in row.call) { failures.push({ id: row.id, stage: 'capture', reason: 'needs-setup-not-replayed' }); continue; }
        const capture = await captureRow(runtime, { id: row.id, ...row.call, mocks: row.mocks }, facts.dependencies);
        json(path.join(directory, `${row.id}_capture.json`), capture);
        if (capture.status !== 'captured' || !capture.actual) {
            failures.push({ id: row.id, stage: 'capture', reason: capture.reason ?? 'capture-unavailable' }); continue;
        }
        const expected = { ...capture.actual, exceptionReference: capture.exception?.reference ?? null };
        const method = buildRowTestMethod({ ...row, ...(capture.materialized ? { materialized: capture.materialized } : {}) }, context, expected);
        const executed = await runTestFile(runtime, `case_${row.id.toLowerCase()}`, buildCaseTableTestFile(context, [method]), false, row.id);
        if (!executed.passed || !executed.targetObserved) {
            failures.push({ id: row.id, stage: 'test', reason: executed.passed ? 'target-not-observed' : 'test-failed' }); continue;
        }
        methods.push(method); passed.push(row.id);
    }
    const summary = { target, originalRows: rows.length,
        originalAnalystNonInvalid: table.rows.filter(row => row.origin === 'analyst' && row.status !== 'invalid').length,
        validRows: normalized.filter(row => row.status === 'proposed').length,
        validAnalystRows: normalized.filter(row => row.origin === 'analyst' && row.status === 'proposed').length,
        normalizedRows: normalized.filter(row => row.normalizations?.includes('chain-glue-mock-dropped')).length,
        passedRows: passed.length, passedAnalystRows: normalized.filter(row => row.origin === 'analyst' && passed.includes(row.id)).length,
        failures, sourceHash: hash(fs.readFileSync(settings.source)), caseTableHash: hash(fs.readFileSync(path.join(inputDirectory, 'case_table.json'))),
        lineCoverage: null, mutation: null };
    if (!methods.length) { throw new Error(`${target}: no executable rows`); }
    const code = buildCaseTableTestFile(context, methods);
    const merged = await runTestFile(runtime, 'combined', code);
    if (!merged.passed || !merged.targetObserved) { throw new Error(`${target}: combined baseline failed`); }
    summary.testHash = hash(fs.readFileSync(merged.testFile));
    const coverage = await measureCoverage(runtime, code);
    summary.lineCoverage = coverage.linePercent;
    summary.coverage = coverage;
    json(path.join(directory, 'summary.json'), summary);
    const mutation = await measureMutation(runtime, merged.testFile, {
        engine: 'mutatest', workers: 1, stageSeconds: settings.stageSeconds, className: facts.className ?? ''
    });
    json(path.join(directory, 'mutation.json'), mutation);
    if (!mutation.run || mutation.run.engine !== 'mutatest' || !mutation.run.baselinePassed || mutation.run.counts.executed === 0) {
        throw new Error(`${target}: mutatest measurement unavailable (${mutation.failure ?? mutation.run?.status ?? 'unknown'})`);
    }
    summary.mutation = { engine: mutation.run.engine, status: mutation.run.status, score: mutation.score, counts: mutation.run.counts,
        operatorSetVersion: mutation.run.operatorSetVersion, candidateSetId: mutation.run.candidateSetId };
    json(path.join(directory, 'summary.json'), summary);
    return summary;
}

async function main() {
    const settings = options(process.argv.slice(2));
    const sourceBefore = fs.readFileSync(settings.source);
    const inputs = new Map();
    for (const item of fs.readdirSync(settings.results, { withFileTypes: true })) {
        if (!item.isDirectory()) { continue; }
        const directory = path.join(settings.results, item.name);
        if (fs.existsSync(path.join(directory, 'case_table.json'))) {
            const table = readCaseTable(directory);
            if (inputs.has(table.target)) { throw new Error(`Ambiguous case table for ${table.target}`); }
            inputs.set(table.target, directory);
        }
    }
    fs.mkdirSync(settings.output, { recursive: true });
    const directory = fs.mkdtempSync(path.join(settings.output, 'pr27-replay-'));
    const results = [];
    for (const target of settings.targets) {
        if (!inputs.has(target)) { throw new Error(`Missing case table for ${target}`); }
        try {
            const result = await replay(settings, target, inputs.get(target), path.join(directory, target));
            results.push(result);
            console.log(JSON.stringify({ target, validRows: result.validRows, passedRows: result.passedRows,
                validAnalystRows: result.validAnalystRows, lineCoverage: result.lineCoverage, mutation: result.mutation }));
        } catch (error) {
            const partial = path.join(directory, target, 'summary.json');
            results.push({ ...(fs.existsSync(partial) ? JSON.parse(fs.readFileSync(partial, 'utf8')) : {}), target, failure: error.message }); process.exitCode = 1;
            console.error(`${target}: replay failed; see local evidence artifacts.`);
        }
    }
    if (!fs.readFileSync(settings.source).equals(sourceBefore)) { throw new Error('Input source changed during replay'); }
    json(path.join(directory, 'summary.json'), { mode: 'offline-observation-replay', modelRequests: 0,
        expectedValues: 'fresh captured behavior, not independently verified requirements', results });
    fs.writeFileSync(path.join(directory, 'summary.md'), [
        '# PR27 offline mock-glue replay', '', 'No model requests; expected values use fresh captured behavior, not independent requirements.', '',
        '| Target | Valid analyst / all | Passing analyst / all | Line coverage | mutatest killed/executed | Score |',
        '| --- | --- | --- | --- | --- | --- |', ...results.map(item => item.failure
            ? `| ${item.target} | ${item.validAnalystRows ?? 'N/A'} / ${item.validRows ?? 'N/A'} | ${item.passedAnalystRows ?? 'N/A'} / ${item.passedRows ?? 'N/A'} | ${item.lineCoverage ?? 'N/A'} | unavailable | N/A |`
            : `| ${item.target} | ${item.validAnalystRows} / ${item.validRows} | ${item.passedAnalystRows} / ${item.passedRows} | ${item.lineCoverage ?? 'N/A'} | ${item.mutation.counts.killed}/${item.mutation.counts.executed} | ${item.mutation.score ?? 'N/A'} |`), ''
    ].join('\n'), 'utf8');
    console.log(`Evidence: ${directory}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

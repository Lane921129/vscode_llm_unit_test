/* One-off evidence, not a regression test: all source/result paths are CLI inputs. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { runCaseTablePipeline } = require('../out/pipeline/caseTable/runCaseTablePipeline');
const { runSpawn } = require('../out/utils/processRunner');
const { resolvePythonExecutable } = require('../out/utils/pythonTestEnvironment');
const { TargetBudget, planAnalysisTargetBudget, runWithTargetBudget } = require('../out/pipeline/targetBudget');
const { ExecutionContext, runInExecution } = require('../out/pipeline/executionContext');
const { redactCredentialStrings } = require('../out/pipeline/artifactSafety');

const settings = {};
for (let i = 2; i < process.argv.length; i += 2) {
    const key = process.argv[i];
    if (!['--source', '--cases', '--target', '--output', '--python', '--engine', '--mutation-seconds'].includes(key) || !process.argv[i + 1]) {
        throw new Error('Usage: --source file --cases case_table.json --target qualifiedName --output directory [--python file] [--engine builtin|mutatest] [--mutation-seconds 1..600]');
    }
    settings[key.slice(2)] = process.argv[i + 1];
}
for (const key of ['source', 'cases', 'target', 'output']) { if (!settings[key]) { throw new Error(`Missing --${key}`); } }
const mutationSeconds = Number(settings['mutation-seconds'] || 120);
if (!Number.isSafeInteger(mutationSeconds) || mutationSeconds < 1 || mutationSeconds > 600) { throw new Error('Invalid mutation stage allowance'); }
const safe = value => String(redactCredentialStrings(String(value)))
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').slice(0, 1800);
const hash = value => createHash('sha256').update(value).digest('hex');

async function main() {
    fs.mkdirSync(settings.output, { recursive: true });
    const root = fs.mkdtempSync(path.join(path.resolve(settings.output), 'pr28-pipeline-'));
    const project = path.join(root, 'project'); fs.mkdirSync(project);
    const sourceBytes = fs.readFileSync(settings.source), casesBytes = fs.readFileSync(settings.cases);
    const filePath = path.join(project, path.basename(settings.source)); fs.writeFileSync(filePath, sourceBytes);
    const table = JSON.parse(casesBytes.toString('utf8').replace(/^\uFEFF/, ''));
    const rows = table.rows.filter(row => row.origin === 'analyst');
    if (!rows.length || rows.some(row => !('args' in row.call))) { throw new Error('Replay requires literal Analyst rows.'); }
    const reply = rows.map(row => JSON.stringify({ scenario: row.scenario, category: row.category,
        args: row.call.args, kwargs: row.call.kwargs,
        mocks: row.mocks.map(mock => `${mock.dependency} -> ${mock.behavior === 'raise' ? 'raise ' : ''}${mock.value}`).join('; '), requirement: '' })).join('\n');
    const python = settings.python || resolvePythonExecutable(undefined, path.resolve(__dirname, '..'));
    const budget = new TargetBudget(planAnalysisTargetBudget(5, { timeoutMs: 900000 }, 'v2-case-table'));
    const context = new ExecutionContext({ replay: true });
    let first = true, targetDirectory, totalExpired = false;
    const started = Date.now();
    const event = value => fs.appendFileSync(path.join(root, 'replay_events.jsonl'), JSON.stringify(value) + '\n');
    const timer = setTimeout(() => { totalExpired = true; context.cancel(); }, 900000);
    let result, failure;
    try {
        result = await runInExecution(context, () => runWithTargetBudget(budget, () => runCaseTablePipeline({
            filePath, projectRoot: project, funcName: settings.target, outputPath: path.join(root, 'out'), sessionDate: 'offline',
            pythonExecutable: python, specOracle: 'auto', oracleRouting: 'suspicious-first', bugPatterns: 'auto',
            edgeVariants: 'auto', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'auto', nonSuspiciousScan: 'auto',
            qualityAnalyst: 'off', caseTableReview: 'off', specDrafts: 'off',
            mutation: { engine: settings.engine || 'builtin', workers: 1, stageSeconds: mutationSeconds },
            onTargetDirectory: directory => { targetDirectory = directory; },
            log: text => event({ event: 'pipeline', text: safe(text) }),
            requestModel: async system => {
                budget.consumeModelRequest();
                if (first) { first = false; return reply; }
                if (system.startsWith('You predict')) { return '{"expect":"unspecified","basis":""}'; }
                if (system.startsWith('You compare')) { return '{"relation":"unspecified","basis":""}'; }
                if (system.startsWith('You judge')) { return '{"choice":"unspecified","basis":""}'; }
                return 'unspecified';
            },
            runPythonTool: async (script, args, input) => {
                budget.assertRemaining();
                const before = Date.now(), operation = path.basename(script);
                let workload = {};
                try { const parsed = JSON.parse(input || '{}'); workload = { candidates: parsed.candidates?.length, rows: parsed.rows?.length }; } catch {}
                event({ event: 'tool-start', operation, ...workload });
                try {
                    const run = await runSpawn(python, [script, ...args], { env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
                        ...(operation === 'sstub_differential.py' ? { timeout: Math.min(120000, budget.remainingMs()) } : {}),
                        ...(input === undefined ? {} : { input }) });
                    event({ event: 'tool-end', operation, elapsedMs: Date.now() - before, exitCode: run.code });
                    return run;
                } catch (error) {
                    event({ event: 'tool-failed', operation, elapsedMs: Date.now() - before, errorClass: error.constructor.name, message: safe(error.message) });
                    throw error;
                }
            }
        })));
    } catch (error) {
        failure = { class: error.constructor.name, message: safe(error.message), totalExpired };
        process.exitCode = 1;
    } finally { clearTimeout(timer); }
    if (result?.stage?.terminal === 'failed') { process.exitCode = 1; }
    const summary = { mode: 'fixed-model-case-table-replay', liveModelRequests: 0, fakeModelRequests: budget.snapshot().used.logicalRequests,
        target: settings.target, sourceHash: hash(sourceBytes), caseTableHash: hash(casesBytes), analystRows: rows.length,
        targetSeconds: 900, mutationStageSeconds: mutationSeconds, elapsedMs: Date.now() - started, targetDirectory, failure: failure || null,
        ...(result ? { terminal: result.stage?.terminal, reasonCode: result.stage?.reasonCode, rows: result.rows.length,
            passingRows: result.rows.filter(row => row.status === 'test-passed').length, coverage: result.stage?.coverage,
            mutation: result.stage?.mutation?.score } : {}) };
    fs.writeFileSync(path.join(root, 'replay_summary.json'), JSON.stringify(summary, null, 2) + '\n');
    if (!fs.readFileSync(settings.source).equals(sourceBytes) || !fs.readFileSync(settings.cases).equals(casesBytes)) { throw new Error('Input evidence changed'); }
    console.log(JSON.stringify({ ...summary, targetDirectory: undefined, evidence: root }));
}
main().catch(error => { console.error(safe(error.message)); process.exitCode = 1; });

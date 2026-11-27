/* Model-free audit of recorded rows/votes. Paths are arguments; originals are read-only. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { readCaseTable } = require('../out/pipeline/caseTable/caseTableStore');
const { createVerdictPostprocessor } = require('../out/pipeline/caseTable/verdictPostprocess');
const { canSkipThirdPairwiseVote } = require('../out/pipeline/caseTable/pairwiseVoting');
const { countPairwiseVotes } = require('../out/pipeline/caseTable/bugPatterns');
const { resolvePythonExecutable } = require('../out/utils/pythonTestEnvironment');
const { redactCredentialStrings } = require('../out/pipeline/artifactSafety');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
    if (!['--results', '--source-root', '--output', '--python'].includes(process.argv[i]) || !process.argv[i + 1]) {
        throw new Error('Usage: --results directory --source-root directory --output json [--python executable]');
    }
    args[process.argv[i].slice(2)] = process.argv[i + 1];
}
for (const key of ['results', 'source-root', 'output']) { if (!args[key]) { throw new Error(`Missing --${key}`); } }
const root = path.resolve(__dirname, '..');
const python = args.python || resolvePythonExecutable(undefined, root);
const sha = value => createHash('sha256').update(value).digest('hex');
const inputs = new Map();
function read(file) {
    const bytes = fs.readFileSync(file); inputs.set(file, sha(bytes));
    return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
}
function walk(directory, name) {
    return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(item =>
        item.isDirectory() && !item.name.startsWith('.') ? walk(path.join(directory, item.name), name)
            : item.isFile() && item.name === name ? [path.join(directory, item.name)] : []);
}
const sourceMap = [];
for (const family of ['seeded', 'hist']) {
    const directory = path.join(args['source-root'], family, 'bugs');
    for (const [file, targets] of Object.entries(read(path.join(directory, 'targets.json')).targets)) {
        const source = path.join(directory, file), bytes = fs.readFileSync(source);
        inputs.set(source, sha(bytes));
        sourceMap.push({ family, bug: file.split('/')[0], hash: sha(bytes), targets });
    }
}
const representationCache = new Map();
async function representationOnly(expected, actual) {
    const key = JSON.stringify([expected.kind, expected.value, actual.kind, actual.value]);
    if (!representationCache.has(key)) {
        const run = spawnSync(python, [path.join(root, 'python_scripts/case_oracle_compare.py')], {
            input: JSON.stringify({ operation: 'representation-only', expected, actual }), encoding: 'utf8',
            windowsHide: true, timeout: 10000, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
        if (run.error || run.status !== 0) { throw new Error('Production representation comparator failed'); }
        const report = JSON.parse(run.stdout);
        if (typeof report.representationOnly !== 'boolean') { throw new Error('Malformed comparison'); }
        representationCache.set(key, report.representationOnly);
    }
    return representationCache.get(key);
}
async function main() {
    const batches = {};
    for (const batch of ['sc2', 'hc2', 'v2', 'sb2', 'hb2']) {
        const summary = { before: 0, after: 0, downgrades: { dependencyFailure: 0, representationOnly: 0 }, rows: [],
            targets: [], savedVotes: 0, decisionChanges: {}, voteGroups: [], alternativeSupportedLost: 0 };
        batches[batch] = summary;
        for (const file of walk(path.join(args.results, batch), 'case_table.json')) {
            const directory = path.dirname(file), table = readCaseTable(directory);
            read(file);
            const relative = path.relative(args.results, directory).replace(/\\/g, '/');
            const findingsFile = path.join(directory, 'pattern_findings.json');
            const report = fs.existsSync(findingsFile) ? read(findingsFile) : { findings: [] };
            const manifest = read(path.join(directory, 'run_manifest.json'));
            const matches = sourceMap.filter(item => item.hash === manifest.sourceHash && item.targets.includes(table.target)
                && item.family === (batch === 'hb2' ? 'hist' : 'seeded'));
            const bug = ['sb2', 'hb2'].includes(batch) ? matches.length === 1 ? matches[0].bug : null : undefined;
            if (bug === null) { throw new Error(`Cannot uniquely map source/target: ${relative}`); }
            const normalize = createVerdictPostprocessor({ findings: () => report.findings, representationOnly });
            const mismatches = table.rows.filter(row => row.oracleStatus === 'spec-mismatch');
            let after = 0;
            const afterMismatchRows = [];
            for (const row of mismatches) {
                const normalized = await normalize({ row, expectation: null }, { row, capture: { id: row.id, status: 'captured', actual: row.actual } });
                if (normalized.row.oracleStatus === 'spec-mismatch') { after++; afterMismatchRows.push(row.id); }
                else {
                    const reason = normalized.row.downgradeReason;
                    summary.downgrades[reason === 'dependency-failure' ? 'dependencyFailure' : 'representationOnly']++;
                    summary.rows.push({ target: table.target, path: relative, rowId: row.id, reason,
                        expected: row.expected, actual: row.actual, category: row.category,
                        basis: (row.predictions || []).map(item => ({ basis: item.basis, verified: item.basisVerified })),
                        pairwiseBasis: report.findings.filter(item => item.rowId === row.id && item.decision === 'alternative-supported')
                            .flatMap(item => item.votes.filter(vote => vote.supports === 'alternative').map(vote => ({ basis: vote.basis, verified: vote.basisVerified }))) });
                }
            }
            summary.before += mismatches.length; summary.after += after;
            summary.targets.push({ path: relative, target: table.target, ...(bug ? { bug } : {}), before: mismatches.length, after,
                beforeMismatchRows: mismatches.map(row => row.id), afterMismatchRows });
            if (report.routing !== 'suspicious-first') { continue; }
            for (const [index, finding] of report.findings.entries()) {
                if (finding.votes.length !== 3 || !canSkipThirdPairwiseVote(finding.votes)) { continue; }
                const retained = finding.votes.slice(0, 2), counts = countPairwiseVotes(retained);
                const next = counts.alternative >= 2 && counts.observed === 0 ? 'alternative-supported'
                    : counts.observed > 0 ? 'observed-preferred' : 'inconclusive';
                if (finding.decision === 'alternative-supported' && next !== 'alternative-supported') { summary.alternativeSupportedLost++; }
                const change = `${finding.decision}->${next}`;
                summary.decisionChanges[change] = (summary.decisionChanges[change] || 0) + 1;
                summary.savedVotes++;
                summary.voteGroups.push({ path: relative, target: table.target, group: index + 1, rowId: finding.rowId,
                    source: finding.source || 'pattern-fix', oldDecision: finding.decision, newDecision: next,
                    firstTwo: retained.map(vote => vote.choice), removed: finding.votes[2].choice });
            }
        }
        if (summary.before - summary.after !== summary.downgrades.dependencyFailure + summary.downgrades.representationOnly) {
            throw new Error('Downgrade accounting mismatch');
        }
        if (summary.alternativeSupportedLost) { throw new Error('Alternative-supported evidence lost'); }
    }
    const auditedRowLevel = {};
    for (const [batch, folder] of [['sb2', 'seeded_report'], ['hb2', 'hist_report']]) {
        const previous = read(path.join(args.results, folder, 'seeded_bug_report.json')).methods.find(method => method.isV2);
        const records = previous.perBugRecords.filter(record => record.rowLevelDetection.detectedMismatch).map(record => {
            const target = batches[batch].targets.find(item => item.bug === record.bugId);
            if (!target) { throw new Error(`Missing audited bug ${record.bugId}`); }
            const caught = record.rowLevelDetection.caughtRows.filter(row => row.oracleStatus === 'spec-mismatch').map(row => row.rowId);
            return { bug: record.bugId, previouslyCaughtRows: caught,
                stillMismatchRows: caught.filter(row => target.afterMismatchRows.includes(row)) };
        });
        auditedRowLevel[batch] = { before: records.length, after: records.filter(record => record.stillMismatchRows.length).length, records };
    }
    const evidence = { version: 'pr28-offline-precision-v1', liveModelRequests: 0, batches,
        auditedRowLevel,
        totalSavedVotes: Object.values(batches).reduce((n, batch) => n + batch.savedVotes, 0),
        sourceAndResultFilesUnchanged: [...inputs].every(([file, hash]) => sha(fs.readFileSync(file)) === hash),
        inputs: [...inputs].map(([file, hash]) => ({ path: path.relative(args.results, file).replace(/\\/g, '/'), sha256: hash })) };
    if (!evidence.sourceAndResultFilesUnchanged) { throw new Error('Original evidence changed'); }
    const safe = JSON.stringify(evidence, (_key, value) => typeof value === 'string'
        ? redactCredentialStrings(value).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]') : value, 2);
    fs.mkdirSync(path.dirname(args.output), { recursive: true }); fs.writeFileSync(args.output, safe + '\n');
    console.log(JSON.stringify({ totalSavedVotes: evidence.totalSavedVotes, batches: Object.fromEntries(Object.entries(batches)
        .map(([key, value]) => [key, { before: value.before, after: value.after, downgrades: value.downgrades, savedVotes: value.savedVotes, decisionChanges: value.decisionChanges,
            detectedBugs: value.targets.filter(target => target.bug && target.after).map(target => target.bug) }])) }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

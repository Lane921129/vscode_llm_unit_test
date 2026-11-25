import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(__dirname, '../..');

const PR24_NON_TEST_FILES = [
    'data/bug_patterns/extended_catalog.json',
    'docs/bug清單擴充說明.md',
    'python_scripts/static_bug_checks.py',
    'python_scripts/guard_candidates.py',
    'src/pipeline/caseTable/staticBugChecks.ts'
];
const PR23_NON_TEST_FILES = [
    'data/bug_patterns/sstub_catalog.json', 'python_scripts/sstub_candidates.py',
    'python_scripts/sstub_differential.py', 'src/pipeline/caseTable/bugPatterns.ts',
    'src/pipeline/caseTable/oracleRouting.ts', 'src/pipeline/caseTable/pairwiseVoting.ts',
    'src/pipeline/caseTable/patternSource.ts', 'src/pipeline/caseTable/modelRequestSteps.ts', 'docs/可疑列優先流程.md'
];

function collectEvalTargetsAndFixLines(): { targets: string[]; fixLines: string[] } {
    const targets = new Set<string>();
    const fixLines = new Set<string>();
    for (const folder of ['eval/historical_bugs', 'eval/seeded_bugs', 'eval/heldout_bugs']) {
        const dir = path.join(root, folder);
        if (!fs.existsSync(dir)) { continue; }
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!entry.isDirectory()) { continue; }
            const metaPath = path.join(dir, entry.name, 'meta.json');
            if (fs.existsSync(metaPath)) {
                const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { target?: string };
                if (meta.target && meta.target.length >= 4) {
                    targets.add(meta.target.split('.').pop()!);
                }
            }
            const patchPath = path.join(dir, entry.name, 'patch');
            if (fs.existsSync(patchPath)) {
                for (const line of fs.readFileSync(patchPath, 'utf8').split(/\r?\n/)) {
                    if ((line.startsWith('+') || line.startsWith('-')) && !line.startsWith('+++') && !line.startsWith('---')) {
                        const trimmed = line.slice(1).trim();
                        if (trimmed.length >= 20) {
                            fixLines.add(trimmed);
                        }
                    }
                }
            }
        }
    }
    return { targets: [...targets], fixLines: [...fixLines] };
}

test('PR #24 anti-leakage scan: new non-test files contain 0 eval target names or patch fix lines', () => {
    const { targets, fixLines } = collectEvalTargetsAndFixLines();
    assert.ok(targets.length > 0, 'eval meta targets must be loaded');
    const hits: string[] = [];
    for (const rel of PR24_NON_TEST_FILES) {
        const content = fs.readFileSync(path.join(root, rel), 'utf8');
        for (const target of targets) {
            const re = new RegExp(`\\b${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
            if (re.test(content)) {
                hits.push(`${rel}: target=${target}`);
            }
        }
        for (const fixLine of fixLines) {
            if (content.includes(fixLine)) {
                hits.push(`${rel}: fixLine=${fixLine.slice(0, 40)}`);
            }
        }
    }
    assert.deepEqual(hits, [], `Anti-leakage violations found: ${hits.join('; ')}`);
});

test('PR #23 anti-leakage scan: source alternatives, catalog and approved pairwise prompt contain zero evaluation-specific content', () => {
    const { targets, fixLines } = collectEvalTargetsAndFixLines();
    const sources = PR23_NON_TEST_FILES.map(file => ({ file, content: fs.readFileSync(path.join(root, file), 'utf8') }));
    const role = fs.readFileSync(path.join(root, 'src/roles/specOracle.ts'), 'utf8');
    sources.push({ file: 'specOracle.ts pairwise section', content: role.slice(role.indexOf('export type PairwiseChoice'), role.indexOf('export type RelationAnswer')) });
    const hits: string[] = [];
    for (const { file, content } of sources) {
        for (const target of targets) {
            const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            if (new RegExp(`\\b${escaped}\\b`).test(content)) { hits.push(`${file}: target ${target}`); }
        }
        for (const line of fixLines) {
            if (content.includes(line)) { hits.push(`${file}: patch content`); }
        }
    }
    assert.deepEqual(hits, []);
});

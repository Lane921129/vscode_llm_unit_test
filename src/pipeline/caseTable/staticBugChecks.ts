/**
 * Host-side caller for python_scripts/static_bug_checks.py (PR #24 Section 3.4).
 *
 * Runs pure-AST static checks on the target function, persists static_findings.json,
 * and formats the Markdown hint section for final_report.md and spec_mismatch.md.
 * Findings are purely advisory and never alter terminal tiers or oracleStatus.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pythonToolPath } from '../pythonTools';
import { PythonToolRunner } from './caseVariants';

export const STATIC_BUG_CHECKS_REQUEST_VERSION = 'static-bug-checks-request-v1';
export const STATIC_BUG_CHECKS_VERSION = 'static-bug-checks-v1';
export const STATIC_FINDINGS_FILE = 'static_findings.json';

export interface StaticBugFinding {
    rule: string;
    line: number;
    message: string;
    catalogId: string;
}

export async function runStaticBugChecks(options: {
    source: string;
    target: string;
    runTool: PythonToolRunner;
}): Promise<StaticBugFinding[]> {
    const request = {
        version: STATIC_BUG_CHECKS_REQUEST_VERSION,
        source: options.source,
        target: options.target
    };
    const result = await options.runTool(pythonToolPath('staticBugChecks'), [], JSON.stringify(request));
    if (result.code !== 0) {
        return [];
    }
    try {
        const parsed = JSON.parse(result.stdout) as { version?: string; findings?: StaticBugFinding[] };
        if (parsed.version === STATIC_BUG_CHECKS_VERSION && Array.isArray(parsed.findings)) {
            return parsed.findings;
        }
    } catch {
        return [];
    }
    return [];
}

export function writeStaticFindingsArtifact(directory: string, target: string, findings: readonly StaticBugFinding[]): string {
    const outPath = path.join(directory, STATIC_FINDINGS_FILE);
    fs.writeFileSync(outPath, JSON.stringify({
        version: STATIC_BUG_CHECKS_VERSION,
        target,
        findings: [...findings]
    }, null, 2) + '\n', 'utf8');
    return outPath;
}

export function formatStaticFindingsMarkdown(findings: readonly StaticBugFinding[]): string {
    const lines = ['## 靜態檢查提示', ''];
    if (!findings.length) {
        lines.push('(none)', '');
        return lines.join('\n');
    }
    lines.push('| Catalog | Rule | Line | Message |', '| --- | --- | --- | --- |');
    for (const f of findings) {
        const msg = f.message.replace(/\|/g, '\\|').replace(/\n/g, ' ');
        lines.push(`| ${f.catalogId} | ${f.rule} | ${f.line} | ${msg} |`);
    }
    lines.push('');
    return lines.join('\n');
}

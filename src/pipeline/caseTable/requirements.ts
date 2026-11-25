/**
 * Requirements file(s) for the v2 pipeline (llmUnitTest.requirementsFile & requirementsFiles).
 *
 * Markdown text where each requirement is one line `R1: description`
 * (a full-width colon is also accepted; list markers are ignored). Other lines
 * are notes and are skipped. Requirement text is a spec source in PR #8.
 * PR #26 adds multi-file merging, cross-file duplicate ID detection, sourceFile
 * tracking, and appending user-confirmed requirements.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export { writeRequirementsCoverage } from './coverageReports';
export type { RequirementsCoverage } from './coverageReports';

export interface RequirementEntry {
    id: string;
    text: string;
    /** Path (relative to projectRoot when possible, or basename) of the file defining this requirement. */
    sourceFile?: string;
}

const REQUIREMENT_LINE = /^(?:[-*+]\s+)?\**(R[1-9]\d*)\**\s*[:：]\s*(.+)$/;

export function parseRequirements(text: string, sourceFile?: string): RequirementEntry[] {
    const entries: RequirementEntry[] = [];
    const seen = new Set<string>();
    for (const raw of text.split(/\r?\n/)) {
        const match = REQUIREMENT_LINE.exec(raw.trim());
        if (!match) { continue; }
        const [, id, description] = match;
        if (seen.has(id)) {
            throw new Error(sourceFile
                ? `requirements-duplicate-id: ${id} (duplicate in ${sourceFile})`
                : `requirements-duplicate-id: ${id}`);
        }
        seen.add(id);
        entries.push({ id, text: description.trim(), ...(sourceFile ? { sourceFile } : {}) });
    }
    return entries;
}

export function normalizeRequirementsFileList(
    legacyFile: string | undefined,
    files: readonly string[] | undefined,
    projectRoot: string
): string[] {
    const raw: string[] = [];
    if (legacyFile?.trim()) { raw.push(legacyFile.trim()); }
    for (const entry of files ?? []) {
        if (typeof entry === 'string' && entry.trim()) { raw.push(entry.trim()); }
    }
    const seen = new Set<string>();
    const resolved: string[] = [];
    for (const item of raw) {
        const full = path.isAbsolute(item) ? path.normalize(item) : path.resolve(projectRoot, item);
        const key = process.platform === 'win32' ? full.toLowerCase() : full;
        if (!seen.has(key)) {
            seen.add(key);
            resolved.push(full);
        }
    }
    return resolved;
}

function displaySourceFile(fullPath: string, projectRoot: string): string {
    const rel = path.relative(projectRoot, fullPath);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        return rel.replace(/\\/g, '/');
    }
    return path.basename(fullPath);
}

export function loadRequirementsFiles(
    legacyFile: string | undefined,
    files: readonly string[] | undefined,
    projectRoot: string
): { entries: RequirementEntry[]; resolvedFiles: string[] } {
    const resolvedFiles = normalizeRequirementsFileList(legacyFile, files, projectRoot);
    const entries: RequirementEntry[] = [];
    const seenById = new Map<string, string>();
    for (const fullPath of resolvedFiles) {
        const label = displaySourceFile(fullPath, projectRoot);
        let text: string;
        try {
            text = fs.readFileSync(fullPath, 'utf8');
        } catch {
            throw new Error(`requirements-file-unreadable: ${label}`);
        }
        const parsed = parseRequirements(text, label);
        for (const entry of parsed) {
            const existing = seenById.get(entry.id);
            if (existing) {
                throw new Error(`requirements-duplicate-id: ${entry.id} (in ${label}, already defined in ${existing})`);
            }
            seenById.set(entry.id, label);
            entries.push(entry);
        }
    }
    return { entries, resolvedFiles };
}

export function nextRequirementNumber(entries: readonly RequirementEntry[]): number {
    let maxNum = 0;
    for (const entry of entries) {
        const m = /^R(\d+)$/.exec(entry.id);
        if (m) {
            const num = parseInt(m[1], 10);
            if (num > maxNum) { maxNum = num; }
        }
    }
    return maxNum + 1;
}

export function appendConfirmedRequirement(options: {
    projectRoot: string;
    legacyFile?: string;
    files?: readonly string[];
    content: string;
    targetFile: string;
    funcName: string;
    date?: string;
}): { filePath: string; id: string; createdNewFile: boolean } {
    const { projectRoot, legacyFile, files, content, targetFile, funcName } = options;
    const date = options.date ?? new Date().toISOString().slice(0, 10);
    const { entries, resolvedFiles } = loadRequirementsFiles(legacyFile, files, projectRoot);
    const nextNum = nextRequirementNumber(entries);
    const id = `R${nextNum}`;
    let destPath: string;
    let createdNewFile = false;
    if (resolvedFiles.length > 0) {
        destPath = resolvedFiles[0];
    } else {
        destPath = path.join(projectRoot, 'requirements.md');
        createdNewFile = !fs.existsSync(destPath);
        if (createdNewFile) {
            fs.mkdirSync(path.dirname(destPath), { recursive: true });
            fs.writeFileSync(destPath, '# Requirements\n\n', 'utf8');
        }
    }
    const existing = fs.existsSync(destPath) ? fs.readFileSync(destPath, 'utf8') : '';
    const relTarget = displaySourceFile(targetFile, projectRoot);
    const cleaned = content.replace(/\r?\n/g, ' ').trim();
    const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
    const block = `${prefix}<!-- confirmed ${date} from ${relTarget}::${funcName} -->\n${id}: ${cleaned}\n`;
    fs.appendFileSync(destPath, block, 'utf8');
    return { filePath: destPath, id, createdNewFile };
}

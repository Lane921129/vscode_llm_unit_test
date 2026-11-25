import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);

test('PR #22 Stage 1: edgeVariants auto generates validated variant rows without model calls; off skips them', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-edge-variants-'));
    try {
        const project = path.join(directory, 'project');
        fs.mkdirSync(project);
        const file = path.join(project, 'text_ops.py');
        fs.writeFileSync(file, 'def echo(text):\n    return text.strip()\n', 'utf8');

        let modelCallsAuto = 0;
        const autoResult = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: file,
            funcName: 'echo',
            projectRoot: project,
            outputPath: path.join(directory, 'out-auto'),
            sessionDate: 'variants-auto',
            pythonExecutable: python,
            specOracle: 'off',
            qualityAnalyst: 'off',
            caseTableReview: 'off',
            edgeVariants: 'auto',
            runRows: false,
            log: () => undefined,
            requestModel: async () => {
                modelCallsAuto += 1;
                return JSON.stringify({ scenario: 'simple text', category: 'normal', args: "('ab',)", kwargs: '{}', mocks: '', requirement: '' });
            }
        });
        assert.equal(modelCallsAuto, 1, 'edge variants must not trigger additional model calls');
        const autoTable = readCaseTable(autoResult.directory);
        const variants = autoTable.rows.filter(row => row.origin === 'variant');
        assert.ok(variants.length > 0 && variants.length <= 16);
        assert.ok(variants.every(row => row.category === 'edge-variant' && row.parentRowId === 'C1' && !!row.operator && row.status === 'proposed'));

        const offResult = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: file,
            funcName: 'echo',
            projectRoot: project,
            outputPath: path.join(directory, 'out-off'),
            sessionDate: 'variants-off',
            pythonExecutable: python,
            specOracle: 'off',
            qualityAnalyst: 'off',
            caseTableReview: 'off',
            edgeVariants: 'off',
            runRows: false,
            log: () => undefined,
            requestModel: async () => JSON.stringify({ scenario: 'simple text', category: 'normal', args: "('ab',)", kwargs: '{}', mocks: '', requirement: '' })
        });
        const offTable = readCaseTable(offResult.directory);
        assert.equal(offTable.rows.length, 1);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

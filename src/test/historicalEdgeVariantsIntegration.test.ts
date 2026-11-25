import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { runSpawn } from '../utils/processRunner';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);

async function prepareHistoricalBugs(destDir: string): Promise<void> {
    const script = path.join(root, 'python_scripts', 'eval_seeded_bugs.py');
    const histDir = path.join(root, 'eval', 'historical_bugs');
    const res = await runSpawn(python, ['-B', script, 'prepare', '-o', destDir, '--bugs-dir', histDir], { timeout: 30000 });
    assert.equal(res.code, 0, `prepare failed: ${res.stderr}`);
}

test('PR #22 Stage 3: historical bugs hist_01, hist_04, hist_10 distinguish bug vs clean with real Python', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-edge-variants-'));
    try {
        const prepared = path.join(temp, 'prepared');
        await prepareHistoricalBugs(prepared);
        const cleanRoot = path.join(prepared, 'clean');
        const bugsRoot = path.join(prepared, 'bugs');

        // 1. hist_01: mac_address trailing newline (relation: different, basis in docstring)
        const hist01BugFile = path.join(bugsRoot, 'hist_01_mac_address_trailing_newline', 'validators_basic.py');
        const hist01CleanFile = path.join(cleanRoot, 'validators_basic.py');
        const macModel = async (_sys: string, user: string) => {
            if (user.includes('Write at most 8 lines')) {
                return '{"scenario":"valid mac","category":"normal","args":"(\'01:23:45:67:ab:CD\',)","kwargs":"{}","mocks":"","requirement":""}';
            }
            if (user.includes('According to the specification')) {
                if (user.includes('\\n')) {
                    return '{"relation":"different","basis":"Return whether or not given value is a valid MAC address."}';
                }
                return '{"relation":"unspecified","basis":""}';
            }
            return '{"expect":"return True","basis":"Return whether or not given value is a valid MAC address."}';
        };
        const h1Bug = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: hist01BugFile, funcName: 'mac_address', projectRoot: path.dirname(hist01BugFile),
            outputPath: path.join(temp, 'out_h1_bug'), sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {}, requestModel: macModel
        });
        const h1Clean = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: hist01CleanFile, funcName: 'mac_address', projectRoot: cleanRoot,
            outputPath: path.join(temp, 'out_h1_clean'), sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {}, requestModel: macModel
        });
        const h1BugTable = readCaseTable(h1Bug.directory);
        const h1CleanTable = readCaseTable(h1Clean.directory);
        const h1BugNewline = h1BugTable.rows.find(r => r.operator === 'str-trailing-newline');
        const h1CleanNewline = h1CleanTable.rows.find(r => r.operator === 'str-trailing-newline');
        assert.ok(h1BugNewline, 'hist_01 should generate str-trailing-newline variant');
        assert.equal(h1BugNewline!.oracleStatus, 'spec-mismatch');
        assert.equal(h1BugNewline!.oracleSource, 'relation');
        assert.equal(h1CleanNewline!.oracleStatus, 'spec-matched');

        // 2. hist_04: iban lowercase (relation: same, basis in docstring)
        const hist04BugFile = path.join(bugsRoot, 'hist_04_iban_lowercase_char_value', 'validators_basic.py');
        const ibanModel = async (_sys: string, user: string) => {
            if (user.includes('Write at most 8 lines')) {
                return '{"scenario":"valid iban","category":"normal","args":"(\'DE29100500001061045672\',)","kwargs":"{}","mocks":"","requirement":""}';
            }
            if (user.includes('According to the specification')) {
                if (user.includes('de29100500001061045672')) {
                    return '{"relation":"same","basis":"Return whether or not given value is a valid IBAN code."}';
                }
                return '{"relation":"unspecified","basis":""}';
            }
            return '{"expect":"return True","basis":"Return whether or not given value is a valid IBAN code."}';
        };
        const h4Bug = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: hist04BugFile, funcName: 'iban', projectRoot: path.dirname(hist04BugFile),
            outputPath: path.join(temp, 'out_h4_bug'), sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {}, requestModel: ibanModel
        });
        const h4Clean = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: hist01CleanFile, funcName: 'iban', projectRoot: cleanRoot,
            outputPath: path.join(temp, 'out_h4_clean'), sessionDate: '2026-11-24', pythonExecutable: python,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {}, requestModel: ibanModel
        });
        const h4BugLower = readCaseTable(h4Bug.directory).rows.find(r => (r.operator === 'str-lower' || r.operator === 'str-swapcase') && 'args' in r.call && r.call.args.includes('de29100500001061045672'));
        const h4CleanLower = readCaseTable(h4Clean.directory).rows.find(r => (r.operator === 'str-lower' || r.operator === 'str-swapcase') && 'args' in r.call && r.call.args.includes('de29100500001061045672'));
        assert.ok(h4BugLower, 'hist_04 should generate lowercase variant');
        assert.equal(h4BugLower!.oracleStatus, 'spec-mismatch');
        assert.equal(h4BugLower!.oracleSource, 'relation');
        assert.equal(h4CleanLower!.oracleStatus, 'spec-matched');

        // 3. hist_10: tob(None) -> TypeError on bug vs b'' on clean (with requirement spec)
        const hist10BugFile = path.join(bugsRoot, 'hist_10_tob_none_typeerror', 'bottle_utils.py');
        const hist10CleanFile = path.join(cleanRoot, 'bottle_utils.py');
        const hist10ReqFile = path.join(temp, 'tob_req.md');
        fs.writeFileSync(hist10ReqFile, 'R1: tob returns b\'\' when s is None.\n', 'utf8');
        const tobModel = async (_sys: string, user: string) => {
            if (user.includes('Write at most 8 lines')) {
                return '{"scenario":"normal string","category":"normal","args":"(\'hello\',)","kwargs":"{}","mocks":"","requirement":""}';
            }
            if (user.includes('According to the specification')) {
                return '{"relation":"unspecified","basis":""}';
            }
            return '{"expect":"return b\'hello\'","basis":"tob returns b\'\' when s is None."}';
        };
        const h10Bug = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: hist10BugFile, funcName: 'tob', projectRoot: path.dirname(hist10BugFile),
            outputPath: path.join(temp, 'out_h10_bug'), sessionDate: '2026-11-24', pythonExecutable: python,
            requirementsFile: hist10ReqFile,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {}, requestModel: tobModel
        });
        const h10Clean = await runCaseTablePipeline({ oracleRouting: 'all-rows',
            filePath: hist10CleanFile, funcName: 'tob', projectRoot: cleanRoot,
            outputPath: path.join(temp, 'out_h10_clean'), sessionDate: '2026-11-24', pythonExecutable: python,
            requirementsFile: hist10ReqFile,
            specOracle: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', edgeVariants: 'auto',
            log: () => {}, requestModel: tobModel
        });
        const h10BugNone = readCaseTable(h10Bug.directory).rows.find(r => r.operator === 'arg-none');
        const h10CleanNone = readCaseTable(h10Clean.directory).rows.find(r => r.operator === 'arg-none');
        assert.ok(h10BugNone, 'hist_10 should generate arg-none variant');
        assert.equal(h10BugNone!.actual?.kind, 'raise');
        assert.equal(h10BugNone!.actual?.value, 'TypeError');
        assert.equal(h10BugNone!.oracleStatus, 'needs-review');
        assert.equal(h10BugNone!.oracleSource, 'unexpected-exception');
        assert.equal(h10CleanNone!.actual?.kind, 'return');
        assert.equal(h10CleanNone!.actual?.value, "b''");
        assert.notEqual(h10CleanNone!.oracleStatus, 'needs-review');
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
});

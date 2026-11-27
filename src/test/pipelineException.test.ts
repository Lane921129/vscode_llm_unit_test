import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { pipelineException } from '../pipeline/caseTable/pipelineException';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';

test('exception excerpts retain class/message/frames, and redact before clipping', () => {
    const error = new TypeError('candidate failed for someone@example.test');
    error.stack = 'TypeError: candidate failed for someone@example.test\n' + Array.from({ length: 20 }, (_, i) => ` at step${i} (C:\\private\\code.js:4:2)`).join('\n');
    const safe = pipelineException(error);
    assert.equal(safe.errorClass, 'TypeError');
    assert.match(safe.message, /candidate failed for \[redacted-email\]/);
    assert.equal(safe.stack.length, 6);
    assert.ok(safe.stack[1].includes('step0'));
    assert.ok(!JSON.stringify(safe).includes('private'));
    assert.ok(!JSON.stringify(safe).includes('someone@'));
    const secret = 'fixture-sensitive-value-that-is-not-a-real-key';
    assert.ok(!JSON.stringify(pipelineException(new Error('x'.repeat(1400) + secret), [secret])).includes(secret));
    assert.equal(pipelineException('plain failure').errorClass, 'string');
    class SyntheticTimeoutError extends Error {}
    assert.equal(pipelineException(new SyntheticTimeoutError('time limit')).errorClass, 'SyntheticTimeoutError');
});

test('untyped v2 failures persist bounded redacted exceptions in the failure event and final report', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-exception-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'sample.py'); fs.writeFileSync(filePath, 'def sample():\n    return 1\n');
    let output: string | undefined;
    const failure = new RangeError('comparison failed for someone@example.test');
    await assert.rejects(runCaseTablePipeline({ filePath, projectRoot: directory, outputPath: path.join(directory, 'out'), sessionDate: 'error',
        funcName: 'sample', pythonExecutable: 'unused', specOracle: 'off', requestModel: async () => { throw new Error('No model calls expected.'); },
        onTargetDirectory: value => { output = value; }, log: () => undefined, runPythonTool: async () => { throw failure; } }), error => error === failure);
    const events = fs.readFileSync(path.join(output!, 'role_events.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const terminal = events.at(-1);
    assert.equal(terminal.status, 'failed');
    assert.equal(terminal.detail.reasonCode, 'v2-pipeline-error');
    assert.equal(terminal.detail.exception.errorClass, 'RangeError');
    assert.ok(terminal.detail.exception.stack.length > 0);
    const report = fs.readFileSync(path.join(output!, 'final_report.md'), 'utf8');
    assert.match(report, /Exception class: RangeError/);
    assert.match(report, /Exception stack/);
    assert.ok(!report.includes('someone@'));
    assert.ok(!JSON.stringify(events).includes('someone@'));
});

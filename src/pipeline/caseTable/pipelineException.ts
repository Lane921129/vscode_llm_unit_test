import { redactCredentialStrings } from '../artifactSafety';
import { safeLine } from '../../llm/modelOutputDiagnostics';

export interface PipelineException {
    errorClass: string;
    message: string;
    stack: string[];
}

export function safePipelineLines(text: string, knownSecrets: readonly string[] = []): string[] {
    return String(redactCredentialStrings(text, knownSecrets))
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
        .split(/\r?\n/).map(line => safeLine(line, knownSecrets));
}

/** Apply the existing credential/location rules before bounding excerpts.
 * User email is removed even when it was not supplied as a known secret.
 */
export function pipelineException(error: unknown, knownSecrets: readonly string[] = []): PipelineException {
    const clean = (text: string) => safePipelineLines(text, knownSecrets);
    const name = error instanceof Error ? (error.name === 'Error' ? error.constructor.name : error.name) : typeof error;
    return { errorClass: clean(name)[0].slice(0, 100),
        message: clean(error instanceof Error ? error.message : String(error)).join(' ').slice(0, 1000),
        stack: error instanceof Error && error.stack ? clean(error.stack).slice(0, 6).map(line => line.slice(0, 250)) : [] };
}

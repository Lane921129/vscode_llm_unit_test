"""Run source-bound alternatives in one guarded process with fresh row namespaces."""
import ast
import asyncio
from contextlib import ExitStack, redirect_stderr, redirect_stdout
import importlib.util
import inspect
import hashlib
import io
import json
import math
import os
from pathlib import Path
import sys
import time
from unittest import mock

from case_capture_runner import CaptureFailure, _literal, _resolve, build_patches, is_literal
from case_row_assertions import validate_setup
from runtime_policy import RuntimePolicyError, guarded_runtime
from sstub_candidates import _find_target_node

REQUEST_VERSION = 'sstub-differential-request-v1'
REPORT_VERSION = 'sstub-differential-v1'
DEFAULT_TIMEOUT_SECONDS = 2.0
NOISE_EXCEPTIONS = frozenset({'NameError', 'UnboundLocalError', 'SyntaxError', 'RecursionError'})
_SET_TRACE = sys.settrace


class CallDeadline(BaseException):
    """A timeout must not become an observed application exception."""


def _run_with_timeout(function, seconds):
    deadline = time.monotonic() + seconds
    previous = sys.gettrace()
    expired = False

    def check(frame, event, arg):
        nonlocal expired
        if time.monotonic() >= deadline:
            expired = True
            raise CallDeadline()
        return check

    try:
        _SET_TRACE(check)
        result = function()
        return ('timeout', None) if expired or time.monotonic() >= deadline else ('ok', result)
    except CallDeadline:
        return 'timeout', None
    except BaseException as error:
        return 'error', error
    finally:
        _SET_TRACE(previous)


def _load_candidate_module(module_name, source_code, file_path):
    spec = importlib.util.spec_from_file_location(module_name, file_path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    exec(compile(source_code, file_path, 'exec'), module.__dict__)
    return module


def _execute_row_on_module(module, target, row, dependencies, timeout_seconds, event_loop=None):
    def invoke():
        parts = target.split('.')
        owner = _resolve(module, '.'.join(parts[:-1])) if len(parts) > 1 else None
        static_kind = inspect.getattr_static(owner, parts[-1], None) if owner is not None else None
        namespace = {'target_module': module, 'mock': mock}
        if row.get('setup'):
            verdict = validate_setup({'setup': row['setup'], 'module': module.__name__, 'target': target})
            if not verdict['accepted']:
                raise CaptureFailure('setup-forbidden-mutation')
            exec(compile(row['setup'], '<case-row-setup>', 'exec'), namespace)
            args, kwargs = namespace.get('args', ()), namespace.get('kwargs', {})
        else:
            args = _literal(row.get('args', '()'), 'args-not-literal')
            kwargs = _literal(row.get('kwargs') or '{}', 'kwargs-not-literal')
            if not isinstance(args, tuple):
                args = (args,)
        if not isinstance(args, tuple) or not isinstance(kwargs, dict):
            raise CaptureFailure('setup-invalid')
        if owner is not None and inspect.isclass(owner) and not isinstance(static_kind, (staticmethod, classmethod)):
            if 'instance' not in namespace:
                raise CaptureFailure('instance-required')
            callable_target = getattr(namespace['instance'], parts[-1])
        else:
            callable_target = _resolve(module, target)
        with ExitStack() as stack:
            for parent, attribute, replacement, create in build_patches(module, row, dependencies):
                stack.enter_context(mock.patch.object(parent, attribute, replacement, create=create))
            result = callable_target(*args, **kwargs)
            if inspect.iscoroutine(result):
                if event_loop is None:
                    result.close()
                    raise CaptureFailure('async-runtime-unavailable')
                result = event_loop.run_until_complete(result)
            literal, text = is_literal(result)
            if not literal:
                raise CaptureFailure('return-not-literal')
            return {'kind': 'return', 'value': text}

    status, payload = _run_with_timeout(invoke, timeout_seconds)
    if status == 'timeout':
        return None
    if status == 'error':
        if isinstance(payload, (RuntimePolicyError, CaptureFailure)) or not isinstance(payload, Exception):
            return None
        name = type(payload).__name__
        return None if name in NOISE_EXCEPTIONS else {'kind': 'raise', 'value': name}
    return payload


def _body_only(source, candidate, target):
    """Reject changes to module setup, another target or the signature."""
    try:
        before, after = ast.parse(source), ast.parse(candidate)
        first, second = _find_target_node(before, target), _find_target_node(after, target)
        if first is None or second is None:
            return False
        compile(after, '<source-alternative>', 'exec')
        first.body, second.body = [], []
        return ast.dump(before, include_attributes=False) == ast.dump(after, include_attributes=False)
    except (SyntaxError, ValueError, RecursionError):
        return False


def run_differential(request):
    if not isinstance(request, dict) or request.get('version') != REQUEST_VERSION:
        return {'version': REPORT_VERSION, 'error': 'invalid-request'}
    file_path = os.path.abspath(request['file'])
    target, rows, candidates = request['target'], request.get('rows', []), request.get('candidates', [])
    timeout_seconds = float(request.get('timeoutSeconds', DEFAULT_TIMEOUT_SECONDS))
    if not math.isfinite(timeout_seconds) or not 0 < timeout_seconds <= 2 or len(candidates) > 1000 or len(rows) > 128:
        return {'version': REPORT_VERSION, 'error': 'invalid-limits'}
    source_bytes = Path(file_path).read_bytes()
    digest = hashlib.sha256(source_bytes).hexdigest()
    if request.get('sourceSha256', digest) != digest:
        return {'version': REPORT_VERSION, 'error': 'source-changed'}
    source = source_bytes.decode('utf-8')
    # Match case_capture_runner's identity and declared import precedence.
    # A different __name__ or helper lookup is not a candidate-caused change.
    module_name = Path(file_path).stem
    import_paths = request.get('importPaths', []) or [os.path.dirname(file_path)]
    dependencies = request.get('dependencies', [])
    merged, distinguishable, rejected = {}, set(), 0
    for order, candidate in enumerate(candidates):
        if not _body_only(source, candidate['source'], target):
            rejected += 1
            continue
        rank = int(candidate.get('rank', 999))
        for row in rows:
            if not row.get('actual'):
                continue
            previous_modules = dict(sys.modules)
            # Windows asyncio creates an internal socketpair. Prepare only this
            # runner-owned loop before the guard; application networking stays blocked.
            node = _find_target_node(ast.parse(candidate['source']), target)
            event_loop = asyncio.new_event_loop() if isinstance(node, ast.AsyncFunctionDef) else None
            try:
                def execute():
                    module = _load_candidate_module(module_name, candidate['source'], file_path)
                    return _execute_row_on_module(module, target, row, dependencies, timeout_seconds, event_loop)
                with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                    with guarded_runtime(import_paths=import_paths):
                        status, actual = _run_with_timeout(execute, timeout_seconds)
                if status != 'ok' or actual is None or actual == row['actual']:
                    continue
            except BaseException:
                continue
            finally:
                if event_loop is not None:
                    event_loop.close()
                for name in set(sys.modules) - previous_modules.keys():
                    sys.modules.pop(name, None)
                sys.modules.update(previous_modules)
            distinguishable.add(candidate['id'])
            key = (row['id'], actual['kind'], actual['value'])
            if key not in merged:
                merged[key] = {'rank': rank, 'order': order, 'candidateId': candidate['id'], 'rowId': row['id'],
                               'originalActual': row['actual'], 'candidateActual': actual,
                               'mergedCandidateIds': [candidate['id']]}
            else:
                entry = merged[key]
                entry['mergedCandidateIds'].append(candidate['id'])
                if (rank, order) < (entry['rank'], entry['order']):
                    entry.update(rank=rank, order=order, candidateId=candidate['id'])
    differences = [{key: value for key, value in entry.items() if key not in ('rank', 'order')}
                   for entry in sorted(merged.values(), key=lambda item: (item['rank'], item['order'], item['rowId']))]
    if Path(file_path).read_bytes() != source_bytes:
        return {'version': REPORT_VERSION, 'error': 'source-changed'}
    return {'version': REPORT_VERSION, 'sourceSha256': digest, 'distinguishableCandidates': len(distinguishable),
            'rejectedCandidates': rejected, 'differences': differences}


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        report = run_differential(json.loads(stdin.read()))
    except (ValueError, KeyError, TypeError, OSError):
        report = {'version': REPORT_VERSION, 'error': 'invalid-request'}
    stdout.write(json.dumps(report))
    return 1 if 'error' in report else 0


if __name__ == '__main__':
    sys.dont_write_bytecode = True
    sys.exit(main())

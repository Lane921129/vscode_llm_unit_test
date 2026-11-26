"""Capture one case-table row: patch its mocks, call the real target, record the outcome.

stdin:  {"version": "case-capture-request-v1", "file": ..., "target": "func" | "Class.method",
         "importPaths": [...], "dependencies": [{"name", "patch", "chain", "create"?}, ...],
         "row": {"id", "args", "kwargs", "setup"?, "mocks": [{"dependency", "behavior", "value"}]}}
stdout: {"version": "case-capture-v1", "id": ..., "status": "captured" | "capture-failed",
         "reason"?: ..., "actual"?: {"kind": "return" | "raise", "value": ...}, "exception"?: {...}}

One process per row, so module state never leaks between rows. The module is
imported and the target called inside runtime_policy.guarded_runtime, the same
external-operation guard the generated test runner uses. Mocks are patched where
the target looks them up (its module namespace), following the dependency
facts from case_table_facts.py; local call chains are configured on a MagicMock.
"""
import ast
import asyncio
import builtins
import importlib
import inspect
from itertools import islice
import json
import os
import sys
from contextlib import ExitStack, contextmanager
from unittest import mock

# Writing __pycache__ would be an external write under the guard (the runner is also launched with -B).
sys.dont_write_bytecode = True

REQUEST_VERSION = 'case-capture-request-v1'
REPORT_VERSION = 'case-capture-v1'


class CaptureFailure(Exception):
    def __init__(self, reason, detail=''):
        super().__init__(reason)
        self.reason = reason
        self.detail = detail


def _resolve(root, dotted):
    obj = root
    for part in dotted.split('.'):
        obj = getattr(obj, part)
    return obj


def resolve_exception(name, module):
    candidate = getattr(builtins, name, None) if '.' not in name else None
    if candidate is None:
        try:
            candidate = _resolve(module, name)
        except AttributeError:
            candidate = None
    if not (isinstance(candidate, type) and issubclass(candidate, BaseException)):
        raise CaptureFailure('mock-exception-unknown', name)
    return candidate


def exception_reference(exc_type, module):
    """How a generated test can name the exception class: builtin, or a path from the target module."""
    if getattr(builtins, exc_type.__name__, None) is exc_type:
        return {'kind': 'builtin', 'path': exc_type.__name__}
    namespace = vars(module)
    for key, value in namespace.items():
        if value is exc_type:
            return {'kind': 'module', 'path': key}
    for key, value in namespace.items():
        if inspect.ismodule(value) and getattr(value, exc_type.__name__, None) is exc_type:
            return {'kind': 'module', 'path': f'{key}.{exc_type.__name__}'}
    return None


def _eval_literal_node(node):
    if isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name):
            if node.func.id == 'bytearray' and len(node.args) == 1 and not node.keywords:
                inner = _eval_literal_node(node.args[0])
                if isinstance(inner, (bytes, bytearray, list, tuple)):
                    return bytearray(inner)
                raise ValueError('unsupported bytearray call')
            if node.func.id == 'iter' and len(node.args) == 1 and not node.keywords:
                if isinstance(node.args[0], (ast.List, ast.Tuple)):
                    return iter(_eval_literal_node(node.args[0]))
                raise ValueError('unsupported iter call')
            if node.func.id == 'float' and len(node.args) == 1 and not node.keywords:
                inner = _eval_literal_node(node.args[0])
                if isinstance(inner, str) and inner in ('nan', 'inf', '-inf'):
                    return float(inner)
                raise ValueError('unsupported float call')
            if node.func.id == 'set' and not node.args and not node.keywords:
                return set()
        raise ValueError('unsupported call in literal')
    if isinstance(node, ast.Tuple):
        return tuple(_eval_literal_node(elt) for elt in node.elts)
    if isinstance(node, ast.List):
        return [_eval_literal_node(elt) for elt in node.elts]
    if isinstance(node, ast.Set):
        return {_eval_literal_node(elt) for elt in node.elts}
    if isinstance(node, ast.Dict):
        return {_eval_literal_node(k): _eval_literal_node(v) for k, v in zip(node.keys, node.values) if k is not None}
    return ast.literal_eval(node)


def _literal(text, reason):
    try:
        return _eval_literal_node(ast.parse(str(text).strip(), mode='eval').body)
    except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
        raise CaptureFailure(reason, str(text)[:80])


def build_patches(module, row, dependencies, return_nodes=False):
    """Return patch bindings including the dependency name for row diagnostics."""
    by_name = {item['name']: item for item in dependencies}
    roots, direct = {}, set()
    recorded_nodes = []
    for entry in row.get('mocks', []):
        dependency = by_name.get(entry['dependency'])
        if dependency is None:
            raise CaptureFailure('unknown-dependency', entry['dependency'])
        root = dependency['patch']
        target_mock = roots.setdefault(root, (mock.MagicMock(), bool(dependency.get('create')), entry['dependency']))[0]
        chain = dependency.get('chain') or []
        try:
            if chain:
                if root in direct:
                    raise CaptureFailure('mock-conflict', root)
                node = target_mock
                for step in chain[:-1]:
                    node = node.return_value if step == '()' else getattr(node, step)
                node = node.return_value if chain[-1] == '()' else getattr(node, chain[-1])
            else:
                if root in direct:
                    raise CaptureFailure('mock-conflict', root)
                direct.add(root)
                node = target_mock
            if entry['behavior'] == 'raise':
                node.side_effect = resolve_exception(entry['value'], module)
            else:
                node.return_value = _literal(entry['value'], 'mock-value-not-literal')
        except (TypeError, AttributeError):
            raise CaptureFailure('patch-target-immutable', entry['dependency'])
        recorded_nodes.append((entry['dependency'], node))
    patches = []
    for root, (replacement, create, dependency_name) in roots.items():
        parts = root.split('.')
        try:
            parent = _resolve(module, '.'.join(parts[:-1])) if len(parts) > 1 else module
            if not create:
                getattr(parent, parts[-1])
        except AttributeError:
            raise CaptureFailure('patch-target-missing', root)
        patches.append((parent, parts[-1], replacement, create, dependency_name))
    if return_nodes:
        return patches, recorded_nodes
    return patches


@contextmanager
def row_patches(module, row, dependencies):
    """Apply mocks once; patch setup errors are row failures, not target outcomes."""
    patches, nodes = build_patches(module, row, dependencies, return_nodes=True)
    with ExitStack() as stack:
        for parent, attribute, replacement, create, dependency_name in patches:
            try:
                stack.enter_context(mock.patch.object(parent, attribute, replacement, create=create))
            except (TypeError, AttributeError):
                raise CaptureFailure('patch-target-immutable', dependency_name)
        yield nodes


def is_literal(value):
    import math
    if isinstance(value, float):
        if math.isnan(value):
            return True, "float('nan')"
        if math.isinf(value):
            return True, "float('inf')" if value > 0 else "float('-inf')"
    try:
        text = repr(value)
        return type(ast.literal_eval(text)) is type(value) and ast.literal_eval(text) == value, text
    except Exception:  # repr or comparison of arbitrary objects may raise anything
        return False, None


def materialize_generator(value):
    """Bound synchronous generator observation; never execute deferred cleanup outside the guard."""
    if not inspect.isgenerator(value):
        return value
    from runtime_policy import RuntimePolicyError
    too_long = False
    try:
        items = list(islice(value, 1001))
        too_long = len(items) > 1000
        if too_long:
            raise CaptureFailure('generator-too-long')
        return items
    finally:
        try:
            value.close()
        except RuntimePolicyError:
            raise
        except Exception:
            if not too_long:
                raise


def capture(request):
    if request.get('version') != REQUEST_VERSION:
        return {'version': REPORT_VERSION, 'error': 'invalid-request'}
    row = request['row']
    report = {'version': REPORT_VERSION, 'id': row.get('id')}
    file, target = request['file'], request['target']
    if row.get('setup'):
        from case_row_assertions import validate_setup
        verdict = validate_setup({'setup': row['setup'], 'module': os.path.splitext(os.path.basename(file))[0], 'target': target})
        if not verdict['accepted']:
            return {**report, 'status': 'capture-failed', 'reason': 'setup-forbidden-mutation'}
    import_paths = [path for path in request.get('importPaths', []) if isinstance(path, str)]
    from runtime_policy import RuntimePolicyError, guarded_runtime
    try:
        with guarded_runtime(import_paths=import_paths or [os.path.dirname(file)]):
            for path in reversed(import_paths or [os.path.dirname(file)]):
                if path not in sys.path:
                    sys.path.insert(0, path)
            try:
                module = importlib.import_module(os.path.splitext(os.path.basename(file))[0])
            except RuntimePolicyError:
                raise
            except Exception as failure:  # the target module itself fails to import
                raise CaptureFailure('module-import-failed', type(failure).__name__)
            parts = target.split('.')
            owner = _resolve(module, '.'.join(parts[:-1])) if len(parts) > 1 else None
            static_kind = inspect.getattr_static(owner, parts[-1], None) if owner is not None else None
            def _prepare_call():
                ns = {'target_module': module, 'mock': mock}
                if row.get('setup'):
                    try:
                        exec(compile(row['setup'], '<case-row-setup>', 'exec'), ns)
                    except RuntimePolicyError:
                        raise
                    except Exception as failure:
                        raise CaptureFailure('setup-failed', type(failure).__name__)
                    c_args = ns.get('args', ())
                    c_kwargs = ns.get('kwargs', {})
                    if not isinstance(c_args, tuple) or not isinstance(c_kwargs, dict):
                        raise CaptureFailure('setup-invalid', 'setup must define args (tuple) and kwargs (dict)')
                else:
                    c_args = _literal(row.get('args', '()'), 'args-not-literal')
                    c_kwargs = _literal(row.get('kwargs') or '{}', 'kwargs-not-literal')
                    if not isinstance(c_args, tuple):
                        c_args = (c_args,)
                if owner is not None and inspect.isclass(owner) and not isinstance(static_kind, (staticmethod, classmethod)):
                    inst = ns.get('instance')
                    if inst is None:
                        raise CaptureFailure('instance-required')
                    c_target = getattr(inst, parts[-1])
                else:
                    c_target = _resolve(module, target)
                return c_target, c_args, c_kwargs

            def _snapshot_args(c_args, c_kwargs):
                snaps = []
                for idx, val in enumerate(c_args):
                    try:
                        snaps.append((f'arg{idx}', repr(val)[:200]))
                    except Exception:
                        snaps.append((f'arg{idx}', f'<{type(val).__name__}>'))
                for key, val in c_kwargs.items():
                    try:
                        snaps.append((str(key), repr(val)[:200]))
                    except Exception:
                        snaps.append((str(key), f'<{type(val).__name__}>'))
                return snaps

            def _invoke_once(c_target, c_args, c_kwargs):
                with row_patches(module, row, request.get('dependencies', [])) as mock_nodes:
                    materialized = None
                    try:
                        res = c_target(*c_args, **c_kwargs)
                        if inspect.iscoroutine(res):
                            res = asyncio.run(res)
                        if inspect.isgenerator(res):
                            materialized = 'list'
                            res = materialize_generator(res)
                    except (RuntimePolicyError, CaptureFailure):
                        raise
                    except Exception as failure:  # the observed outcome of the real target
                        exc_type = type(failure)
                        return {
                            'actual': {'kind': 'raise', 'value': exc_type.__name__},
                            'exception': {
                                'name': exc_type.__name__,
                                'mro': [cls.__name__ for cls in exc_type.__mro__ if cls is not object],
                                'reference': exception_reference(exc_type, module)
                            },
                            'mock_nodes': mock_nodes,
                            **({'materialized': materialized} if materialized else {}),
                        }
                lit, text = is_literal(res)
                if not lit:
                    if type(res).__name__ == 'ValidationError':
                        return {'actual': {'kind': 'return', 'value': repr(res)}, 'mock_nodes': mock_nodes}
                    raise CaptureFailure('return-not-literal', type(res).__name__)
                return {'actual': {'kind': 'return', 'value': text}, 'mock_nodes': mock_nodes,
                        **({'materialized': materialized} if materialized else {})}

            call_checks_enabled = bool(request.get('callChecks', False))
            callable_target, args, kwargs = _prepare_call()
            before_snaps = _snapshot_args(args, kwargs) if call_checks_enabled else []
            first = _invoke_once(callable_target, args, kwargs)
            report.update(status='captured', actual=first['actual'])
            if first.get('materialized'):
                report['materialized'] = first['materialized']
            if 'exception' in first:
                report['exception'] = first['exception']

            if call_checks_enabled:
                after_snaps = _snapshot_args(args, kwargs)
                mutations = []
                for (name, b_repr), (_, a_repr) in zip(before_snaps, after_snaps):
                    if b_repr != a_repr:
                        mutations.append({'param': name, 'before': b_repr, 'after': a_repr})
                if mutations:
                    report['argumentMutation'] = mutations

                mock_calls = []
                for dep_name, m_node in first['mock_nodes']:
                    calls_repr = []
                    for c in m_node.call_args_list[:3]:
                        try:
                            calls_repr.append(repr((c.args, c.kwargs))[:200])
                        except Exception:
                            calls_repr.append('<unrepresentable>')
                    mock_calls.append({'dependency': dep_name, 'count': int(m_node.call_count), 'calls': calls_repr})
                if mock_calls:
                    report['mockCalls'] = mock_calls

                try:
                    callable_target2, args2, kwargs2 = _prepare_call()
                    second = _invoke_once(callable_target2, args2, kwargs2)
                    if second['actual'] != first['actual']:
                        report['repeatCall'] = {'first': first['actual'], 'second': second['actual']}
                except (CaptureFailure, RuntimePolicyError):
                    pass

            return report
    except CaptureFailure as failure:
        report.update(status='capture-failed', reason=failure.reason)
        if failure.detail:
            report['detail'] = failure.detail
        return report
    except RuntimePolicyError:
        report.update(status='capture-failed', reason='isolation-blocked')
        return report


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        request = json.loads(stdin.read())
        report = capture(request)
    except (ValueError, KeyError, TypeError):
        report = {'version': REPORT_VERSION, 'error': 'invalid-request'}
    stdout.write(json.dumps(report, ensure_ascii=False))
    return 1 if 'error' in report else 0


if __name__ == '__main__':
    sys.exit(main())

"""Execute specification-only references; this protocol never accepts target source or outcomes."""
import ast
import builtins
from contextlib import redirect_stderr, redirect_stdout
import importlib
import io
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from case_capture_runner import CaptureFailure, is_literal, materialize_generator
from runtime_policy import RuntimePolicyError, guarded_runtime

VERSION = 'spec-reference-v1'
REQUEST_VERSION = 'spec-reference-request-v1'
MODULE_MEMBERS = {
    'math': None,
    're': 'compile search match fullmatch findall finditer sub subn split escape ASCII IGNORECASE MULTILINE DOTALL VERBOSE',
    'decimal': 'Decimal Context localcontext getcontext setcontext ROUND_DOWN ROUND_UP ROUND_FLOOR ROUND_CEILING ROUND_HALF_UP ROUND_HALF_DOWN ROUND_HALF_EVEN InvalidOperation DivisionByZero Overflow',
    'fractions': 'Fraction',
    'datetime': 'date datetime time timedelta timezone tzinfo',
    'string': 'ascii_letters ascii_lowercase ascii_uppercase digits hexdigits octdigits punctuation whitespace printable capwords Template',
    'itertools': None,
    'functools': 'reduce partial cmp_to_key lru_cache cache',
    'collections': 'Counter defaultdict deque OrderedDict ChainMap',
}
BANNED = frozenset(('open eval exec compile __import__ globals locals vars getattr setattr delattr dir type '
    'input breakpoint help exit quit os sys subprocess builtins importlib inspect ctypes pickle marshal').split())
PRIVATE_ATTRIBUTES = frozenset(('gi_frame gi_code cr_frame cr_code ag_frame ag_code f_globals f_locals f_builtins tb_frame format format_map').split())
FORBIDDEN_MODULE_ATTRIBUTES = frozenset(('os sys subprocess builtins importlib inspect ctypes pickle marshal').split())
BUILTINS = ('abs all any bin bool bytearray bytes callable chr complex dict divmod enumerate filter float format frozenset '
    'hash hex int isinstance issubclass iter len list map max min next oct ord pow range repr reversed round set slice sorted str sum tuple zip '
    'Exception ArithmeticError AssertionError AttributeError IndexError KeyError LookupError NotImplementedError OverflowError '
    'RuntimeError StopIteration TypeError ValueError ZeroDivisionError').split()


class SpecSilent(Exception):
    pass


class ComputationModule:
    def __init__(self, members):
        self._members = members

    def __getattr__(self, name):
        if name in self._members:
            return self._members[name]
        raise RuntimePolicyError('reference-member-forbidden')


def validate_code(code, parameters=None):
    if not isinstance(code, str) or not code.strip() or len(code) > 40000:
        return {'valid': False, 'reason': 'code-invalid'}
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError):
        return {'valid': False, 'reason': 'syntax-error'}
    nodes = list(ast.walk(tree))
    if len(nodes) > 5000:
        return {'valid': False, 'reason': 'ast-too-large'}
    references = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'reference']
    if len(references) != 1:
        return {'valid': False, 'reason': 'reference-required'}
    for node in tree.body:
        if not isinstance(node, (ast.Import, ast.ImportFrom, ast.FunctionDef)) and not (
                isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str)):
            return {'valid': False, 'reason': 'module-statement-forbidden'}
    for node in nodes:
        if isinstance(node, (ast.AsyncFunctionDef, ast.Await, ast.ClassDef, ast.Global, ast.Nonlocal)):
            return {'valid': False, 'reason': 'syntax-forbidden'}
        if isinstance(node, ast.FunctionDef) and node.decorator_list:
            return {'valid': False, 'reason': 'decorator-forbidden'}
        if isinstance(node, ast.Name) and (node.id in BANNED or node.id.startswith('__') or
                (node.id == 'SpecSilent' and not isinstance(node.ctx, ast.Load))):
            return {'valid': False, 'reason': 'name-forbidden'}
        if isinstance(node, ast.arg) and (node.arg.startswith('__') or node.arg in BANNED or node.arg == 'SpecSilent'):
            return {'valid': False, 'reason': 'parameter-forbidden'}
        if isinstance(node, ast.FunctionDef) and (node.name.startswith('__') or node.name in BANNED or node.name == 'SpecSilent'):
            return {'valid': False, 'reason': 'binding-forbidden'}
        if isinstance(node, ast.ExceptHandler) and node.name and (node.name.startswith('__') or node.name in BANNED or node.name == 'SpecSilent'):
            return {'valid': False, 'reason': 'binding-forbidden'}
        if isinstance(node, ast.Attribute) and (node.attr.startswith('_') or node.attr in PRIVATE_ATTRIBUTES
                or node.attr in FORBIDDEN_MODULE_ATTRIBUTES or isinstance(node.ctx, (ast.Store, ast.Del))):
            return {'valid': False, 'reason': 'attribute-forbidden'}
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            if isinstance(node, ast.ImportFrom) and (node.level or node.module not in MODULE_MEMBERS):
                return {'valid': False, 'reason': 'import-forbidden'}
            for alias in node.names:
                if alias.asname and (alias.asname.startswith('_') or alias.asname in BANNED or alias.asname == 'SpecSilent'):
                    return {'valid': False, 'reason': 'import-binding-forbidden'}
                if isinstance(node, ast.Import):
                    if alias.name not in MODULE_MEMBERS:
                        return {'valid': False, 'reason': 'import-forbidden'}
                elif alias.name == '*' or alias.name.startswith('_') or (
                        MODULE_MEMBERS[node.module] is not None and alias.name not in MODULE_MEMBERS[node.module].split()):
                    return {'valid': False, 'reason': 'import-member-forbidden'}
    if parameters is not None:
        contract = parameter_contract(parameters)
        if 'error' in contract:
            return {'valid': False, 'reason': 'parameter-contract-invalid'}
        expected = ast.parse('def ' + contract['signature'] + ':\n    pass\n').body[0].args
        actual = references[0].args
        # Annotations are not executable specification inputs.
        for argument in [*actual.posonlyargs, *actual.args, *actual.kwonlyargs, *([actual.vararg] if actual.vararg else []), *([actual.kwarg] if actual.kwarg else [])]:
            if argument.annotation is not None:
                return {'valid': False, 'reason': 'annotation-forbidden'}
        if references[0].returns is not None or ast.dump(expected, include_attributes=False) != ast.dump(actual, include_attributes=False):
            return {'valid': False, 'reason': 'signature-mismatch'}
    try:
        compile(tree, '<spec-reference>', 'exec')
    except (SyntaxError, ValueError, TypeError, RecursionError):
        return {'valid': False, 'reason': 'syntax-error'}
    return {'valid': True}


def parameter_contract(parameters, method_kind='module'):
    if not isinstance(parameters, list) or len(parameters) > 128:
        return {'error': 'invalid-parameters'}
    parameters = parameters[1:] if method_kind == 'class' else parameters
    parts, defaults, unknown = [], [], []
    for index, param in enumerate(parameters):
        name, kind = param.get('name'), param.get('kind')
        if not isinstance(name, str) or not name.isidentifier() or name.startswith('__') or name in BANNED or name == 'SpecSilent':
            return {'error': 'invalid-parameters'}
        if kind not in ('positional_only', 'positional_or_keyword', 'var_positional', 'keyword_only', 'var_keyword'):
            return {'error': 'invalid-parameters'}
        if kind == 'keyword_only' and not any(item.startswith('*') for item in parts):
            parts.append('*')
        text = ('*' if kind == 'var_positional' else '**' if kind == 'var_keyword' else '') + name
        default = param.get('default')
        rendered = None
        if default is not None:
            try:
                literal = ast.literal_eval(default)
                # Shared literal serializer rejects non-assertable values.
                valid, rendered = is_literal(literal)
                if not valid:
                    raise ValueError()
            except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
                rendered = 'None'
                unknown.append(name)
            text += '=' + rendered
        defaults.append({'name': name, 'value': 'unknown (nonliteral)' if name in unknown else rendered})
        parts.append(text)
        if kind == 'positional_only' and (index + 1 == len(parameters) or parameters[index + 1]['kind'] != 'positional_only'):
            parts.append('/')
    signature = 'reference(' + ', '.join(parts) + ')'
    try:
        ast.parse('def ' + signature + ':\n    pass\n')
    except (SyntaxError, ValueError):
        return {'error': 'invalid-parameters'}
    return {'signature': signature, 'defaults': defaults, 'unknownDefaults': unknown, 'parameters': parameters}


def _facades():
    result = {}
    for name, members in MODULE_MEMBERS.items():
        module = importlib.import_module(name)
        names = members.split() if members is not None else [key for key in dir(module) if not key.startswith('_')]
        result[name] = ComputationModule({key: getattr(module, key) for key in names})
    return result


def execute_worker(request):
    code, row = request['code'], request['row']
    validation = validate_code(code, request.get('parameters'))
    if not validation['valid']:
        return {'status': 'error', 'reason': validation['reason']}
    try:
        try:
            args, kwargs = ast.literal_eval(row.get('args') or '()'), ast.literal_eval(row.get('kwargs') or '{}')
        except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
            return {'status': 'error', 'reason': 'inputs-not-literal'}
        if not isinstance(args, tuple) or not isinstance(kwargs, dict):
            return {'status': 'error', 'reason': 'inputs-not-literal'}
        contract = parameter_contract(request['parameters']) if request.get('parameters') is not None else None
        if contract:
            names = [param['name'] for param in contract['parameters'] if param['kind'] in ('positional_only', 'positional_or_keyword')]
            supplied = set(names[:len(args)]) | kwargs.keys()
            if any(name not in supplied for name in contract['unknownDefaults']):
                return {'status': 'silent', 'reason': 'unknown-default'}
        facades = _facades()
        def safe_import(name, globals=None, locals=None, fromlist=(), level=0):
            if level or name not in facades or any(item.startswith('_') or item == '*' for item in (fromlist or ())):
                raise RuntimePolicyError('reference-import-forbidden')
            return facades[name]
        safe = {name: getattr(builtins, name) for name in BUILTINS}
        safe['__import__'] = safe_import
        namespace = {'__builtins__': safe, 'SpecSilent': SpecSilent}
        compiled = compile(code, '<spec-reference>', 'exec')
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            with guarded_runtime(import_paths=[]):
                exec(compiled, namespace)
                result = materialize_generator(namespace['reference'](*args, **kwargs))
                literal, text = is_literal(result)
        return {'status': 'return', 'value': text} if literal else {'status': 'error', 'reason': 'return-not-literal'}
    except SpecSilent:
        return {'status': 'silent'}
    except (RuntimePolicyError, CaptureFailure, NameError, ImportError, SyntaxError, RecursionError, MemoryError) as error:
        return {'status': 'error', 'reason': type(error).__name__}
    except Exception as error:
        return {'status': 'raise', 'value': type(error).__name__}


def run_batch(request, *, now=None):
    if request.get('version') != REQUEST_VERSION:
        return {'version': VERSION, 'error': 'invalid-request'}
    operation = request.get('operation', 'execute')
    if operation == 'contract':
        return {'version': VERSION, **parameter_contract(request.get('parameters'), request.get('methodKind', 'module'))}
    if operation == 'validate':
        return {'version': VERSION, **validate_code(request.get('code'), request.get('parameters'))}
    if operation != 'execute':
        return {'version': VERSION, 'error': 'invalid-operation'}
    samples, rows = request.get('samples', []), request.get('rows', [])
    phase = request.get('phaseTimeoutSeconds', 110)
    if not isinstance(phase, (int, float)) or isinstance(phase, bool) or not math.isfinite(phase) or not 0 < phase <= 120 or len(samples) > 5 or len(rows) > 128:
        return {'version': VERSION, 'error': 'invalid-limits'}
    clock = now or time.monotonic
    started = clock()
    deadline, results, validations = started + phase, [], []
    parameters = request.get('parameters')
    for sample in samples:
        validations.append({'index': sample['index'], **validate_code(sample.get('code'), parameters)})
    environment = {key: value for key, value in os.environ.items() if key.upper() in ('SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP')}
    environment.update(PYTHONIOENCODING='utf-8', PYTHONUTF8='1')
    with tempfile.TemporaryDirectory(prefix='spec-reference-') as cwd:
        for row in rows:
            outcomes = []
            for sample, validation in zip(samples, validations):
                remaining = deadline - clock()
                outcome = {'status': 'error', 'reason': 'phase-timeout'}
                if not validation['valid']:
                    outcome = {'status': 'error', 'reason': validation['reason']}
                elif remaining > 0:
                    # Each row/sample has its own interpreter and fresh globals.
                    try:
                        run = subprocess.run([sys.executable, '-E', '-S', '-B', '-X', 'utf8', str(Path(__file__).resolve()), '--worker'],
                            input=json.dumps({'code': sample['code'], 'row': {'args': row.get('args'), 'kwargs': row.get('kwargs')},
                                'parameters': parameters}), text=True, encoding='utf-8', capture_output=True,
                            timeout=min(2, remaining), cwd=cwd, env=environment)
                        outcome = json.loads(run.stdout) if run.returncode == 0 else {'status': 'error', 'reason': 'worker-failed'}
                        if not isinstance(outcome, dict) or outcome.get('status') not in ('return', 'raise', 'silent', 'error'):
                            outcome = {'status': 'error', 'reason': 'worker-malformed'}
                    except subprocess.TimeoutExpired:
                        outcome = {'status': 'error', 'reason': 'row-timeout' if remaining >= 2 else 'phase-timeout'}
                    except (ValueError, OSError):
                        outcome = {'status': 'error', 'reason': 'worker-failed'}
                outcomes.append({'sample': sample['index'], **outcome})
            results.append({'rowId': row['id'], 'results': outcomes})
    return {'version': VERSION, 'validations': validations, 'rows': results,
            'execution': {'status': 'partial' if clock() >= deadline else 'complete',
                'elapsedSeconds': clock() - started, 'phaseTimeoutSeconds': phase}}


def main():
    try:
        request = json.loads(sys.stdin.read())
        result = execute_worker(request) if sys.argv[1:] == ['--worker'] else run_batch(request)
    except (ValueError, TypeError, KeyError, OSError, RecursionError):
        result = {'version': VERSION, 'error': 'invalid-request'}
    sys.stdout.write(json.dumps(result))
    return 1 if 'error' in result else 0


if __name__ == '__main__':
    sys.dont_write_bytecode = True
    sys.exit(main())

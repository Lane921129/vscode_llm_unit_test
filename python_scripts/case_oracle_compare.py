"""Compare spec predictions with each other and with the captured outcome (architecture 3.3).

stdin:  {"actual": {"kind", "value"}, "actualMro": [...], "predictions": [{"kind", "value"}, ...]}
stdout: {"parsed": bool, "consistent": bool, "matchesActual": bool, "actualLiteral": bool}

Return values are compared after ast.literal_eval: floats with
math.isclose(rel_tol=1e-9, abs_tol=1e-12), tuples/lists/dicts/sets recursively.
Exceptions compare by class name, accepting any class in the actual MRO;
messages are never compared.
"""
import ast
import json
import math
import sys
from decimal import Decimal, InvalidOperation

_MISSING = object()


def representation_only(expected, actual):
    """Weak mismatch policy only; never changes the ordinary oracle equality."""
    if not isinstance(expected, dict) or not isinstance(actual, dict):
        raise ValueError('invalid outcome')
    if expected.get('kind') != 'return' or actual.get('kind') != 'return':
        return False
    def parse(text):
        try:
            return ast.literal_eval(text)
        except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
            return text
    left, right = parse(expected['value']), parse(actual['value'])
    if left == right:
        return False
    if str(left) == str(right):
        return True
    for number, text in ((left, right), (right, left)):
        if type(number) in (int, float) and isinstance(text, str):
            try:
                if Decimal(str(number)) == Decimal(text):
                    return True
            except (InvalidOperation, ValueError):
                pass
        if type(number) is complex and isinstance(text, str):
            try:
                if number == complex(text):
                    return True
            except ValueError:
                pass
    return False


def _parse_validation_error(text):
    try:
        node = ast.parse(text.strip(), mode='eval').body
    except (ValueError, SyntaxError, TypeError):
        return _MISSING
    if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'ValidationError'):
        return _MISSING
    func_name = None
    args_val = _MISSING
    for kw in node.keywords:
        if kw.arg == 'func' and isinstance(kw.value, ast.Name):
            func_name = kw.value.id
        elif kw.arg == 'args':
            try:
                args_val = ast.literal_eval(kw.value)
            except (ValueError, SyntaxError, TypeError):
                return _MISSING
    if func_name is None and len(node.args) >= 1 and isinstance(node.args[0], ast.Name):
        func_name = node.args[0].id
    if args_val is _MISSING and len(node.args) >= 2:
        try:
            args_val = ast.literal_eval(node.args[1])
        except (ValueError, SyntaxError, TypeError):
            return _MISSING
    if func_name is None or args_val is _MISSING:
        return _MISSING
    return ('__validation_error__', func_name, args_val)


def literal(text):
    stripped = text.strip()
    if stripped == "float('nan')" or stripped == 'float("nan")':
        return float('nan')
    if stripped == "float('inf')" or stripped == 'float("inf")':
        return float('inf')
    if stripped == "float('-inf')" or stripped == 'float("-inf")':
        return float('-inf')
    try:
        return ast.literal_eval(text)
    except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
        return _parse_validation_error(text)


def same_value(left, right):
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right
    if isinstance(left, float) and isinstance(right, float) and math.isnan(left) and math.isnan(right):
        return True
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return math.isclose(left, right, rel_tol=1e-9, abs_tol=1e-12)
    if isinstance(left, (list, tuple)) and isinstance(right, (list, tuple)):
        return type(left) is type(right) and len(left) == len(right) and all(map(same_value, left, right))
    if isinstance(left, dict) and isinstance(right, dict):
        return left.keys() == right.keys() and all(same_value(left[key], right[key]) for key in left)
    return type(left) is type(right) and left == right


def exception_name(text):
    return text.split('.')[-1]


def same_outcome(left, right):
    if left['kind'] != right['kind']:
        return False
    if left['kind'] == 'raise':
        return exception_name(left['value']) == exception_name(right['value'])
    return same_value(literal(left['value']), literal(right['value']))


def compare(request):
    predictions = request.get('predictions') or []
    actual = request['actual']
    parsed = bool(predictions) and all(p['kind'] == 'raise' or literal(p['value']) is not _MISSING for p in predictions)
    actual_literal = actual['kind'] == 'raise' or literal(actual['value']) is not _MISSING
    consistent = parsed and all(same_outcome(predictions[0], other) for other in predictions[1:])
    if not consistent or not actual_literal:
        matches = False
    elif predictions[0]['kind'] == 'raise':
        mro = request.get('actualMro') or [exception_name(actual['value'])]
        matches = actual['kind'] == 'raise' and exception_name(predictions[0]['value']) in mro
    else:
        matches = same_outcome(predictions[0], actual)
    return {'parsed': parsed, 'consistent': consistent, 'matchesActual': matches, 'actualLiteral': actual_literal}


def reference_consensus(request):
    """Reuse capture equality and PR28 representation rules; no second evaluator."""
    results, actual = request['results'], request['actual']
    if len(results) < 2 or any(result.get('status') not in ('return', 'raise') for result in results):
        return {'classification': 'spec-ambiguous', 'representationOnly': False}
    outcomes = [{'kind': result['status'], 'value': result['value']} for result in results]
    representation = False
    def equal(left, right, mro=None):
        nonlocal representation
        ordinary = compare({'actual': right, 'actualMro': mro, 'predictions': [left]})
        if ordinary['parsed'] and ordinary['actualLiteral'] and ordinary['matchesActual']:
            return True
        weak = representation_only(left, right)
        representation |= weak
        return weak
    if any(not equal(left, right) for index, left in enumerate(outcomes) for right in outcomes[index + 1:]):
        return {'classification': 'spec-ambiguous', 'representationOnly': representation}
    matches = all(equal(outcome, actual, request.get('actualMro')) for outcome in outcomes)
    return {'classification': 'spec-matched' if matches else 'escalate',
        'representationOnly': representation, 'expected': outcomes[0]}


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        request = json.loads(stdin.read())
        operation = request.get('operation')
        if operation == 'representation-only':
            report = {'representationOnly': representation_only(request['expected'], request['actual'])}
        elif operation == 'reference-consensus':
            report = {'rows': [{'rowId': row['rowId'], **reference_consensus(row)} for row in request['rows']]}
        else:
            report = compare(request)
    except (ValueError, KeyError, TypeError):
        report = {'error': 'invalid-request'}
    stdout.write(json.dumps(report))
    return 1 if 'error' in report else 0


if __name__ == '__main__':
    sys.exit(main())

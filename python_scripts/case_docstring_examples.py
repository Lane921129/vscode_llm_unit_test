"""Extract executable docstring examples (doctest & Examples sections) into case rows.

stdin:  {"version": "case-docstring-examples-request-v1", "target": str, "docstring": str}
stdout: {"version": "case-docstring-examples-v1", "examples": [...]}
"""
import ast
import doctest
import json
import re
import sys

from case_variants import _eval_ast_node as _eval_literal_node

REQUEST_VERSION = 'case-docstring-examples-request-v1'
RESPONSE_VERSION = 'case-docstring-examples-v1'
_ARROW_OR_EQ = re.compile(r'^\s*(.+?)\s*(?:->|==)\s*(.+?)\s*$')
_EXC_NAME = re.compile(r'^([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)(?::|$)')


def _matches_target(func_node, target_name):
    short_name = target_name.split('.')[-1]
    if isinstance(func_node, ast.Name):
        return func_node.id == short_name
    if isinstance(func_node, ast.Attribute):
        return func_node.attr == short_name
    return False


def _parse_call(expr_text, target_name):
    try:
        node = ast.parse(expr_text.strip(), mode='eval').body
    except (ValueError, SyntaxError, TypeError):
        return None
    if not isinstance(node, ast.Call) or not _matches_target(node.func, target_name):
        return None
    if any(isinstance(arg, ast.Starred) for arg in node.args):
        return None
    if any(kw.arg is None for kw in node.keywords):
        return None
    try:
        pos_args = tuple(_eval_literal_node(arg) for arg in node.args)
        kw_args = {kw.arg: _eval_literal_node(kw.value) for kw in node.keywords}
    except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
        return None
    return repr(pos_args), repr(kw_args)


def _is_validation_error_call(want_text):
    try:
        node = ast.parse(want_text.strip(), mode='eval').body
    except (ValueError, SyntaxError, TypeError):
        return False
    return isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'ValidationError'


def _parse_expected(want_text, exc_msg=None):
    if exc_msg:
        last_line = exc_msg.strip().splitlines()[-1].strip() if exc_msg.strip() else ''
        match = _EXC_NAME.match(last_line)
        if match:
            return {'kind': 'raise', 'value': match.group(1).split('.')[-1]}
        return None
    cleaned = (want_text or '').strip()
    if not cleaned:
        return None
    try:
        val = _eval_literal_node(ast.parse(cleaned, mode='eval').body)
        return {'kind': 'return', 'value': repr(val)}
    except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
        if _is_validation_error_call(cleaned):
            return {'kind': 'return', 'value': cleaned}
        return None


def _extract_examples_section_lines(docstring):
    """Extract `call -> expected` or `call == expected` lines inside an Examples section."""
    lines = docstring.splitlines()
    in_examples = False
    section_indent = 0
    results = []
    for line in lines:
        stripped = line.strip()
        indent = len(line) - len(line.lstrip())
        if re.match(r'^(?:Examples?|範例)\s*:?\s*$', stripped, re.IGNORECASE):
            in_examples = True
            section_indent = indent
            continue
        if in_examples:
            if stripped and indent <= section_indent and not stripped.startswith('>>>'):
                if re.match(r'^[A-Za-z_][A-Za-z0-9_ ]*:\s*$', stripped):
                    in_examples = False
                    continue
            if not stripped or stripped.startswith('>>>') or stripped.startswith('#'):
                continue
            m = _ARROW_OR_EQ.match(stripped)
            if m:
                results.append((m.group(1), m.group(2), None))
    return results


def extract_docstring_examples(target_name, docstring):
    if not docstring or not target_name:
        return []
    raw_items = []
    try:
        examples = doctest.DocTestParser().get_examples(docstring)
    except ValueError:
        examples = []
    for ex in examples:
        raw_items.append((ex.source, ex.want, ex.exc_msg))
    raw_items.extend(_extract_examples_section_lines(docstring))

    seen = set()
    extracted = []
    for idx, (source_text, want_text, exc_msg) in enumerate(raw_items, start=1):
        parsed_call = _parse_call(source_text, target_name)
        if not parsed_call:
            continue
        expected = _parse_expected(want_text, exc_msg)
        if not expected:
            continue
        args_repr, kwargs_repr = parsed_call
        key = (args_repr, kwargs_repr)
        if key in seen:
            continue
        seen.add(key)
        is_error = expected['kind'] == 'raise' or expected['value'].startswith('ValidationError(')
        extracted.append({
            'scenario': f'docstring example #{idx}',
            'category': 'error' if is_error else 'normal',
            'args': args_repr,
            'kwargs': kwargs_repr,
            'expected': expected,
        })
    return extracted


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        request = json.loads(stdin.read())
        if request.get('version') != REQUEST_VERSION:
            raise ValueError('invalid version')
        examples = extract_docstring_examples(request.get('target', ''), request.get('docstring') or '')
        report = {'version': RESPONSE_VERSION, 'examples': examples}
        code = 0
    except (ValueError, KeyError, TypeError) as exc:
        report = {'version': RESPONSE_VERSION, 'error': str(exc)}
        code = 1
    stdout.write(json.dumps(report))
    return code


if __name__ == '__main__':
    sys.exit(main())

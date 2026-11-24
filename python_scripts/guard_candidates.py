"""General missing-if-guard candidate generator (PR #24 Section 3.6, O01).

Outputs `sstub-candidates-v1` format with `patternId: "missing-if-guard"`.
For up to the first 4 parameters of the target function, inserts one guard statement
immediately after any docstring using 6 general templates, capped at 12 candidates.
Candidates that fail `compile()` are skipped.
"""
import ast
import json
import sys

REQUEST_VERSION = 'sstub-candidates-request-v1'
REPORT_VERSION = 'sstub-candidates-v1'
DEFAULT_LIMIT = 12
MAX_PARAMS = 4

GUARD_TEMPLATES = (
    ('none-return-none', 'if {p} is None: return None'),
    ('none-raise-typeerror', 'if {p} is None: raise TypeError'),
    ('none-raise-valueerror', 'if {p} is None: raise ValueError'),
    ('falsy-return-none', 'if not {p}: return None'),
    ('falsy-raise-valueerror', 'if not {p}: raise ValueError'),
    ('falsy-return-param', 'if not {p}: return {p}'),
)


def _find_target_node(tree, target):
    parts = target.split('.')
    if len(parts) == 1:
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == parts[0]:
                return node
        return None
    cls_name, method_name = parts[0], parts[-1]
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name == cls_name:
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name == method_name:
                    return item
    return None


def _has_docstring(fn_node):
    if not fn_node.body:
        return False
    first = fn_node.body[0]
    return isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(first.value.value, str)


def _insert_position_and_indent(source_lines, fn_node):
    """Return (0-based line index to insert before, indentation string)."""
    body = fn_node.body
    if not body:
        return None, None
    has_doc = _has_docstring(fn_node)
    if has_doc:
        doc_node = body[0]
        insert_idx = getattr(doc_node, 'end_lineno', doc_node.lineno)
        ref_node = body[1] if len(body) > 1 else doc_node
    else:
        insert_idx = body[0].lineno - 1
        ref_node = body[0]
    ref_line = source_lines[ref_node.lineno - 1]
    indent = ref_line[:len(ref_line) - len(ref_line.lstrip(' \t'))]
    return insert_idx, indent


def generate_guard_candidates(source, target, limit=DEFAULT_LIMIT):
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []
    fn_node = _find_target_node(tree, target)
    if fn_node is None:
        return []
    all_params = [a.arg for a in list(fn_node.args.posonlyargs) + list(fn_node.args.args) + list(fn_node.args.kwonlyargs)]
    is_method = '.' in target
    params = [p for p in all_params if not (is_method and p in ('self', 'cls'))][:MAX_PARAMS]
    if not params:
        return []

    source_lines = source.splitlines(keepends=True)
    insert_idx, indent = _insert_position_and_indent(source_lines, fn_node)
    if insert_idx is None:
        return []

    candidates = []
    for param in params:
        for tpl_id, tpl in GUARD_TEMPLATES:
            if len(candidates) >= limit:
                break
            stmt = tpl.format(p=param)
            line_text = f'{indent}{stmt}\n'
            new_lines = source_lines[:insert_idx] + [line_text] + source_lines[insert_idx:]
            mutated_source = ''.join(new_lines)
            try:
                compile(mutated_source, '<guard-candidate>', 'exec')
            except SyntaxError:
                continue
            candidates.append({
                'id': f'G{len(candidates) + 1}',
                'patternId': 'missing-if-guard',
                'catalogId': 'O01',
                'template': tpl_id,
                'param': param,
                'line': insert_idx + 1,
                'inserted': stmt,
                'source': mutated_source,
            })
        if len(candidates) >= limit:
            break
    return candidates


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        req = json.loads(stdin.read())
        limit = req.get('limit', DEFAULT_LIMIT)
        if not isinstance(limit, int) or limit < 0:
            raise ValueError('invalid-limit')
        candidates = generate_guard_candidates(req.get('source', ''), req.get('target', ''), limit=limit)
        report = {'version': REPORT_VERSION, 'candidates': candidates}
        code = 0
    except (ValueError, KeyError, TypeError) as exc:
        report = {'version': REPORT_VERSION, 'error': str(exc)}
        code = 1
    stdout.write(json.dumps(report))
    return code


if __name__ == '__main__':
    sys.exit(main())

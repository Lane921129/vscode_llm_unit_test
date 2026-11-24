"""Programmatic edge-variant generator for v2 case-table rows (PR #22).

Reads one JSON request on stdin and writes one JSON report on stdout:

    request: {"version": "case-variants-request-v1",
              "rows": [{"id": "C1", "status": "proposed", "args": "(...)", "kwargs": "{...}", "mocks": [...]}, ...],
              "facts": {"parameters": [...], "branches": [...]},
              "firstIndex": 2, "limit": 16}
    report:  {"version": "case-variants-v1",
              "variants": [{"id": "C2", "origin": "variant", "parentRowId": "C1",
                            "operator": "...", "scenario": "...", "category": "edge-variant",
                            "args": "...", "kwargs": "...", "mocks": [...]}, ...]}

Generates boundary/edge inputs mechanically from literal row arguments and static facts
without calling any LLM. Needs-setup rows are skipped; duplicates against existing rows
or earlier variants are dropped; at most `limit` (default 16) variants are selected by
operator priority while rotating across parameters.
"""
import ast
import json
import sys

REQUEST_VERSION = 'case-variants-request-v1'
REPORT_VERSION = 'case-variants-v1'
DEFAULT_LIMIT = 16
MAX_SCENARIO_LENGTH = 80

# Ordered from highest to lowest priority.
OPERATOR_PRIORITY = (
    'str-trailing-newline',
    'str-empty',
    'str-non-ascii-casefold',
    'str-mixed-separator',
    'str-swapcase',
    'str-lower',
    'str-upper',
    'str-whitespace-wrap',
    'bytes-to-bytearray',
    'arg-none',
    'kwarg-explicit-default',
    'kwarg-flip-bool',
    'num-branch-minus-one',
    'num-branch-exact',
    'num-branch-plus-one',
    'num-zero',
    'num-minus-one',
)
_OPERATOR_RANK = {op: idx for idx, op in enumerate(OPERATOR_PRIORITY)}

_SEPARATORS = (':', '-', ',', ';', '/', '.')
_SEPARATOR_REPLACEMENT = {
    ':': '-',
    '-': ':',
    ',': ';',
    ';': ',',
    '/': '-',
    '.': '/',
}
_CASEFOLD_SUBS = (
    ('s', '\u017f'),  # LATIN SMALL LETTER LONG S
    ('S', '\u017f'),
    ('k', '\u212a'),  # KELVIN SIGN
    ('K', '\u212a'),
)


class RequestError(Exception):
    pass


def safe_eval_literal(text):
    """Evaluate Python literal text, also allowing bytearray(b'...') / bytearray([...])."""
    node = ast.parse(text.strip(), mode='eval').body
    return _eval_ast_node(node)


def _eval_ast_node(node):
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'bytearray':
        if len(node.args) == 1 and not node.keywords:
            inner = _eval_ast_node(node.args[0])
            if isinstance(inner, (bytes, bytearray, list, tuple)):
                return bytearray(inner)
        raise ValueError('unsupported bytearray call')
    if isinstance(node, ast.Tuple):
        return tuple(_eval_ast_node(elt) for elt in node.elts)
    if isinstance(node, ast.List):
        return [_eval_ast_node(elt) for elt in node.elts]
    if isinstance(node, ast.Set):
        return {_eval_ast_node(elt) for elt in node.elts}
    if isinstance(node, ast.Dict):
        return {_eval_ast_node(k): _eval_ast_node(v) for k, v in zip(node.keys, node.values) if k is not None}
    return ast.literal_eval(node)


def format_literal(value):
    """Format a Python value back to literal source accepted by safe_eval_literal and Python."""
    if isinstance(value, bytearray):
        return f'bytearray({repr(bytes(value))})'
    if isinstance(value, tuple):
        if len(value) == 0:
            return '()'
        if len(value) == 1:
            return f'({format_literal(value[0])},)'
        return '(' + ', '.join(format_literal(v) for v in value) + ')'
    if isinstance(value, dict):
        items = [f'{format_literal(k)}: {format_literal(v)}' for k, v in value.items()]
        return '{' + ', '.join(items) + '}'
    return repr(value)


def _canonical_key(value):
    """Type-preserving canonical key for deduplicating call arguments."""
    if isinstance(value, bool):
        return ('bool', value)
    if isinstance(value, int):
        return ('int', value)
    if isinstance(value, float):
        return ('float', repr(value))
    if isinstance(value, bytearray):
        return ('bytearray', bytes(value))
    if isinstance(value, bytes):
        return ('bytes', value)
    if isinstance(value, str):
        return ('str', value)
    if isinstance(value, tuple):
        return ('tuple', tuple(_canonical_key(v) for v in value))
    if isinstance(value, list):
        return ('list', tuple(_canonical_key(v) for v in value))
    if isinstance(value, dict):
        return ('dict', tuple(sorted((_canonical_key(k), _canonical_key(v)) for k, v in value.items())))
    return (type(value).__qualname__, repr(value))


def _call_signature(args_tuple, kwargs_dict):
    return (_canonical_key(args_tuple), _canonical_key(kwargs_dict))


def _extract_branch_constants(branches):
    constants = []
    seen = set()
    for branch in branches or []:
        cond = branch.get('condition') if isinstance(branch, dict) else None
        if not isinstance(cond, str) or not cond.strip():
            continue
        try:
            tree = ast.parse(cond, mode='eval')
        except SyntaxError:
            continue
        for node in ast.walk(tree):
            val = None
            if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub) and isinstance(node.operand, ast.Constant):
                if isinstance(node.operand.value, (int, float)) and not isinstance(node.operand.value, bool):
                    val = -node.operand.value
            elif isinstance(node, ast.Constant):
                if isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
                    val = node.value
            if val is not None:
                key = _canonical_key(val)
                if key not in seen:
                    seen.add(key)
                    constants.append(val)
    return constants


def _string_mutations(val):
    out = []
    if not val.endswith('\n'):
        out.append(('str-trailing-newline', val + '\n'))
    if val != '':
        out.append(('str-empty', ''))
    for ch, repl in _CASEFOLD_SUBS:
        idx = val.find(ch)
        if idx != -1:
            out.append(('str-non-ascii-casefold', val[:idx] + repl + val[idx + 1:]))
            break
    for sep in _SEPARATORS:
        idx = val.find(sep)
        if idx != -1:
            repl = _SEPARATOR_REPLACEMENT[sep]
            out.append(('str-mixed-separator', val[:idx] + repl + val[idx + 1:]))
            break
    swapped = val.swapcase()
    if swapped != val:
        out.append(('str-swapcase', swapped))
    lowered = val.lower()
    if lowered != val:
        out.append(('str-lower', lowered))
    uppered = val.upper()
    if uppered != val:
        out.append(('str-upper', uppered))
    wrapped = f' {val} '
    if wrapped != val and (not val.startswith(' ') or not val.endswith(' ')):
        out.append(('str-whitespace-wrap', wrapped))
    return out


def _number_mutations(val, branch_constants, annotation=None):
    out = []
    is_float = isinstance(val, float) or (isinstance(annotation, str) and 'float' in annotation.lower())
    for c in branch_constants:
        if isinstance(c, float) or is_float:
            delta = (abs(float(c)) if c != 0 else 1.0) * 1e-9
            out.append(('num-branch-minus-one', float(c) - delta))
            out.append(('num-branch-exact', float(c) if isinstance(c, float) or is_float else c))
            out.append(('num-branch-plus-one', float(c) + delta))
        else:
            out.append(('num-branch-minus-one', c - 1))
            out.append(('num-branch-exact', c))
            out.append(('num-branch-plus-one', c + 1))
    out.append(('num-zero', 0.0 if isinstance(val, float) else 0))
    out.append(('num-minus-one', -1.0 if isinstance(val, float) else -1))
    return [(op, v) for op, v in out if _canonical_key(v) != _canonical_key(val)]


def _value_mutations(val, branch_constants, annotation=None):
    out = []
    if isinstance(val, str):
        out.extend(_string_mutations(val))
    elif isinstance(val, bytes):
        out.append(('bytes-to-bytearray', bytearray(val)))
    elif isinstance(val, bool):
        out.append(('kwarg-flip-bool', not val))
    elif isinstance(val, (int, float)):
        out.extend(_number_mutations(val, branch_constants, annotation))
    if val is not None:
        out.append(('arg-none', None))
    return out


def _param_info_for_positional(parameters, index):
    positional = [p for p in parameters if p.get('kind') in ('positional_only', 'positional_or_keyword')]
    if 0 <= index < len(positional):
        return positional[index]
    return None


def _param_info_by_name(parameters, name):
    for p in parameters:
        if p.get('name') == name:
            return p
    return None


def _scenario_text(parent_id, operator, param_label):
    text = f'{parent_id} {operator} ({param_label})'
    if len(text) <= MAX_SCENARIO_LENGTH:
        return text
    short = f'{parent_id} {operator}'
    return short[:MAX_SCENARIO_LENGTH]


def generate_variants(request):
    if not isinstance(request, dict) or request.get('version') != REQUEST_VERSION:
        raise RequestError('invalid-request-version')
    rows = request.get('rows')
    facts = request.get('facts')
    if not isinstance(rows, list) or not isinstance(facts, dict):
        raise RequestError('invalid-request-fields')

    first_index = request.get('firstIndex', 1)
    if not isinstance(first_index, int) or first_index < 1:
        raise RequestError('invalid-first-index')
    limit = request.get('limit', DEFAULT_LIMIT)
    if not isinstance(limit, int) or limit < 0:
        raise RequestError('invalid-limit')

    parameters = facts.get('parameters') or []
    branches = facts.get('branches') or []
    branch_constants = _extract_branch_constants(branches)

    seen_calls = set()
    parsed_parents = []
    for parent_idx, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        if 'needsSetup' in row or not isinstance(row.get('args'), str):
            continue
        try:
            args_val = safe_eval_literal(row['args'])
            if not isinstance(args_val, tuple):
                args_val = (args_val,)
            kwargs_val = safe_eval_literal(row.get('kwargs', '{}'))
            if not isinstance(kwargs_val, dict):
                continue
        except (ValueError, SyntaxError, TypeError):
            continue
        seen_calls.add(_call_signature(args_val, kwargs_val))
        if row.get('status') == 'proposed':
            parsed_parents.append((parent_idx, row, args_val, kwargs_val))

    if limit == 0 or not parsed_parents:
        return {'version': REPORT_VERSION, 'variants': []}

    # Collect candidates grouped by parameter key for round-robin selection.
    by_param = {}
    param_order = []

    def add_candidate(param_key, parent_idx, parent_row, operator, new_args, new_kwargs, param_label):
        sig = _call_signature(new_args, new_kwargs)
        if sig in seen_calls:
            return
        seen_calls.add(sig)
        rank = _OPERATOR_RANK.get(operator, len(OPERATOR_PRIORITY))
        entry = (
            rank,
            parent_idx,
            {
                'origin': 'variant',
                'parentRowId': parent_row['id'],
                'operator': operator,
                'scenario': _scenario_text(parent_row['id'], operator, param_label),
                'category': 'edge-variant',
                'args': format_literal(new_args),
                'kwargs': format_literal(new_kwargs),
                'mocks': list(parent_row.get('mocks') or []),
            },
        )
        if param_key not in by_param:
            by_param[param_key] = []
            param_order.append(param_key)
        by_param[param_key].append(entry)

    for parent_idx, row, args_val, kwargs_val in parsed_parents:
        # 1. Mutate positional arguments
        for pos_idx, val in enumerate(args_val):
            p_info = _param_info_for_positional(parameters, pos_idx)
            p_name = p_info['name'] if p_info else f'arg{pos_idx}'
            annotation = p_info.get('annotation') if p_info else None
            param_key = f'pos:{pos_idx}'
            for op, new_val in _value_mutations(val, branch_constants, annotation):
                new_args = args_val[:pos_idx] + (new_val,) + args_val[pos_idx + 1:]
                add_candidate(param_key, parent_idx, row, op, new_args, dict(kwargs_val), p_name)

        # 2. Mutate existing keyword arguments
        for kw_name, val in kwargs_val.items():
            p_info = _param_info_by_name(parameters, kw_name)
            annotation = p_info.get('annotation') if p_info else None
            param_key = f'kw:{kw_name}'
            for op, new_val in _value_mutations(val, branch_constants, annotation):
                new_kwargs = dict(kwargs_val)
                new_kwargs[kw_name] = new_val
                add_candidate(param_key, parent_idx, row, op, args_val, new_kwargs, kw_name)

        # 3. Default-valued parameters: explicit default & boolean flip
        for p_idx, p_info in enumerate(parameters):
            p_name = p_info.get('name')
            default_src = p_info.get('default')
            kind = p_info.get('kind')
            if not p_name or default_src is None:
                continue
            if kind == 'positional_only':
                continue
            # Check if parameter is already supplied via positional or keyword
            pos_index = None
            if kind == 'positional_or_keyword':
                pos_params = [p for p in parameters if p.get('kind') in ('positional_only', 'positional_or_keyword')]
                for i, pp in enumerate(pos_params):
                    if pp.get('name') == p_name:
                        pos_index = i
                        break
            already_positional = pos_index is not None and pos_index < len(args_val)
            already_keyword = p_name in kwargs_val
            try:
                default_val = safe_eval_literal(default_src)
            except (ValueError, SyntaxError, TypeError):
                continue

            param_key = f'kw:{p_name}'
            if not already_positional and not already_keyword:
                new_kwargs = dict(kwargs_val)
                new_kwargs[p_name] = default_val
                add_candidate(param_key, parent_idx, row, 'kwarg-explicit-default', args_val, new_kwargs, p_name)
                if isinstance(default_val, bool):
                    flipped_kwargs = dict(kwargs_val)
                    flipped_kwargs[p_name] = not default_val
                    add_candidate(param_key, parent_idx, row, 'kwarg-flip-bool', args_val, flipped_kwargs, p_name)

    # Sort each parameter's candidates by (operator priority rank, parent_idx)
    for param_key in param_order:
        by_param[param_key].sort(key=lambda item: (item[0], item[1]))

    # Order parameter queues by their best candidate's priority rank, then original discovery order
    param_order.sort(key=lambda pk: (by_param[pk][0][0], by_param[pk][0][1]))

    # Round-robin across parameters, always picking the highest-priority remaining candidate for each parameter
    selected = []
    indices = {pk: 0 for pk in param_order}
    while len(selected) < limit:
        progressed = False
        for pk in param_order:
            idx = indices[pk]
            if idx < len(by_param[pk]):
                selected.append(by_param[pk][idx][2])
                indices[pk] = idx + 1
                progressed = True
                if len(selected) >= limit:
                    break
        if not progressed:
            break

    variants = []
    for offset, item in enumerate(selected):
        variants.append({
            'id': f'C{first_index + offset}',
            **item,
        })
    return {'version': REPORT_VERSION, 'variants': variants}


def main():
    try:
        request = json.load(sys.stdin)
        report = generate_variants(request)
    except RequestError as failure:
        json.dump({'version': REPORT_VERSION, 'error': str(failure)}, sys.stdout)
        sys.exit(1)
    except json.JSONDecodeError as failure:
        json.dump({'version': REPORT_VERSION, 'error': f'invalid-json: {failure.msg}'}, sys.stdout)
        sys.exit(1)
    json.dump(report, sys.stdout)


if __name__ == '__main__':
    main()

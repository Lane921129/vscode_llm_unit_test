"""SStuB single-statement candidate generator for a Python target function (PR #23 Section 3.1).

Reads JSON on stdin:
    {"version": "sstub-candidates-request-v1", "file": "<path>", "target": "func" | "Class.method", "limit": 60}
    (also accepts "source" directly instead of "file" for in-memory/unit tests)

Writes JSON on stdout:
    {"version": "sstub-candidates-v1", "candidates": [
        {"id": "P1", "patternId": "...", "rank": 1, "transform": "...", "line": 12,
         "before": "...", "after": "...", "source": "..."}
    ]}

Implements all 20 TSSB-3M / PySStuBs single-statement patterns bidirectionally using only
generic scope, module, and builtin API sources.
"""
import ast
import copy
import json
import io
import tokenize
import hashlib
import math
import sys
from pathlib import Path

REQUEST_VERSION = 'sstub-candidates-request-v1'
REPORT_VERSION = 'sstub-candidates-v1'
DEFAULT_LIMIT = 200

PATTERN_RANKS = {
    'change-identifier-used': 1,
    'change-binary-operand': 2,
    'same-function-more-args': 3,
    'wrong-function-name': 4,
    'add-function-around-expression': 5,
    'change-attribute-used': 6,
    'change-numeric-literal': 7,
    'more-specific-if': 8,
    'add-method-call': 9,
    'add-elements-to-iterable': 10,
    'same-function-less-args': 11,
    'change-boolean-literal': 12,
    'add-attribute-access': 13,
    'change-binary-operator': 14,
    'same-function-wrong-caller': 15,
    'less-specific-if': 16,
    'change-keyword-argument-used': 17,
    'change-unary-operator': 18,
    'same-function-swap-args': 19,
    'change-constant-type': 20,
}

WRAPPER_BUILTINS = ('int', 'str', 'float', 'bool', 'tuple', 'list', 'set', 'sorted', 'abs', 'len', 'round')

_ANTONYM_PAIRS = (
    ('min', 'max'),
    ('any', 'all'),
    ('lower', 'upper'),
    ('lstrip', 'rstrip'),
    ('startswith', 'endswith'),
    ('find', 'rfind'),
    ('index', 'rindex'),
    ('keys', 'values'),
    ('append', 'extend'),
    ('floor', 'ceil'),
    ('remove', 'discard'),
    ('True', 'False'),
)
ANTONYM_MAP = {}
for _a, _b in _ANTONYM_PAIRS:
    ANTONYM_MAP[_a] = _b
    ANTONYM_MAP[_b] = _a

BUILTIN_TYPE_APIS = tuple(sorted({
    name
    for cls in (str, bytes, list, dict, set, tuple, int, float)
    for name in dir(cls)
    if not name.startswith('_')
}))
STR_METHODS = frozenset(name for name in dir(str) if not name.startswith('_'))

_COMPARE_SWAPS = {
    ast.Lt: (ast.LtE, ast.Gt),
    ast.LtE: (ast.Lt, ast.GtE),
    ast.Gt: (ast.GtE, ast.Lt),
    ast.GtE: (ast.Gt, ast.LtE),
    ast.Eq: (ast.NotEq,),
    ast.NotEq: (ast.Eq,),
    ast.Is: (ast.IsNot,),
    ast.IsNot: (ast.Is,),
    ast.In: (ast.NotIn,),
    ast.NotIn: (ast.In,),
}

_ARITH_SWAPS = {
    ast.Add: (ast.Sub,),
    ast.Sub: (ast.Add,),
    ast.Mult: (ast.Div, ast.FloorDiv),
    ast.Div: (ast.FloorDiv, ast.Mult),
    ast.FloorDiv: (ast.Div, ast.Mod),
    ast.Mod: (ast.FloorDiv,),
    ast.Pow: (ast.Mult,),
    ast.BitAnd: (ast.BitOr, ast.BitXor),
    ast.BitOr: (ast.BitAnd, ast.BitXor),
    ast.BitXor: (ast.BitAnd, ast.BitOr),
    ast.LShift: (ast.RShift,),
    ast.RShift: (ast.LShift,),
}

_NON_COMMUTATIVE_BINOPS = (ast.Sub, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)


def damerau_levenshtein(a, b):
    """Unrestricted Damerau-Levenshtein distance, including transpositions."""
    la, lb = len(a), len(b)
    maximum = la + lb
    matrix = [[0] * (lb + 2) for _ in range(la + 2)]
    matrix[0][0] = maximum
    for i in range(la + 1):
        matrix[i + 1][0], matrix[i + 1][1] = maximum, i
    for j in range(lb + 1):
        matrix[0][j + 1], matrix[1][j + 1] = maximum, j
    last = {}
    for i in range(1, la + 1):
        match_column = 0
        for j in range(1, lb + 1):
            previous_row, previous_column = last.get(b[j - 1], 0), match_column
            cost = int(a[i - 1] != b[j - 1])
            if not cost:
                match_column = j
            matrix[i + 1][j + 1] = min(
                matrix[i][j] + cost, matrix[i + 1][j] + 1, matrix[i][j + 1] + 1,
                matrix[previous_row][previous_column] + i - previous_row + j - previous_column - 1)
        last[a[i - 1]] = i
    return matrix[la + 1][lb + 1]


def _find_target_node(tree, target):
    parts = target.split('.')
    if len(parts) not in (1, 2):
        return None
    if len(parts) == 1:
        matches = [node for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == parts[0]]
        return matches[0] if len(matches) == 1 else None
    cls_name, method_name = parts[0], parts[-1]
    classes = [node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == cls_name]
    if len(classes) != 1:
        return None
    matches = [item for item in classes[0].body if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name == method_name]
    return matches[0] if len(matches) == 1 else None


def _collect_scope_info(tree, fn_node, is_method):
    params = [
        a.arg for a in list(fn_node.args.posonlyargs) + list(fn_node.args.args) + list(fn_node.args.kwonlyargs)
        if not (is_method and a.arg in ('self', 'cls'))
    ]
    if fn_node.args.vararg:
        params.append(fn_node.args.vararg.arg)
    if fn_node.args.kwarg:
        params.append(fn_node.args.kwarg.arg)

    local_names = list(params)
    seen_local = set(local_names)
    constants = []
    seen_const = set()
    obj_attrs = {}
    str_params = set()

    for stmt in _walk_statements(fn_node.body):
      if _is_docstring_stmt(fn_node, stmt):
        continue
      for _, node in _iter_expr_paths(stmt):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            if node.id not in seen_local:
                seen_local.add(node.id)
                local_names.append(node.id)
        elif isinstance(node, ast.Constant):
            if not isinstance(node.value, bool) and isinstance(node.value, (int, float, str, bytes)):
                key = (type(node.value).__name__, repr(node.value))
                if key not in seen_const:
                    seen_const.add(key)
                    constants.append(node.value)
        elif isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
            obj_attrs.setdefault(node.value.id, set()).add(node.attr)
            if node.value.id in params and node.attr in STR_METHODS:
                str_params.add(node.value.id)

    module_names = set()
    sibling_calls = {}
    module_keywords = set()
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            module_names.add(node.name)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                module_names.add(alias.asname or alias.name.split('.')[0])
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name != '*':
                    module_names.add(alias.asname or alias.name)
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            cname = None
            if isinstance(node.func, ast.Name):
                cname = ast.dump(node.func, include_attributes=False)
            elif isinstance(node.func, ast.Attribute):
                cname = ast.dump(node.func, include_attributes=False)
            if cname:
                sibling_calls.setdefault(cname, []).append(node)
            for kw in node.keywords:
                if kw.arg:
                    module_keywords.add(kw.arg)

    return {
        'params': params,
        'local_names': local_names,
        'constants': constants,
        'obj_attrs': {k: sorted(v) for k, v in obj_attrs.items()},
        'str_params': sorted(str_params),
        'module_names': sorted(module_names),
        'sibling_calls': sibling_calls,
        'module_keywords': sorted(module_keywords),
    }


def _replace_stmt_in_source(source_lines, stmt, new_stmt):
    start_idx = stmt.lineno - 1
    end_idx = getattr(stmt, 'end_lineno', stmt.lineno)
    orig_chunk = ''.join(source_lines[start_idx:end_idx])
    first_line = source_lines[start_idx]
    indent = first_line[:len(first_line) - len(first_line.lstrip(' \t'))]
    unparsed_lines = ast.unparse(new_stmt).splitlines()
    mutated_chunk = ''.join(f'{indent}{ln}\n' for ln in unparsed_lines)
    new_source = ''.join(source_lines[:start_idx]) + mutated_chunk + ''.join(source_lines[end_idx:])
    before_line = orig_chunk.splitlines()[0].strip() if orig_chunk.splitlines() else ''
    after_line = unparsed_lines[0].strip() if unparsed_lines else ''
    return new_source, before_line, after_line


def _is_docstring_stmt(fn_node, stmt):
    return (
        fn_node.body
        and stmt is fn_node.body[0]
        and isinstance(stmt, ast.Expr)
        and isinstance(stmt.value, ast.Constant)
        and isinstance(stmt.value.value, str)
    )


def _walk_statements(stmts):
    for stmt in stmts:
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            continue
        yield stmt
        for attr in ('body', 'orelse', 'finalbody'):
            sub = getattr(stmt, attr, None)
            if isinstance(sub, list):
                yield from _walk_statements(sub)
        if isinstance(stmt, ast.Try):
            for handler in stmt.handlers:
                yield from _walk_statements(handler.body)


def _iter_expr_paths(node, path=()):
    """Yield (path, subnode) for every expression node inside a statement, skipping nested defs."""
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        return
    yield path, node
    for field, value in ast.iter_fields(node):
        if field in ('body', 'orelse', 'finalbody', 'handlers') and isinstance(node, ast.stmt):
            continue
        if isinstance(value, ast.AST):
            yield from _iter_expr_paths(value, path + (field,))
        elif isinstance(value, list):
            for idx, item in enumerate(value):
                if isinstance(item, ast.AST):
                    yield from _iter_expr_paths(item, path + (field, idx))


def _set_at_path(root, path, new_node):
    cloned = copy.deepcopy(root)
    if not path:
        return new_node
    cur = cloned
    i = 0
    while i < len(path):
        step = path[i]
        if i == len(path) - 1:
            setattr(cur, step, new_node)
            return cloned
        nxt = path[i + 1]
        if isinstance(nxt, int):
            lst = getattr(cur, step)
            if i == len(path) - 2:
                lst[nxt] = new_node
                return cloned
            cur = lst[nxt]
            i += 2
        else:
            cur = getattr(cur, step)
            i += 1
    return cloned


def _mutations_for_node(node, path, stmt, scope):
    """Yield (pattern_id, transform_id, replacement_ast_node) for one AST node."""
    # 1. change-identifier-used (read Name not directly used as Call.func)
    if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
        is_call_func = len(path) >= 1 and path[-1] == 'func'
        if not is_call_func:
            close = [n for n in scope['local_names'] if n != node.id and damerau_levenshtein(node.id, n) <= 2]
            others = [p for p in scope['params'] if p != node.id and p not in close]
            for alt in (close + others)[:3]:
                t_id = 'replace-identifier-edit-distance' if alt in close else 'replace-identifier-param'
                yield ('change-identifier-used', t_id, ast.Name(id=alt, ctx=ast.Load()))

            # 9. add-method-call (reverse: add .strip() / .lower() on str-used param)
            if node.id in scope['str_params']:
                for method in ('strip', 'lower'):
                    yield ('add-method-call', 'add-str-method-call', ast.Call(
                        func=ast.Attribute(value=copy.deepcopy(node), attr=method, ctx=ast.Load()),
                        args=[], keywords=[]
                    ))

            # 13. add-attribute-access (reverse: wrap obj -> obj.attr for observed attr)
            for attr in scope['obj_attrs'].get(node.id, [])[:2]:
                yield ('add-attribute-access', 'wrap-attribute-access', ast.Attribute(
                    value=copy.deepcopy(node), attr=attr, ctx=ast.Load()
                ))

    # 2. change-binary-operand
    if isinstance(node, ast.BinOp):
        for side_field, side_node in (('left', node.left), ('right', node.right)):
            if isinstance(side_node, ast.Name):
                for alt in [n for n in scope['local_names'] if n != side_node.id][:2]:
                    mut = copy.deepcopy(node)
                    setattr(mut, side_field, ast.Name(id=alt, ctx=ast.Load()))
                    yield ('change-binary-operand', 'replace-binop-operand', mut)
            elif isinstance(side_node, ast.Constant) and isinstance(side_node.value, (int, float)) and not isinstance(side_node.value, bool):
                for c in [c for c in scope['constants'] if isinstance(c, (int, float)) and c != side_node.value][:2]:
                    mut = copy.deepcopy(node)
                    setattr(mut, side_field, ast.Constant(value=c))
                    yield ('change-binary-operand', 'replace-binop-operand', mut)

        # 14. change-binary-operator (arithmetic)
        for alt_op in _ARITH_SWAPS.get(type(node.op), ()):
            mut = copy.deepcopy(node)
            mut.op = alt_op()
            yield ('change-binary-operator', 'swap-arithmetic-op', mut)

        # 19. same-function-swap-args (non-commutative binop)
        if isinstance(node.op, _NON_COMMUTATIVE_BINOPS):
            mut = copy.deepcopy(node)
            mut.left, mut.right = mut.right, mut.left
            yield ('same-function-swap-args', 'swap-binop-operands', mut)

    if isinstance(node, ast.Compare) and len(node.ops) == len(node.comparators):
        # 2. change-binary-operand (compare)
        chained = len(node.ops) > 1
        for index, comp in enumerate(node.comparators):
            operands = [('comparators', index, comp)]
            if chained:
                operands.insert(0, ('left', None, node.left) if index == 0
                                else ('comparators', index - 1, node.comparators[index - 1]))
            for field, position, operand in operands:
                replacements = []
                if isinstance(operand, ast.Name):
                    replacements = [ast.Name(id=alt, ctx=ast.Load()) for alt in scope['local_names'] if alt != operand.id][:2]
                elif isinstance(operand, ast.Constant) and isinstance(operand.value, (int, float)) and not isinstance(operand.value, bool):
                    replacements = [ast.Constant(value=c) for c in scope['constants']
                                    if isinstance(c, (int, float)) and c != operand.value][:2]
                for replacement in replacements:
                    mut = copy.deepcopy(node)
                    if position is None:
                        mut.left = replacement
                    else:
                        mut.comparators[position] = replacement
                    if chained:
                        mut._sstub_operand_edit = (operand, replacement)
                    yield ('change-binary-operand', 'replace-compare-operand', mut)

            # 14. change-binary-operator (compare), one link at a time.
            for alt_op in _COMPARE_SWAPS.get(type(node.ops[index]), ()):
                mut = copy.deepcopy(node)
                mut.ops[index] = alt_op()
                if chained:
                    mut._sstub_operator_edit = (index, alt_op)
                yield ('change-binary-operator', 'swap-compare-op', mut)

        # 19. same-function-swap-args (compare operands)
        if len(node.ops) == 1 and isinstance(node.ops[0], (ast.Lt, ast.LtE, ast.Gt, ast.GtE)):
            mut = copy.deepcopy(node)
            mut.left, mut.comparators[0] = mut.comparators[0], mut.left
            yield ('same-function-swap-args', 'swap-binop-operands', mut)

    # Calls: patterns 3, 4, 5, 9, 11, 15, 17, 19
    if isinstance(node, ast.Call):
        # 4. wrong-function-name
        if isinstance(node.func, ast.Name):
            fname = node.func.id
            if fname in ANTONYM_MAP:
                mut = copy.deepcopy(node)
                mut.func = ast.Name(id=ANTONYM_MAP[fname], ctx=ast.Load())
                yield ('wrong-function-name', 'replace-call-name-antonym', mut)
            for alt in sorted(set(scope['module_names']) | set(BUILTIN_TYPE_APIS)):
                if alt != fname and damerau_levenshtein(fname, alt) <= 2:
                    mut = copy.deepcopy(node)
                    mut.func = ast.Name(id=alt, ctx=ast.Load())
                    yield ('wrong-function-name', 'replace-call-name-edit-distance', mut)
        elif isinstance(node.func, ast.Attribute):
            mname = node.func.attr
            if mname in ANTONYM_MAP:
                mut = copy.deepcopy(node)
                mut.func.attr = ANTONYM_MAP[mname]
                yield ('wrong-function-name', 'replace-call-name-antonym', mut)
            for alt in BUILTIN_TYPE_APIS:
                if alt != mname and damerau_levenshtein(mname, alt) <= 2:
                    mut = copy.deepcopy(node)
                    mut.func.attr = alt
                    yield ('wrong-function-name', 'replace-call-name-edit-distance', mut)
            # 9. add-method-call (unwrap trailing zero-arg method call)
            if not node.args and not node.keywords:
                yield ('add-method-call', 'remove-trailing-method-call', copy.deepcopy(node.func.value))
            # 15. same-function-wrong-caller
            if isinstance(node.func.value, ast.Name):
                recv = node.func.value.id
                close_r = [n for n in scope['local_names'] if n != recv
                           and (damerau_levenshtein(recv, n) <= 2 or ANTONYM_MAP.get(recv) == n)]
                for alt_r in close_r[:2]:
                    mut = copy.deepcopy(node)
                    mut.func.value = ast.Name(id=alt_r, ctx=ast.Load())
                    yield ('same-function-wrong-caller', 'replace-method-receiver', mut)

        # 5. add-function-around-expression (unwrap builtin)
        if isinstance(node.func, ast.Name) and node.func.id in WRAPPER_BUILTINS and len(node.args) == 1 and not node.keywords:
            yield ('add-function-around-expression', 'unwrap-builtin-call', copy.deepcopy(node.args[0]))

        # 3 & 11. same-function-more-args / same-function-less-args
        cname = ast.dump(node.func, include_attributes=False)
        if cname and cname in scope['sibling_calls']:
            for sib in scope['sibling_calls'][cname]:
                if len(sib.args) + len(sib.keywords) > len(node.args) + len(node.keywords):
                    mut = copy.deepcopy(node)
                    mut.args.extend(copy.deepcopy(sib.args[len(node.args):]))
                    names = {kw.arg for kw in node.keywords}
                    mut.keywords.extend(copy.deepcopy([kw for kw in sib.keywords if kw.arg is not None and kw.arg not in names]))
                    yield ('same-function-more-args', 'add-call-arg-from-sibling', mut)
                    break
            for sib in scope['sibling_calls'][cname]:
                if len(sib.args) + len(sib.keywords) < len(node.args) + len(node.keywords):
                    mut = copy.deepcopy(node)
                    mut.args = mut.args[:len(sib.args)]
                    names = {kw.arg for kw in sib.keywords}
                    mut.keywords = [kw for kw in mut.keywords if kw.arg in names]
                    yield ('same-function-less-args', 'drop-call-arg-from-sibling', mut)
                    break
        if len(node.args) >= 1:
            mut = copy.deepcopy(node)
            mut.args = mut.args[:-1]
            yield ('same-function-less-args', 'drop-last-positional-arg', mut)
        for kw_idx in range(len(node.keywords)):
            mut = copy.deepcopy(node)
            mut.keywords.pop(kw_idx)
            yield ('same-function-less-args', 'drop-keyword-arg', mut)

        # 17. change-keyword-argument-used
        for kw_idx, kw in enumerate(node.keywords):
            if kw.arg:
                for alt_kw in scope['module_keywords']:
                    if alt_kw != kw.arg and (damerau_levenshtein(kw.arg, alt_kw) <= 2 or ANTONYM_MAP.get(kw.arg) == alt_kw):
                        mut = copy.deepcopy(node)
                        mut.keywords[kw_idx].arg = alt_kw
                        yield ('change-keyword-argument-used', 'replace-keyword-arg-name', mut)

        # 19. same-function-swap-args (call positional args)
        if len(node.args) >= 2:
            for idx in range(len(node.args) - 1):
                mut = copy.deepcopy(node)
                mut.args[idx], mut.args[idx + 1] = mut.args[idx + 1], mut.args[idx]
                yield ('same-function-swap-args', 'swap-call-args', mut)

    # 5. add-function-around-expression (reverse: wrap return expression)
    if isinstance(stmt, ast.Return) and path == ('value',) and stmt.value is not None:
        for wrapper in WRAPPER_BUILTINS:
            if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == wrapper):
                yield ('add-function-around-expression', 'wrap-return-builtin-call', ast.Call(
                    func=ast.Name(id=wrapper, ctx=ast.Load()), args=[copy.deepcopy(node)], keywords=[]
                ))

    # 6 & 13. change-attribute-used / add-attribute-access (unwrap)
    if isinstance(node, ast.Attribute) and isinstance(node.ctx, ast.Load):
        is_call_func = len(path) >= 1 and path[-1] == 'func'
        if not is_call_func:
            if isinstance(node.value, ast.Name):
                attrs = [a for a in scope['obj_attrs'].get(node.value.id, []) if a != node.attr
                         and (damerau_levenshtein(node.attr, a) <= 2 or ANTONYM_MAP.get(node.attr) == a)]
                attrs.sort(key=lambda a: (damerau_levenshtein(node.attr, a) > 2, a))
                for alt_attr in attrs[:2]:
                    mut = copy.deepcopy(node)
                    mut.attr = alt_attr
                    yield ('change-attribute-used', 'replace-attribute-name', mut)
            yield ('add-attribute-access', 'unwrap-attribute-access', copy.deepcopy(node.value))

    # 7, 12, 20. Constants (numeric, boolean, constant type)
    if isinstance(node, ast.Constant):
        val = node.value
        if isinstance(val, bool):
            yield ('change-boolean-literal', 'flip-boolean-literal', ast.Constant(value=not val))
        elif isinstance(val, (int, float)):
            if val == 0:
                yield ('change-numeric-literal', 'numeric-zero-one-toggle', ast.Constant(value=1 if isinstance(val, int) else 1.0))
            elif val == 1:
                yield ('change-numeric-literal', 'numeric-zero-one-toggle', ast.Constant(value=0 if isinstance(val, int) else 0.0))
            yield ('change-numeric-literal', 'numeric-plus-one', ast.Constant(value=val + 1))
            yield ('change-numeric-literal', 'numeric-minus-one', ast.Constant(value=val - 1))
            if val != 0:
                for factor, t_id in ((10, 'numeric-scale-10'), (100, 'numeric-scale-100')):
                    scaled_up = val * factor
                    if math.isfinite(scaled_up):
                        yield ('change-numeric-literal', t_id, ast.Constant(value=scaled_up))
                    scaled_dn = val / factor
                    if math.isfinite(scaled_dn):
                        yield ('change-numeric-literal', t_id, ast.Constant(value=scaled_dn))
            # 20. change-constant-type (int <-> float, 0 -> None)
            if isinstance(val, int):
                yield ('change-constant-type', 'toggle-int-float-const', ast.Constant(value=float(val)))
                yield ('change-constant-type', 'toggle-numeric-str-const', ast.Constant(value=str(val)))
                if val == 0:
                    yield ('change-constant-type', 'toggle-none-empty-const', ast.Constant(value=None))
            elif isinstance(val, float) and val.is_integer():
                yield ('change-constant-type', 'toggle-int-float-const', ast.Constant(value=int(val)))
        elif val is None:
            for alt_c in ('', 0):
                yield ('change-constant-type', 'toggle-none-empty-const', ast.Constant(value=alt_c))
            yield ('change-constant-type', 'toggle-none-empty-const', ast.List(elts=[], ctx=ast.Load()))
        elif isinstance(val, str):
            if val == '':
                yield ('change-constant-type', 'toggle-none-empty-const', ast.Constant(value=None))
            else:
                try:
                    parsed = int(val)
                except ValueError:
                    try:
                        parsed = float(val)
                    except ValueError:
                        parsed = None
                if parsed is not None and (not isinstance(parsed, float) or math.isfinite(parsed)):
                    yield ('change-constant-type', 'toggle-numeric-str-const', ast.Constant(value=parsed))

    # 8. more-specific-if (on if/while/IfExp test)
    is_branch_test = (isinstance(stmt, (ast.If, ast.While)) and path == ('test',)) or (len(path) >= 1 and path[-1] == 'test' and isinstance(node, ast.expr))
    if is_branch_test:
        for p in scope['params'][:2]:
            yield ('more-specific-if', 'conjoin-param-truthy', ast.BoolOp(
                op=ast.And(), values=[copy.deepcopy(node), ast.Name(id=p, ctx=ast.Load())]
            ))
            yield ('more-specific-if', 'conjoin-param-not-none', ast.BoolOp(
                op=ast.And(), values=[
                    copy.deepcopy(node),
                    ast.Compare(left=ast.Name(id=p, ctx=ast.Load()), ops=[ast.IsNot()], comparators=[ast.Constant(value=None)])
                ]
            ))

    # 10 & 19. Iterable literals
    if isinstance(node, (ast.List, ast.Tuple, ast.Set)) and not (isinstance(node, (ast.List, ast.Tuple)) and isinstance(node.ctx, ast.Store)):
        if len(node.elts) >= 1:
            mut = copy.deepcopy(node)
            mut.elts.pop(-1)
            yield ('add-elements-to-iterable', 'remove-iterable-element', mut)
            if isinstance(node.elts[0], ast.Constant):
                first_type = type(node.elts[0].value)
                for c in scope['constants']:
                    if type(c) is first_type and all(not (isinstance(e, ast.Constant) and e.value == c) for e in node.elts):
                        mut = copy.deepcopy(node)
                        mut.elts.append(ast.Constant(value=c))
                        yield ('add-elements-to-iterable', 'insert-iterable-constant', mut)
                        break
        elif isinstance(node, ast.List):
            yield ('change-constant-type', 'toggle-none-empty-const', ast.Constant(value=None))
        if not node.elts:
            for constant in scope['constants'][:2]:
                mut = copy.deepcopy(node)
                mut.elts.append(ast.Constant(value=constant))
                yield ('add-elements-to-iterable', 'insert-iterable-constant', mut)
        if isinstance(node, (ast.List, ast.Tuple)) and len(node.elts) >= 2:
            mut = copy.deepcopy(node)
            mut.elts[0], mut.elts[1] = mut.elts[1], mut.elts[0]
            yield ('same-function-swap-args', 'swap-sequence-elements', mut)

    if isinstance(node, ast.Dict) and len(node.keys) >= 1:
        mut = copy.deepcopy(node)
        mut.keys.pop(-1)
        mut.values.pop(-1)
        yield ('add-elements-to-iterable', 'remove-iterable-element', mut)
        if isinstance(node.keys[0], ast.Constant) and isinstance(node.values[0], ast.Constant):
            keys = [c for c in scope['constants'] if type(c) is type(node.keys[0].value)
                    and all(not isinstance(k, ast.Constant) or k.value != c for k in node.keys)]
            values = [c for c in scope['constants'] if type(c) is type(node.values[0].value)]
            if keys and values:
                mut = copy.deepcopy(node)
                mut.keys.append(ast.Constant(value=keys[0]))
                mut.values.append(ast.Constant(value=values[0]))
                yield ('add-elements-to-iterable', 'insert-iterable-constant', mut)

    # 14 & 16. BoolOp (swap and/or, less-specific-if drop clause)
    if isinstance(node, ast.BoolOp):
        mut = copy.deepcopy(node)
        mut.op = ast.Or() if isinstance(node.op, ast.And) else ast.And()
        yield ('change-binary-operator', 'swap-bool-op', mut)
        if len(node.values) >= 2:
            for idx in range(len(node.values)):
                remaining = [copy.deepcopy(v) for i, v in enumerate(node.values) if i != idx]
                replacement = remaining[0] if len(remaining) == 1 else ast.BoolOp(op=copy.deepcopy(node.op), values=remaining)
                yield ('less-specific-if', 'drop-boolop-clause', replacement)

    # 18. change-unary-operator (toggle not / unary minus)
    if isinstance(node, ast.UnaryOp):
        if isinstance(node.op, ast.Not):
            yield ('change-unary-operator', 'toggle-unary-not', copy.deepcopy(node.operand))
        elif isinstance(node.op, ast.USub):
            yield ('change-unary-operator', 'toggle-unary-minus', copy.deepcopy(node.operand))
    elif isinstance(stmt, (ast.If, ast.While)) and path == ('test',):
        yield ('change-unary-operator', 'toggle-unary-not', ast.UnaryOp(op=ast.Not(), operand=copy.deepcopy(node)))
    elif isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load) and not (len(path) >= 1 and path[-1] == 'func'):
        if isinstance(stmt, ast.Return) and path == ('value',):
            yield ('change-unary-operator', 'toggle-unary-minus', ast.UnaryOp(op=ast.USub(), operand=copy.deepcopy(node)))


_COMPARE_TEXT = {
    ast.Lt: '<', ast.LtE: '<=', ast.Gt: '>', ast.GtE: '>=',
    ast.Eq: '==', ast.NotEq: '!=', ast.Is: 'is', ast.IsNot: 'is not',
    ast.In: 'in', ast.NotIn: 'not in',
}


def _chain_source_edit(node, replacement, source_lines, tokens):
    """Locate the single changed token/span without reformatting a chained test."""
    def offset(line, byte_column):
        return sum(len(text.encode('utf-8')) for text in source_lines[:line - 1]) + byte_column

    operand_edit = getattr(replacement, '_sstub_operand_edit', None)
    if operand_edit:
        old, new = operand_edit
        return (offset(old.lineno, old.col_offset), offset(old.end_lineno, old.end_col_offset),
                ast.unparse(new), old.lineno, old.col_offset)
    index, operator = replacement._sstub_operator_edit
    left = node.left if index == 0 else node.comparators[index - 1]
    right = node.comparators[index]
    start = offset(left.end_lineno, left.end_col_offset)
    end = offset(right.lineno, right.col_offset)
    operator_tokens = []
    for token in tokens:
        if token.type not in (tokenize.OP, tokenize.NAME) or token.string not in ('<', '<=', '>', '>=', '==', '!=', 'is', 'not', 'in'):
            continue
        line, column = token.start
        byte_column = len(source_lines[line - 1][:column].encode('utf-8'))
        token_start = offset(line, byte_column)
        if start <= token_start < end:
            operator_tokens.append((token, token_start, byte_column))
    old_text = _COMPARE_TEXT[type(node.ops[index])]
    if ' '.join(token.string for token, _, _ in operator_tokens) != old_text:
        return None
    if len(operator_tokens) == 2:
        # is not -> is / not in -> in: remove only 'not', retaining comments
        # and physical line endings between the two keyword tokens.
        token, token_start, byte_column = next(item for item in operator_tokens if item[0].string == 'not')
        changed = ''
    else:
        token, token_start, byte_column = operator_tokens[0]
        changed = _COMPARE_TEXT[operator]
    return token_start, token_start + len(token.string.encode('utf-8')), changed, token.start[0], byte_column


def generate_sstub_candidates(source, target, limit=DEFAULT_LIMIT):
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []
    fn_node = _find_target_node(tree, target)
    if fn_node is None:
        return []
    if type(limit) is not int or not 0 <= limit <= 1000:
        raise ValueError('invalid-limit')
    if limit == 0:
        return []
    orig_fn_dump = ast.dump(fn_node, include_attributes=False)
    scope = _collect_scope_info(tree, fn_node, is_method='.' in target)
    source_lines = source.splitlines(keepends=True)
    tokens = list(tokenize.generate_tokens(io.StringIO(source).readline))

    raw_candidates = []
    seen_dumps = {orig_fn_dump}

    for stmt in _walk_statements(fn_node.body):
        if _is_docstring_stmt(fn_node, stmt):
            continue
        for path, subnode in _iter_expr_paths(stmt):
            if not path:
                continue
            line = getattr(subnode, 'lineno', getattr(stmt, 'lineno', fn_node.lineno))
            col = getattr(subnode, 'col_offset', getattr(stmt, 'col_offset', 0))
            for pattern_id, transform_id, replacement in _mutations_for_node(subnode, path, stmt, scope):
                rank = PATTERN_RANKS[pattern_id]
                line = getattr(subnode, 'lineno', stmt.lineno)
                col = getattr(subnode, 'col_offset', stmt.col_offset)
                # AST columns are UTF-8 byte offsets, not Python character offsets.
                # Splice only the changed expression, preserving semicolon siblings,
                # comments, signatures and all bytes outside the selected body.
                encoded = [item.encode('utf-8') for item in source_lines]
                start = sum(map(len, encoded[:subnode.lineno - 1])) + subnode.col_offset
                end = sum(map(len, encoded[:subnode.end_lineno - 1])) + subnode.end_col_offset
                raw = source.encode('utf-8')
                changed = ast.unparse(replacement)
                changed = '(' + changed + ')'
                if hasattr(replacement, '_sstub_operand_edit') or hasattr(replacement, '_sstub_operator_edit'):
                    edit = _chain_source_edit(subnode, replacement, source_lines, tokens)
                    if edit is None:
                        continue
                    start, end, changed, line, col = edit
                mutated_source = (raw[:start] + changed.encode('utf-8') + raw[end:]).decode('utf-8')
                before = source_lines[line - 1].rstrip('\r\n')
                after = mutated_source.splitlines()[line - 1]
                try:
                    compile(mutated_source, '<sstub-candidate>', 'exec')
                    new_tree = ast.parse(mutated_source)
                except (SyntaxError, ValueError, RecursionError):
                    continue
                new_fn = _find_target_node(new_tree, target)
                if new_fn is None:
                    continue
                fn_dump = ast.dump(new_fn, include_attributes=False)
                raw_candidates.append((
                    rank, line, col, pattern_id, transform_id,
                    {
                        'patternId': pattern_id,
                        'rank': rank,
                        'transform': transform_id,
                        'line': line,
                        'column': col,
                        'before': before,
                        'after': after,
                        'source': mutated_source,
                    }, fn_dump
                ))

    raw_candidates.sort(key=lambda item: (item[0], item[1], item[2], item[3], item[4]))
    # Deduplicate before allocation, preserving the established rank preference
    # when different transforms describe the same AST edit.
    by_pattern = {}
    for item in raw_candidates:
        if item[6] in seen_dumps:
            continue
        seen_dumps.add(item[6])
        by_pattern.setdefault(item[3], []).append(item[5])
    ordered_patterns = sorted(by_pattern, key=lambda pattern: PATTERN_RANKS[pattern])
    selected = []
    round_index = 0
    while len(selected) < limit:
        added = False
        for pattern in ordered_patterns:
            bucket = by_pattern[pattern]
            if round_index < len(bucket):
                selected.append({'id': f'P{len(selected) + 1}', **bucket[round_index]})
                added = True
                if len(selected) == limit:
                    return selected
        if not added:
            break
        round_index += 1
    return selected


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        req = json.loads(stdin.read())
        if req.get('version') != REQUEST_VERSION:
            raise ValueError('invalid-version')
        limit = req.get('limit', DEFAULT_LIMIT)
        if type(limit) is not int or not 0 <= limit <= 1000:
            raise ValueError('invalid-limit')
        if 'source' in req and isinstance(req['source'], str):
            source = req['source']
        else:
            with open(req['file'], encoding='utf-8', newline='') as stream:
                source = stream.read()
        digest = hashlib.sha256(source.encode('utf-8')).hexdigest()
        if req.get('sourceSha256', digest) != digest:
            raise ValueError('source-changed')
        candidates = generate_sstub_candidates(source, req.get('target', ''), limit=limit)
        report = {'version': REPORT_VERSION, 'sourceSha256': digest, 'candidates': candidates}
        code = 0
    except (ValueError, KeyError, TypeError, OSError) as exc:
        report = {'version': REPORT_VERSION, 'error': str(exc)}
        code = 1
    stdout.write(json.dumps(report))
    return code


if __name__ == '__main__':
    sys.exit(main())

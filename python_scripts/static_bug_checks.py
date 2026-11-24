"""Pure-AST static bug checks for a single Python target function (PR #24, Section 3.4).

Reads one JSON request on stdin:
    {"version": "static-bug-checks-request-v1", "source": "<module text>", "target": "func" | "Class.method"}
Writes one JSON report on stdout:
    {"version": "static-bug-checks-v1", "findings": [{"rule": str, "line": int, "message": str, "catalogId": str}]}

Only inspects the target function (including its default arguments), never other functions in the file.
"""
import ast
import json
import sys

REQUEST_VERSION = 'static-bug-checks-request-v1'
REPORT_VERSION = 'static-bug-checks-v1'

_MUTATE_METHODS = frozenset({'remove', 'append', 'pop', 'insert', 'clear', 'extend'})
_SHADOWED_BUILTINS = frozenset({'list', 'dict', 'str', 'id', 'type', 'input', 'max', 'min', 'sum', 'len'})
_MUTABLE_CONSTRUCTORS = frozenset({'list', 'dict', 'set'})


def _find_target_node(tree, target):
    parts = target.split('.')
    body = tree.body
    if len(parts) == 1:
        for node in body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == parts[0]:
                return node
        return None
    class_name, method_name = parts[0], parts[-1]
    for node in body:
        if isinstance(node, ast.ClassDef) and node.name == class_name:
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name == method_name:
                    return item
    return None


def _is_mutable_default(expr):
    if isinstance(expr, (ast.List, ast.Dict, ast.Set)):
        return True
    if isinstance(expr, ast.Call) and isinstance(expr.func, ast.Name) and expr.func.id in _MUTABLE_CONSTRUCTORS:
        return True
    return False


def _check_mutable_default(fn_node, findings):
    all_defaults = list(fn_node.args.defaults) + [d for d in fn_node.args.kw_defaults if d is not None]
    for default in all_defaults:
        if _is_mutable_default(default):
            findings.append({
                'rule': 'mutable-default',
                'line': getattr(default, 'lineno', fn_node.lineno),
                'message': 'Mutable default argument is shared across calls.',
                'catalogId': 'P01',
            })


def _extract_target_names(target_node):
    names = set()
    for node in ast.walk(target_node):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            names.add(node.id)
    return names


def _closure_bound_params(closure_node):
    args = closure_node.args
    bound = set()
    pos_args = list(args.posonlyargs) + list(args.args)
    if args.defaults:
        for arg in pos_args[-len(args.defaults):]:
            bound.add(arg.arg)
    for kwarg, kwdef in zip(args.kwonlyargs, args.kw_defaults):
        if kwdef is not None:
            bound.add(kwarg.arg)
    return bound


def _closure_local_params(closure_node):
    args = closure_node.args
    names = {a.arg for a in list(args.posonlyargs) + list(args.args) + list(args.kwonlyargs)}
    if args.vararg:
        names.add(args.vararg.arg)
    if args.kwarg:
        names.add(args.kwarg.arg)
    return names


def _check_loop_closure(fn_node, findings):
    reported = set()

    def visit_loops(stmts, active_loop_vars):
        for stmt in stmts:
            if isinstance(stmt, (ast.For, ast.AsyncFor)):
                loop_vars = active_loop_vars | _extract_target_names(stmt.target)
                _scan_for_closures(stmt.body, loop_vars)
                visit_loops(stmt.body, loop_vars)
                visit_loops(stmt.orelse, active_loop_vars)
            elif isinstance(stmt, ast.While):
                assigned = set()
                for sub in ast.walk(stmt):
                    if isinstance(sub, ast.Assign):
                        for t in sub.targets:
                            assigned |= _extract_target_names(t)
                    elif isinstance(sub, ast.AugAssign):
                        assigned |= _extract_target_names(sub.target)
                loop_vars = active_loop_vars | assigned
                _scan_for_closures(stmt.body, loop_vars)
                visit_loops(stmt.body, loop_vars)
                visit_loops(stmt.orelse, active_loop_vars)
            else:
                for child_attr in ('body', 'orelse', 'finalbody'):
                    child = getattr(stmt, child_attr, None)
                    if isinstance(child, list):
                        visit_loops(child, active_loop_vars)
                if isinstance(stmt, ast.Try):
                    for handler in stmt.handlers:
                        visit_loops(handler.body, active_loop_vars)
            if active_loop_vars:
                _scan_node_for_closures(stmt, active_loop_vars)

    def _scan_for_closures(stmts, loop_vars):
        for stmt in stmts:
            _scan_node_for_closures(stmt, loop_vars)

    def _scan_node_for_closures(node, loop_vars):
        for sub in ast.walk(node):
            if isinstance(sub, (ast.Lambda, ast.FunctionDef, ast.AsyncFunctionDef)):
                bound = _closure_bound_params(sub)
                local_params = _closure_local_params(sub)
                body_nodes = [sub.body] if isinstance(sub, ast.Lambda) else sub.body
                used_vars = set()
                for bn in body_nodes:
                    for inner in ast.walk(bn):
                        if isinstance(inner, ast.Name) and isinstance(inner.ctx, ast.Load):
                            if inner.id in loop_vars and inner.id not in bound and inner.id not in local_params:
                                used_vars.add(inner.id)
                for var in sorted(used_vars):
                    key = (getattr(sub, 'lineno', 0), var)
                    if key not in reported:
                        reported.add(key)
                        findings.append({
                            'rule': 'loop-closure',
                            'line': getattr(sub, 'lineno', fn_node.lineno),
                            'message': f"Closure captures loop variable '{var}' without default-argument binding.",
                            'catalogId': 'P02',
                        })

    visit_loops(fn_node.body, set())


def _check_mutate_iterated(fn_node, findings):
    for node in ast.walk(fn_node):
        if isinstance(node, (ast.For, ast.AsyncFor)) and isinstance(node.iter, ast.Name):
            iter_name = node.iter.id
            reported_lines = set()
            for stmt in node.body:
                for sub in ast.walk(stmt):
                    if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Attribute):
                        if isinstance(sub.func.value, ast.Name) and sub.func.value.id == iter_name:
                            if sub.func.attr in _MUTATE_METHODS:
                                ln = getattr(sub, 'lineno', node.lineno)
                                if ln not in reported_lines:
                                    reported_lines.add(ln)
                                    findings.append({
                                        'rule': 'mutate-iterated',
                                        'line': ln,
                                        'message': f"Container '{iter_name}' is mutated via .{sub.func.attr}() while iterating.",
                                        'catalogId': 'P03',
                                    })
                    elif isinstance(sub, ast.Delete):
                        for target in sub.targets:
                            if isinstance(target, ast.Subscript) and isinstance(target.value, ast.Name) and target.value.id == iter_name:
                                ln = getattr(sub, 'lineno', node.lineno)
                                if ln not in reported_lines:
                                    reported_lines.add(ln)
                                    findings.append({
                                        'rule': 'mutate-iterated',
                                        'line': ln,
                                        'message': f"Elements of '{iter_name}' are deleted while iterating.",
                                        'catalogId': 'P03',
                                    })


def _is_groupby_call(node):
    if not isinstance(node, ast.Call):
        return False
    if isinstance(node.func, ast.Name) and node.func.id == 'groupby':
        return True
    if isinstance(node.func, ast.Attribute) and node.func.attr == 'groupby':
        return True
    return False


def _check_groupby_reuse(fn_node, findings):
    for node in ast.walk(fn_node):
        if isinstance(node, (ast.For, ast.AsyncFor)) and _is_groupby_call(node.iter):
            if isinstance(node.target, (ast.Tuple, ast.List)) and len(node.target.elts) >= 2:
                group_target = node.target.elts[1]
                if isinstance(group_target, ast.Name):
                    g_name = group_target.id
                    uses = []
                    for stmt in node.body:
                        for sub in ast.walk(stmt):
                            if isinstance(sub, ast.Name) and sub.id == g_name and isinstance(sub.ctx, ast.Load):
                                uses.append(getattr(sub, 'lineno', node.lineno))
                    if len(uses) >= 2:
                        findings.append({
                            'rule': 'groupby-reuse',
                            'line': uses[1],
                            'message': f"itertools.groupby group iterator '{g_name}' is consumed more than once.",
                            'catalogId': 'P04',
                        })


def _is_broad_except_type(exc_type):
    if exc_type is None:
        return True
    if isinstance(exc_type, ast.Name) and exc_type.id in ('Exception', 'BaseException'):
        return True
    if isinstance(exc_type, ast.Tuple):
        return any(_is_broad_except_type(elt) for elt in exc_type.elts)
    return False


def _is_swallow_stmt(stmt):
    if isinstance(stmt, (ast.Pass, ast.Continue)):
        return True
    if isinstance(stmt, ast.Return):
        if stmt.value is None or isinstance(stmt.value, ast.Constant):
            return True
        if isinstance(stmt.value, ast.UnaryOp) and isinstance(stmt.value.op, (ast.UAdd, ast.USub)) and isinstance(stmt.value.operand, ast.Constant):
            return True
    return False


def _check_swallowed_exception(fn_node, findings):
    for node in ast.walk(fn_node):
        if isinstance(node, ast.ExceptHandler) and _is_broad_except_type(node.type):
            if node.body and all(_is_swallow_stmt(s) for s in node.body):
                findings.append({
                    'rule': 'swallowed-exception',
                    'line': getattr(node, 'lineno', fn_node.lineno),
                    'message': 'Broad or bare except block silently swallows exceptions.',
                    'catalogId': 'P05',
                })


def _check_param_overwritten_and_shadowing(fn_node, findings):
    args = fn_node.args
    params = [a.arg for a in list(args.posonlyargs) + list(args.args) + list(args.kwonlyargs)]
    if args.vararg:
        params.append(args.vararg.arg)
    if args.kwarg:
        params.append(args.kwarg.arg)
    param_set = {p for p in params if p not in ('self', 'cls')}

    read_so_far = set()
    overwritten_reported = set()
    shadowed_vars = {p for p in params if p in _SHADOWED_BUILTINS}
    shadow_reported = set()

    def scan_expr_reads(expr):
        if expr is None:
            return
        for sub in ast.walk(expr):
            if isinstance(sub, ast.Name) and isinstance(sub.ctx, ast.Load):
                read_so_far.add(sub.id)
            if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name) and sub.func.id in shadowed_vars:
                key = (getattr(sub, 'lineno', 0), sub.func.id)
                if key not in shadow_reported:
                    shadow_reported.add(key)
                    findings.append({
                        'rule': 'param-overwritten',
                        'line': getattr(sub, 'lineno', fn_node.lineno),
                        'message': f"Local variable shadows builtin '{sub.func.id}' and is later called as a function.",
                        'catalogId': 'P07',
                    })

    for stmt in fn_node.body:
        if isinstance(stmt, ast.Assign):
            scan_expr_reads(stmt.value)
            for target in stmt.targets:
                if isinstance(target, ast.Name):
                    name = target.id
                    if name in param_set and name not in read_so_far and name not in overwritten_reported:
                        overwritten_reported.add(name)
                        findings.append({
                            'rule': 'param-overwritten',
                            'line': getattr(stmt, 'lineno', fn_node.lineno),
                            'message': f"Parameter '{name}' is overwritten before being read.",
                            'catalogId': 'P07',
                        })
                    if name in _SHADOWED_BUILTINS:
                        shadowed_vars.add(name)
                else:
                    for name in _extract_target_names(target):
                        if name in _SHADOWED_BUILTINS:
                            shadowed_vars.add(name)
        elif isinstance(stmt, ast.AnnAssign):
            scan_expr_reads(stmt.value)
            if isinstance(stmt.target, ast.Name) and stmt.value is not None:
                name = stmt.target.id
                if name in param_set and name not in read_so_far and name not in overwritten_reported:
                    overwritten_reported.add(name)
                    findings.append({
                        'rule': 'param-overwritten',
                        'line': getattr(stmt, 'lineno', fn_node.lineno),
                        'message': f"Parameter '{name}' is overwritten before being read.",
                        'catalogId': 'P07',
                    })
                if name in _SHADOWED_BUILTINS:
                    shadowed_vars.add(name)
        else:
            scan_expr_reads(stmt)
            for sub in ast.walk(stmt):
                if isinstance(sub, ast.Name) and isinstance(sub.ctx, ast.Store) and sub.id in _SHADOWED_BUILTINS:
                    shadowed_vars.add(sub.id)


def _is_non_singleton_literal(node):
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        node = node.operand
    if isinstance(node, ast.Constant):
        if node.value is None or isinstance(node.value, bool):
            return False
        return isinstance(node.value, (str, bytes, int, float))
    return False


def _check_is_literal(fn_node, findings):
    for node in ast.walk(fn_node):
        if isinstance(node, ast.Compare):
            left = node.left
            for op, right in zip(node.ops, node.comparators):
                if isinstance(op, (ast.Is, ast.IsNot)):
                    if _is_non_singleton_literal(left) or _is_non_singleton_literal(right):
                        findings.append({
                            'rule': 'is-literal',
                            'line': getattr(node, 'lineno', fn_node.lineno),
                            'message': 'Identity comparison (is / is not) with a str, bytes, int, or float literal.',
                            'catalogId': 'P10',
                        })
                        break
                left = right


def check_target_source(source, target):
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []
    fn_node = _find_target_node(tree, target)
    if fn_node is None:
        return []
    findings = []
    _check_mutable_default(fn_node, findings)
    _check_loop_closure(fn_node, findings)
    _check_mutate_iterated(fn_node, findings)
    _check_groupby_reuse(fn_node, findings)
    _check_swallowed_exception(fn_node, findings)
    _check_param_overwritten_and_shadowing(fn_node, findings)
    _check_is_literal(fn_node, findings)
    findings.sort(key=lambda item: (item['line'], item['rule']))
    return findings


def main(stdin=None, stdout=None):
    stdin, stdout = stdin or sys.stdin, stdout or sys.stdout
    try:
        request = json.loads(stdin.read())
        if request.get('version') != REQUEST_VERSION:
            raise ValueError('invalid-version')
        findings = check_target_source(request.get('source', ''), request.get('target', ''))
        report = {'version': REPORT_VERSION, 'findings': findings}
        code = 0
    except (ValueError, KeyError, TypeError) as exc:
        report = {'version': REPORT_VERSION, 'error': str(exc)}
        code = 1
    stdout.write(json.dumps(report))
    return code


if __name__ == '__main__':
    sys.exit(main())

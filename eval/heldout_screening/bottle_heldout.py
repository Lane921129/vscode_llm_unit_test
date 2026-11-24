"""Held-out evaluation functions from Bottle (MIT, Marcel Hellkamp; see eval/eval_screening/LICENSES.md).

Each function is the fixed (clean) version of an upstream bug-fix commit, extracted so it
runs standalone. Reconstructed bodies are marked in eval/heldout_bugs/*/meta.json.
"""
import re
from inspect import signature


def getargspec(func):
    """Return (args, varargs, keywords, defaults) for func, like inspect.getargspec."""
    params = signature(func).parameters
    args, varargs, keywords, defaults = [], None, None, []
    for name, param in params.items():
        if param.kind == param.VAR_POSITIONAL:
            varargs = name
        elif param.kind == param.VAR_KEYWORD:
            keywords = name
        else:
            args.append(name)
            if param.default is not param.empty:
                defaults.append(param.default)
    return (args, varargs, keywords, tuple(defaults) or None)


def _file_iter_range(fp, offset, bytes, maxread=1024 * 1024):
    """ Yield chunks from a range in a file. No chunk is bigger than maxread."""
    fp.seek(offset)
    while bytes > 0:
        part = fp.read(min(bytes, maxread))
        if not part:
            break
        bytes -= len(part)
        yield part
    fp.close()


def path_filter(conf):
    """Return (regexp, to_python, to_url) for the 'path' wildcard filter."""
    return r'.+?', None, None

"""Held-out evaluation function from python-validators (MIT, Konsta Vesterinen; see
eval/eval_screening/LICENSES.md). Fixed (clean) version of an upstream bug-fix commit,
reconstructed to run standalone on Python 3; see eval/heldout_bugs/*/meta.json.
"""
from collections import OrderedDict
from inspect import getfullargspec
from itertools import chain


def func_args_as_dict(func, args, kwargs):
    """Return given function's positional and key value arguments as an ordered dictionary."""
    arg_names = list(OrderedDict.fromkeys(chain(getfullargspec(func)[0], kwargs.keys())))
    return OrderedDict(list(zip(arg_names, args)) + list(kwargs.items()))

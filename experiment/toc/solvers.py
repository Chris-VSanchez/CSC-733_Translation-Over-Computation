"""The 'natural mathematical solvers'. The LLM never sees these; they only see equations.

Backends:
  sympy    - local, free, exact rational arithmetic (default)
  wolfram  - Wolfram|Alpha Short Answers API (needs WOLFRAM_APPID)
"""
import os
import re
import urllib.parse
import urllib.request

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations

ALLOWED_FUNCS = {
    "floor": sp.floor,
    "ceiling": sp.ceiling,
    "Min": sp.Min,
    "Max": sp.Max,
    "Abs": sp.Abs,
}
# Whitelist: identifiers, numbers, operators, parens, spaces. Nothing else reaches parse_expr.
SAFE_RE = re.compile(r"^[A-Za-z0-9_+\-*/().,=\s]*$")
IDENT_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
NUM_LIT_RE = re.compile(r"(?<![A-Za-z_\d.])(\d+(?:\.\d+)?)")


class SolverError(Exception):
    """Raised when the translation cannot be solved (counts as a pipeline failure)."""


def _exactify(expr_text):
    # 0.25 -> Rational('0.25') so arithmetic stays exact (no float drift).
    return NUM_LIT_RE.sub(lambda m: f"Rational('{m.group(1)}')", expr_text)


def parse_equations(equations):
    """List of 'lhs = rhs' strings -> (list of sympy Eq, dict name->Symbol)."""
    if not isinstance(equations, list) or not equations:
        raise SolverError("no equations")
    symbols = {}
    eqs = []
    for raw in equations:
        if not isinstance(raw, str) or raw.count("=") != 1:
            raise SolverError(f"not a single '=' equation: {raw!r}")
        if not SAFE_RE.match(raw):
            raise SolverError(f"illegal characters in: {raw!r}")
        for name in IDENT_RE.findall(raw):
            if name in ALLOWED_FUNCS or name == "Rational":
                continue
            if name.startswith("__"):
                raise SolverError("illegal identifier")
            symbols.setdefault(name, sp.Symbol(name))
        lhs, rhs = raw.split("=")
        local = {**symbols, **ALLOWED_FUNCS, "Rational": sp.Rational}
        try:
            l = parse_expr(_exactify(lhs), local_dict=local, transformations=standard_transformations, evaluate=True)
            r = parse_expr(_exactify(rhs), local_dict=local, transformations=standard_transformations, evaluate=True)
        except Exception as e:  # noqa: BLE001 - any parse failure is a translation failure
            raise SolverError(f"parse error in {raw!r}: {e}") from e
        eqs.append(sp.Eq(l, r))
    return eqs, symbols


def solve_sympy(equations, target):
    eqs, symbols = parse_equations(equations)
    if target not in symbols:
        raise SolverError(f"target {target!r} not in equations")
    try:
        sols = sp.solve(eqs, list(symbols.values()), dict=True)
    except Exception as e:  # noqa: BLE001
        raise SolverError(f"sympy could not solve: {e}") from e
    values = {sol[symbols[target]] for sol in sols if symbols[target] in sol}
    values = {v for v in values if v.is_number and v.is_real}
    if not values:
        raise SolverError("no real solution for target")
    if len(values) > 1:
        # e.g. a quadratic: keep the non-negative root if exactly one exists
        nonneg = {v for v in values if v >= 0}
        if len(nonneg) != 1:
            raise SolverError(f"ambiguous: {values}")
        values = nonneg
    v = values.pop()
    return float(v), str(v)


def to_wolfram_query(equations, target):
    """Rename variables to x1..xn (Wolfram dislikes long names) and build 'solve ... for xk'."""
    _, symbols = parse_equations(equations)
    names = sorted(symbols, key=len, reverse=True)
    mapping = {n: f"x{i + 1}" for i, n in enumerate(names)}
    out = []
    for eq in equations:
        out.append(IDENT_RE.sub(lambda m: mapping.get(m.group(0), m.group(0)), eq))
    for fn, wl in (("floor", "Floor"), ("ceiling", "Ceiling")):
        out = [e.replace(f"{fn}(", f"{wl}(") for e in out]
    return f"solve {', '.join(out)} for {mapping[target]}", mapping


def solve_wolfram(equations, target, appid=None, timeout=20):
    appid = appid or os.environ.get("WOLFRAM_APPID")
    if not appid:
        raise SolverError("WOLFRAM_APPID not set")
    query, mapping = to_wolfram_query(equations, target)
    url = "https://api.wolframalpha.com/v1/result?" + urllib.parse.urlencode({"i": query, "appid": appid})
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            text = r.read().decode("utf-8")
    except Exception as e:  # noqa: BLE001
        raise SolverError(f"wolfram request failed: {e}") from e
    # Typical replies: "x3 = 126", "x3 = 126 and x1 = 84 ...", "126"
    m = re.search(rf"\b{mapping[target]}\s*=\s*(-?[\d.,]+(?:/\d+)?)", text) or re.search(r"(-?[\d.,]+(?:/\d+)?)", text)
    if not m:
        raise SolverError(f"wolfram reply not numeric: {text!r}")
    raw = m.group(1).replace(",", "")
    try:
        return float(sp.Rational(raw)), text
    except Exception as e:  # noqa: BLE001
        raise SolverError(f"wolfram reply not numeric: {text!r}") from e


SOLVERS = {"sympy": solve_sympy, "wolfram": solve_wolfram}

"""Offline tests: no API key needed.  Run:  python -m pytest -q"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
import pytest

from toc import extract, prompts, verify
from toc.methods import execute_python
from toc.solvers import SolverError, solve_sympy, to_wolfram_query
import analyze


@pytest.mark.parametrize("ex", prompts.EXEMPLARS)
def test_every_exemplar_is_consistent(ex):
    # the few-shot examples must be right in every format
    assert extract.answer_from_text(ex["cot"]) == ex["answer"]
    assert execute_python(ex["pal"])[0] == ex["answer"]
    value, _ = solve_sympy(ex["toc"]["equations"], ex["toc"]["target"])
    assert value == ex["answer"]
    assert verify.check(ex["question"], ex["toc"]["equations"], value)["grounded"]


def test_exact_rational_arithmetic():
    v, shown = solve_sympy(["a = 0.1 + 0.2", "b = a * 10"], "b")
    assert v == 3.0 and shown == "3"


def test_solver_rejects_code_injection():
    for bad in ["x = __import__('os')", "x = a.__class__", "x = [1]", "x = 'a'"]:
        with pytest.raises(SolverError):
            solve_sympy([bad], "x")


def test_solver_errors():
    with pytest.raises(SolverError):
        solve_sympy(["a = b + 1"], "a")  # underdetermined
    with pytest.raises(SolverError):
        solve_sympy(["a = 1"], "zzz")


def test_provenance_flags_precomputed_numbers():
    q = "Tom has 12 apples and buys 3 bags of 5 apples. How many apples does he have?"
    honest = ["bought = 3 * 5", "total = 12 + bought"]
    cheat = ["bought = 15", "total = 12 + bought"]
    assert verify.check(q, honest, 27)["grounded"]
    res = verify.check(q, cheat, 27)
    assert not res["grounded"] and res["ungrounded_literals"] == [15.0]
    assert not verify.check(q, ["total = 27"], 27)["no_leak"]


def test_number_words_count_as_grounded():
    q = "Ana has twice as many pens as Ben, who has three. How many pens does Ana have?"
    assert verify.check(q, ["ben = 3", "ana = 2 * ben"], 6)["grounded"]


def test_extraction():
    assert extract.answer_from_text("so...\nAnswer: $1,250.50") == 1250.5
    assert extract.answer_from_text("total is 18 dollars") == 18
    assert extract.gold_gsm8k("a <<1+1=2>>\n#### 1,000") == 1000
    assert extract.is_correct(18.0000001, 18) and not extract.is_correct(17, 18)


def test_pal_timeout_and_error():
    assert execute_python("def solution():\n    while True: pass", timeout=2)[1] == "timeout"
    assert execute_python("def solution():\n    return 1/0")[0] is None


def test_wolfram_query_renames_vars():
    q, mapping = to_wolfram_query(["muffins = 48 + 36", "boxes = muffins / 6"], "boxes")
    assert q.startswith("solve ") and q.endswith(f"for {mapping['boxes']}")


def test_stats_helpers():
    lo, hi = analyze.wilson(80, 100)
    assert 0.70 < lo < 0.80 < hi < 0.88
    x = np.array([1, 1, 1, 0, 1, 1, 0, 1] * 20, bool)
    y = np.array([1, 0, 1, 0, 0, 1, 0, 1] * 20, bool)
    b, c, p = analyze.mcnemar_exact(x, y)
    assert (b, c) == (40, 0) and p < 1e-6
    q, pq = analyze.cochran_q(np.column_stack([x, y, x]))
    assert q > 0 and pq < 0.001
    assert analyze.holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])

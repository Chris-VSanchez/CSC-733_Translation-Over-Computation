"""Two studies that need NO language model and NO API key. Results are real and reproducible.

  python offline_studies.py            # writes results/offline_studies.json (+ deck copy)

Study A: oracle translations (GSM8K test, 1,319 problems)
  Every GSM8K reference solution marks each calculation as <<expr=result>>. We turn those
  into a TOC equation system (intermediate results become variables) and run it through the
  real TOC solver and provenance verifier. This measures the pipeline itself when the
  translation is perfect:
    - solver accuracy  = the ceiling on TOC accuracy if translation were flawless
    - grounded rate    = how often a correct, human-written translation passes the verifier
                         (1 - grounded rate = the verifier's false-flag rate)

Study B: provenance audit of PAL programs (GSM-Hard, 1,319 Codex-written programs)
  The GSM-Hard release (Gao et al., 2023) ships the Python program PAL/Codex wrote for each
  problem. Straight-line programs are already equation systems (x = expr), so we solve them
  with SymPy and run the same verifier against the question text:
    - how many programs hard-code a number that is not in the question
    - how often the program's answer matches the dataset target
"""
import ast
import json
import os
import re
from collections import Counter

from toc import data, extract, verify
from toc.solvers import SolverError, solve_sympy

HERE = os.path.dirname(os.path.abspath(__file__))
ANNOT = re.compile(r"<<([^=<>]+)=([^<>]+)>>")


# ---------------------------------------------------------------- Study A
def oracle_equations(question, answer_field):
    """GSM8K reference solution -> (equations, target) using only the <<expr=result>> marks."""
    qnums = verify.numbers_in_question(question)
    eqs, results = [], []  # results: list of (varname, value)
    for i, (expr, res) in enumerate(ANNOT.findall(answer_field)):
        expr = expr.replace("x", "*").replace("×", "*").replace("^", "**").replace(",", "").replace("$", "").strip()
        if "%" in expr or not re.fullmatch(r"[\d.+\-*/() ]+", expr):
            raise SolverError("unparseable annotation")

        def sub(m):
            lit = float(m.group(0))
            if lit not in qnums:
                for name, val in reversed(results):
                    if abs(val - lit) < 1e-9:
                        return name
            return m.group(0)

        expr = re.sub(r"(?<![\w.])\d+(?:\.\d+)?", sub, expr)
        name = f"r{i + 1}"
        val = extract.to_number(res)
        if val is None:
            raise SolverError("bad annotation result")
        results.append((name, val))
        eqs.append(f"{name} = {expr}")
    gold = extract.gold_gsm8k(answer_field)
    target = next((n for n, v in reversed(results) if extract.is_correct(v, gold)), None)
    if not eqs or target is None:
        raise SolverError("final answer not among annotations")
    return eqs, target


def study_a():
    rows = data._read("gsm8k_test.jsonl")
    c = Counter()
    flagged_examples = []
    for r in rows:
        try:
            eqs, target = oracle_equations(r["question"], r["answer"])
        except SolverError:
            c["not_convertible"] += 1
            continue
        c["converted"] += 1
        try:
            value, _ = solve_sympy(eqs, target)
        except SolverError:
            c["solver_error"] += 1
            continue
        gold = extract.gold_gsm8k(r["answer"])
        c["solver_correct"] += extract.is_correct(value, gold)
        prov = verify.check(r["question"], eqs, value)
        c["grounded"] += prov["grounded"]
        c["grounded_lenient"] += verify.check(r["question"], eqs, value, lenient=True)["grounded"]
        if not prov["grounded"] and len(flagged_examples) < 5:
            flagged_examples.append({"question": r["question"][:160], "ungrounded": prov["ungrounded_literals"]})
        for lit in prov["ungrounded_literals"]:
            c[f"lit:{lit:g}"] += 1
    n = len(rows)
    top = sorted(((k[4:], v) for k, v in c.items() if k.startswith("lit:")), key=lambda x: -x[1])[:8]
    return {
        "n": n,
        "converted": c["converted"],
        "converted_rate": round(c["converted"] / n, 4),
        "solver_correct": c["solver_correct"],
        "solver_accuracy_on_converted": round(c["solver_correct"] / c["converted"], 4),
        "solver_errors": c["solver_error"],
        "grounded": c["grounded"],
        "grounded_rate": round(c["grounded"] / c["converted"], 4),
        "false_flag_rate": round(1 - c["grounded"] / c["converted"], 4),
        "grounded_lenient_rate": round(c["grounded_lenient"] / c["converted"], 4),
        "top_ungrounded_literals": top,
        "flagged_examples": flagged_examples,
    }


# ---------------------------------------------------------------- Study B
ALLOWED = (ast.BinOp, ast.UnaryOp, ast.Constant, ast.Name, ast.Load, ast.operator, ast.unaryop)


def program_equations(code):
    """Straight-line PAL program -> (equations, target). Raises SolverError otherwise."""
    try:
        fn = ast.parse(code).body[0]
    except (SyntaxError, IndexError) as e:
        raise SolverError("syntax") from e
    if not isinstance(fn, ast.FunctionDef):
        raise SolverError("no function")
    eqs, target = [], None
    seen = {}
    for st in fn.body:
        if isinstance(st, ast.Expr) and isinstance(st.value, ast.Constant):
            continue  # docstring
        if isinstance(st, ast.Assign) and len(st.targets) == 1 and isinstance(st.targets[0], ast.Name):
            if not all(isinstance(n, ALLOWED) for n in ast.walk(st.value)):
                raise SolverError("non-arithmetic statement")
            name = st.targets[0].id
            # re-assignment (x = x + 1) is not an equation: version the variable
            k = seen.get(name, 0)
            rhs = ast.unparse(st.value)
            for var, ver in seen.items():
                rhs = re.sub(rf"\b{var}\b", f"{var}_v{ver}", rhs)
            seen[name] = k + 1
            eqs.append(f"{name}_v{k + 1} = {rhs}")
        elif isinstance(st, ast.Return) and isinstance(st.value, ast.Name):
            target = f"{st.value.id}_v{seen.get(st.value.id, 0)}"
        else:
            raise SolverError("control flow or calls")
    if target is None or not eqs:
        raise SolverError("no return")
    eqs = [re.sub(r"\bTrue\b|\bFalse\b", "1", e) for e in eqs]
    return eqs, target


def study_b():
    rows = data._read("gsmhard.jsonl")
    c = Counter()
    lit_counts = Counter()
    for r in rows:
        try:
            eqs, target = program_equations(r["code"])
        except SolverError:
            c["not_straight_line"] += 1
            continue
        c["converted"] += 1
        try:
            value, _ = solve_sympy(eqs, target)
        except SolverError:
            c["solver_error"] += 1
            continue
        c["matches_target"] += extract.is_correct(value, float(r["target"]))
        prov = verify.check(r["input"], eqs, value)
        c["grounded"] += prov["grounded"]
        c["grounded_lenient"] += verify.check(r["input"], eqs, value, lenient=True)["grounded"]
        for lit in prov["ungrounded_literals"]:
            lit_counts[f"{lit:g}"] += 1
    n = len(rows)
    solved = c["converted"] - c["solver_error"]
    return {
        "n": n,
        "converted": c["converted"],
        "converted_rate": round(c["converted"] / n, 4),
        "solved": solved,
        "matches_target": c["matches_target"],
        "match_rate": round(c["matches_target"] / solved, 4) if solved else None,
        "grounded": c["grounded"],
        "grounded_rate": round(c["grounded"] / solved, 4) if solved else None,
        "ungrounded_rate": round(1 - c["grounded"] / solved, 4) if solved else None,
        "grounded_lenient_rate": round(c["grounded_lenient"] / solved, 4) if solved else None,
        "top_ungrounded_literals": lit_counts.most_common(8),
    }


def main():
    a, b = study_a(), study_b()
    from published_stats import ztest
    cmp = {}
    for mode, ka, kb in (("strict", "grounded_rate", "grounded_rate"), ("lenient", "grounded_lenient_rate", "grounded_lenient_rate")):
        pa, pb = 1 - a[ka], 1 - b[kb]  # flag rates: human references vs PAL programs
        z, pv = ztest(pb, b["solved"], pa, a["converted"])
        cmp[mode] = {"human_flag_rate": round(pa, 4), "pal_flag_rate": round(pb, 4), "diff": round(pb - pa, 4), "z": round(z, 2), "p": pv}
    out = {"study_a_oracle_gsm8k": a, "study_b_pal_audit_gsmhard": b, "flag_rate_comparison": cmp}
    os.makedirs(os.path.join(HERE, "results"), exist_ok=True)
    with open(os.path.join(HERE, "results", "offline_studies.json"), "w") as f:
        json.dump(out, f, indent=1)
    deck = os.path.join(HERE, "..", "deck", "src", "offline.json")
    with open(deck, "w") as f:
        json.dump(out, f, indent=1)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()

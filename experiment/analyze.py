"""Turn raw run files into statistics, CSV tables, and the deck's results.json.

  python analyze.py                       # reads results/raw, writes results/summary/*
  python analyze.py --deck ../deck/src/results.json --primary-model claude-haiku-5-5

Statistics (all paired, because every method answers the same problems):
  accuracy             mean over runs, plus a 95% Wilson interval on run 1
  Cochran's Q          omnibus: do the methods differ at all? (run 1)
  McNemar exact        pairwise: TOC vs each baseline, PAL vs CoT, Holm-corrected (run 1)
  paired bootstrap     95% CI on the accuracy difference (10,000 resamples, run 1)
  consistency          share of problems that get the same answer in every run
  logistic regression  correct ~ method * steps  (does TOC's advantage grow with problem length?)
"""
import argparse
import csv
import datetime as dt
import glob
import json
import math
import os
from collections import Counter, defaultdict

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "results", "raw")
SUMMARY = os.path.join(HERE, "results", "summary")
ANNOT = os.path.join(HERE, "results", "annotations")

METHOD_ORDER = ["direct", "cot", "pal", "toc", "toc-wolfram"]
PAIRS = [("toc", "cot"), ("toc", "pal"), ("toc", "direct"), ("pal", "cot")]
# USD per 1M tokens (input, output). Check current prices before you report cost.
PRICES = {
    "claude-opus-5-5": (4.00, 20.00),
    "claude-sonnet-5-5": (2.00, 10.00),
    "claude-haiku-5-5": (0.10, 0.50),
}
STEP_BUCKETS = ["<=2", "3", "4", "5", "6+"]


def bucket(steps):
    if steps is None:
        return None
    return "<=2" if steps <= 2 else ("6+" if steps >= 6 else str(steps))


def wilson(k, n, z=1.96):
    if n == 0:
        return None, None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def load_raw():
    """-> recs[dataset][model][method][run] = {id: record}"""
    recs = defaultdict(lambda: defaultdict(lambda: defaultdict(dict)))
    for path in glob.glob(os.path.join(RAW, "*", "*", "*", "run*.jsonl")):
        ds, model, method, fname = path.split(os.sep)[-4:]
        run = int(fname[3:].split(".")[0])
        rows = {}
        with open(path) as f:
            for line in f:
                if line.strip():
                    r = json.loads(line)
                    rows[r["id"]] = r
        recs[ds][model][method][run] = rows
    return recs


def paired_vectors(by_method, a, b, run=1):
    ra, rb = by_method[a].get(run, {}), by_method[b].get(run, {})
    ids = sorted(set(ra) & set(rb))
    return np.array([ra[i]["correct"] for i in ids], bool), np.array([rb[i]["correct"] for i in ids], bool)


def mcnemar_exact(x, y):
    from scipy.stats import binomtest

    b = int(np.sum(x & ~y))  # a right, b wrong
    c = int(np.sum(~x & y))  # a wrong, b right
    p = 1.0 if b + c == 0 else binomtest(b, b + c, 0.5).pvalue
    return b, c, p


def bootstrap_diff(x, y, reps=10000, seed=0):
    rng = np.random.default_rng(seed)
    n = len(x)
    idx = rng.integers(0, n, size=(reps, n))
    d = x[idx].mean(1) - y[idx].mean(1)
    return float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5))


def holm(ps):
    order = np.argsort(ps)
    m = len(ps)
    adj = np.empty(m)
    running = 0.0
    for rank, i in enumerate(order):
        running = max(running, min(1.0, (m - rank) * ps[i]))
        adj[i] = running
    return adj.tolist()


def cochran_q(mat):
    """mat: n problems x k methods, 0/1."""
    from scipy.stats import chi2

    mat = np.asarray(mat, int)
    n, k = mat.shape
    col = mat.sum(0)
    row = mat.sum(1)
    tot = mat.sum()
    denom = k * tot - np.sum(row ** 2)
    if denom == 0:
        return 0.0, 1.0
    q = (k - 1) * (k * np.sum(col ** 2) - tot ** 2) / denom
    return float(q), float(chi2.sf(q, k - 1))


def steps_interaction(by_method):
    """Logit: correct ~ C(method) * steps, TOC vs CoT. Returns the interaction p-value."""
    try:
        import pandas as pd
        import statsmodels.formula.api as smf
    except ImportError:
        return None
    rows = []
    for m in ("cot", "toc"):
        for r in by_method.get(m, {}).get(1, {}).values():
            if r.get("steps") is not None:
                rows.append({"correct": int(r["correct"]), "toc": int(m == "toc"), "steps": r["steps"]})
    if len(rows) < 50:
        return None
    try:
        fit = smf.logit("correct ~ toc * steps", data=pd.DataFrame(rows)).fit(disp=0)
        return {"coef": float(fit.params["toc:steps"]), "p": float(fit.pvalues["toc:steps"])}
    except Exception:  # noqa: BLE001 - e.g. perfect separation
        return None


def read_annotations(ds, model):
    path = os.path.join(ANNOT, f"errors_{ds}_{model}.csv")
    if not os.path.exists(path):
        return None
    counts = defaultdict(Counter)
    with open(path) as f:
        for row in csv.DictReader(f):
            cat = (row.get("category") or "").strip()
            if cat:
                counts[row["method"]][cat] += 1
    return {m: dict(c) for m, c in counts.items()} or None


def r4(x):
    return None if x is None else round(float(x), 4)


def analyze(recs):
    out = {"accuracy": {}, "tests": {}, "reliability": {}, "provenance": {}, "toc_fallback": {},
           "by_steps": {}, "steps_interaction": {}, "cost": {}, "errors": {}}
    for ds, models in recs.items():
        for key in out:
            out[key].setdefault(ds, {})
        for model, by_method in models.items():
            methods = [m for m in METHOD_ORDER if m in by_method]
            acc, rel, cost, steps = {}, {}, {}, {}
            for m in methods:
                runs = by_method[m]
                accs = [np.mean([r["correct"] for r in rows.values()]) for _, rows in sorted(runs.items()) if rows]
                r1 = runs.get(1) or next(iter(runs.values()))
                k, n = sum(r["correct"] for r in r1.values()), len(r1)
                lo, hi = wilson(k, n)
                acc[m] = {"acc": r4(np.mean(accs)), "sd": r4(np.std(accs, ddof=1)) if len(accs) > 1 else None,
                          "acc_runs": [r4(a) for a in accs], "lo": r4(lo), "hi": r4(hi), "n": n, "runs": len(accs)}
                # reliability
                common = set.intersection(*[set(rows) for rows in runs.values()]) if runs else set()
                same = [len({json.dumps(runs[k_][i]["pred"]) for k_ in runs}) == 1 for i in common] if len(runs) > 1 else []
                fails = Counter(r["failure"] for r in r1.values() if r.get("failure"))
                rel[m] = {"consistency": r4(np.mean(same)) if same else None,
                          "failure_rate": r4(sum(fails.values()) / n) if n else None,
                          "failures": dict(fails)}
                # cost
                ins = np.mean([r["input_tokens"] for r in r1.values()])
                outs = np.mean([r["output_tokens"] for r in r1.values()])
                lat = np.median([r["latency_s"] for r in r1.values()])
                price = PRICES.get(model)
                usd = (ins * price[0] + outs * price[1]) / 1e6 * 1000 if price else None
                cost[m] = {"in": r4(ins), "out": r4(outs), "latency_median_s": r4(lat), "usd_per_1k": r4(usd)}
                # steps
                b = defaultdict(list)
                for r in r1.values():
                    if bucket(r.get("steps")):
                        b[bucket(r["steps"])].append(r["correct"])
                steps[m] = {k_: {"acc": r4(np.mean(v)), "n": len(v)} for k_, v in b.items()}
            out["accuracy"][ds][model] = acc
            out["reliability"][ds][model] = rel
            out["cost"][ds][model] = cost
            out["by_steps"][ds][model] = steps
            out["steps_interaction"][ds][model] = steps_interaction(by_method)

            # paired tests on run 1
            base = [m for m in ("direct", "cot", "pal", "toc") if m in by_method and 1 in by_method[m]]
            tests = {"cochran_q": None, "pairs": []}
            if len(base) >= 3:
                ids = sorted(set.intersection(*[set(by_method[m][1]) for m in base]))
                mat = [[by_method[m][1][i]["correct"] for m in base] for i in ids]
                q, p = cochran_q(mat)
                tests["cochran_q"] = {"q": r4(q), "p": p, "df": len(base) - 1, "methods": base, "n": len(ids)}
            pairs = []
            for a, b2 in PAIRS:
                if a in base and b2 in base:
                    x, y = paired_vectors(by_method, a, b2)
                    a_only, b_only, p = mcnemar_exact(x, y)
                    dlo, dhi = bootstrap_diff(x, y)
                    pairs.append({"a": a, "b": b2, "n": len(x), "a_only": a_only, "b_only": b_only,
                                  "diff": r4(x.mean() - y.mean()), "diff_lo": r4(dlo), "diff_hi": r4(dhi), "p": p})
            for pr, adj in zip(pairs, holm([pr["p"] for pr in pairs]) if pairs else []):
                pr["p_holm"] = adj
            tests["pairs"] = pairs
            out["tests"][ds][model] = tests

            # provenance + fallback (TOC only)
            if "toc" in by_method and 1 in by_method["toc"]:
                t = by_method["toc"][1]
                n = len(t)
                solved = [r for r in t.values() if r.get("solver_used")]
                strict = [r["correct"] and r.get("grounded") and r.get("no_leak") for r in t.values()]
                out["provenance"][ds][model] = {
                    "solver_used_rate": r4(len(solved) / n),
                    "grounded_rate": r4(np.mean([bool(r.get("grounded")) for r in solved])) if solved else None,
                    "no_leak_rate": r4(np.mean([bool(r.get("no_leak")) for r in solved])) if solved else None,
                    "acc_strict": r4(np.mean(strict)),
                    "router_math_rate": r4(np.mean([r.get("routed_math", True) for r in t.values()])),
                }
                cot = by_method.get("cot", {}).get(1)
                if cot:
                    fb = [(r["correct"] if r.get("solver_used") else cot.get(i, {}).get("correct", False)) for i, r in t.items()]
                    out["toc_fallback"][ds][model] = {"acc": r4(np.mean(fb)), "fallback_rate": r4(1 - len(solved) / n)}
            out["errors"][ds][model] = read_annotations(ds, model)
    return out


def write_csvs(res):
    os.makedirs(SUMMARY, exist_ok=True)
    with open(os.path.join(SUMMARY, "accuracy.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["dataset", "model", "method", "acc_mean", "sd", "wilson_lo", "wilson_hi", "n", "runs"])
        for ds, models in res["accuracy"].items():
            for model, ms in models.items():
                for m, a in ms.items():
                    w.writerow([ds, model, m, a["acc"], a["sd"], a["lo"], a["hi"], a["n"], a["runs"]])
    with open(os.path.join(SUMMARY, "pairwise_tests.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["dataset", "model", "a", "b", "n", "a_right_b_wrong", "a_wrong_b_right", "diff", "diff_lo", "diff_hi", "p", "p_holm"])
        for ds, models in res["tests"].items():
            for model, t in models.items():
                for p in t["pairs"]:
                    w.writerow([ds, model, p["a"], p["b"], p["n"], p["a_only"], p["b_only"], p["diff"], p["diff_lo"], p["diff_hi"], p["p"], p["p_holm"]])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--deck", default=os.path.join(HERE, "..", "deck", "src", "results.json"))
    ap.add_argument("--primary-model", default=None, help="model shown on the headline slides")
    ap.add_argument("--secondary-model", default=None)
    args = ap.parse_args()
    recs = load_raw()
    if not recs:
        raise SystemExit("No raw results yet. Run run.py eval first.")
    res = analyze(recs)
    write_csvs(res)
    models = sorted({m for ds in recs.values() for m in ds})
    primary = args.primary_model or models[0]
    secondary = args.secondary_model or next((m for m in models if m != primary), None)
    res.update(status="filled", generated=dt.datetime.now().isoformat(timespec="seconds"),
               primary_model=primary, secondary_model=secondary,
               datasets=sorted(recs), models=models,
               mock=any(r.get("backend") == "mock" for ds in recs.values() for mm in ds.values()
                        for rr in mm.values() for rows in rr.values() for r in list(rows.values())[:1]))
    with open(os.path.join(SUMMARY, "results.json"), "w") as f:
        json.dump(res, f, indent=1)
    if args.deck:
        with open(args.deck, "w") as f:
            json.dump(res, f, indent=1)
        print("deck data ->", os.path.relpath(args.deck))
    print("summary  ->", os.path.relpath(SUMMARY))
    for ds in res["accuracy"]:
        for model, ms in res["accuracy"][ds].items():
            print(f"\n{ds} / {model}")
            for m, a in ms.items():
                print(f"  {m:12s} acc={a['acc']}  95% CI [{a['lo']}, {a['hi']}]  n={a['n']} runs={a['runs']}")
            for p in res["tests"][ds][model]["pairs"]:
                print(f"  {p['a']} vs {p['b']}: diff={p['diff']} [{p['diff_lo']}, {p['diff_hi']}]  McNemar p={p['p']:.4g}  Holm p={p['p_holm']:.4g}")


if __name__ == "__main__":
    main()

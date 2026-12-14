"""Statistics computed from PUBLISHED accuracies (no model calls).

  python published_stats.py      # writes results/published_stats.json (+ deck copy)

Only reported accuracies are public, not per-problem predictions, so paired tests
(McNemar) are impossible here. We use what is valid for two accuracies measured on
the same test set by different runs:
  - 95% Wilson interval for each accuracy
  - two-proportion z-test (unpaired; conservative when the real data are paired)
  - Cohen's h effect size
  - Holm correction across the family of comparisons
  - power analysis: problems needed to detect a gap with 80% power
Every source number is listed in SOURCES with its paper. Check them against the PDFs.
"""
import json
import math
import os

from scipy.stats import norm

HERE = os.path.dirname(os.path.abspath(__file__))

N_GSM8K = 1319   # GSM8K test set
N_GSMHARD = 1319  # GSM-Hard (same problems, larger numbers)
N_ALGEBRA = 222  # He-Yueya et al. ALGEBRA set (algebra222.csv)

# (label, dataset, n, accuracy, source)
SOURCES = {
    "codex_cot_gsm8k": ("CoT (Codex)", "GSM8K", N_GSM8K, 0.656, "Gao et al. 2023, PAL Table 1"),
    "codex_pal_gsm8k": ("PAL (Codex)", "GSM8K", N_GSM8K, 0.720, "Gao et al. 2023, PAL Table 1"),
    "codex_decl_gsm8k": ("Declarative + SymPy (Codex)", "GSM8K", N_GSM8K, 0.694, "He-Yueya et al. 2023 (mean of 3 runs, sd 0.65)"),
    "codex_cot_hard": ("CoT (Codex)", "GSM-Hard", N_GSMHARD, 0.231, "Gao et al. 2023, PAL Table 1"),
    "codex_pal_hard": ("PAL (Codex)", "GSM-Hard", N_GSMHARD, 0.612, "Gao et al. 2023, PAL Table 1"),
    "codex_decl_algebra": ("Declarative + SymPy (Codex)", "ALGEBRA", N_ALGEBRA, 0.763, "He-Yueya et al. 2023 (sd 0.93)"),
    "gpt4_cot_gsm8k": ("CoT (GPT-4)", "GSM8K", N_GSM8K, 0.920, "Gou et al. 2024, ToRA Table 2"),
    "gpt4_pal_gsm8k": ("PAL (GPT-4)", "GSM8K", N_GSM8K, 0.942, "Gou et al. 2024, ToRA Table 2"),
    "gpt4_cot_math": ("CoT (GPT-4)", "MATH", 5000, 0.425, "Gou et al. 2024, ToRA Table 2"),
    "gpt4_pal_math": ("PAL (GPT-4)", "MATH", 5000, 0.518, "Gou et al. 2024, ToRA Table 2"),
    "tora70_gsm8k": ("ToRA-70B", "GSM8K", N_GSM8K, 0.843, "Gou et al. 2024"),
    "toracode34_gsm8k": ("ToRA-Code-34B", "GSM8K", N_GSM8K, 0.807, "Gou et al. 2024"),
    "toracode7_gsm8k": ("ToRA-Code-7B", "GSM8K", N_GSM8K, 0.726, "Gou et al. 2024"),
    "tora70_math": ("ToRA-70B", "MATH", 5000, 0.497, "Gou et al. 2024"),
    "toracode34_math": ("ToRA-Code-34B", "MATH", 5000, 0.508, "Gou et al. 2024"),
}

COMPARISONS = [
    # (a, b, question)
    ("codex_pal_gsm8k", "codex_cot_gsm8k", "Does computing in Python beat computing in the LLM? (Codex, GSM8K)"),
    ("codex_decl_gsm8k", "codex_cot_gsm8k", "Does TOC's core (equations + SymPy) beat CoT? (Codex, GSM8K)"),
    ("codex_decl_gsm8k", "codex_pal_gsm8k", "TOC core vs PAL (Codex, GSM8K)"),
    ("codex_pal_hard", "codex_cot_hard", "PAL vs CoT on large numbers (Codex, GSM-Hard)"),
    ("gpt4_pal_gsm8k", "gpt4_cot_gsm8k", "Does the tool gain survive a stronger model? (GPT-4, GSM8K)"),
    ("gpt4_pal_math", "gpt4_cot_math", "Tool gain on harder math (GPT-4, MATH)"),
    ("tora70_gsm8k", "codex_pal_gsm8k", "ToRA-70B vs PAL-Codex (GSM8K; different models)"),
]


def wilson(p, n, z=1.96):
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def ztest(p1, n1, p2, n2):
    pooled = (p1 * n1 + p2 * n2) / (n1 + n2)
    se = math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2))
    z = (p1 - p2) / se
    return z, 2 * norm.sf(abs(z))


def cohens_h(p1, p2):
    return 2 * math.asin(math.sqrt(p1)) - 2 * math.asin(math.sqrt(p2))


def n_needed(p1, p2, alpha=0.05, power=0.8):
    """Problems per method for an unpaired two-proportion test."""
    za, zb = norm.ppf(1 - alpha / 2), norm.ppf(power)
    pbar = (p1 + p2) / 2
    num = (za * math.sqrt(2 * pbar * (1 - pbar)) + zb * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2
    return math.ceil(num / (p1 - p2) ** 2)


def holm(ps):
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj, run = [0.0] * len(ps), 0.0
    for rank, i in enumerate(order):
        run = max(run, min(1.0, (len(ps) - rank) * ps[i]))
        adj[i] = run
    return adj


def main():
    acc = {}
    for k, (label, ds, n, p, src) in SOURCES.items():
        lo, hi = wilson(p, n)
        acc[k] = {"label": label, "dataset": ds, "n": n, "acc": p, "lo": round(lo, 4), "hi": round(hi, 4), "source": src}
    tests = []
    for a, b, q in COMPARISONS:
        A, B = SOURCES[a], SOURCES[b]
        z, p = ztest(A[3], A[2], B[3], B[2])
        tests.append({"a": a, "b": b, "question": q, "diff": round(A[3] - B[3], 4), "z": round(z, 2), "p": p,
                      "h": round(cohens_h(A[3], B[3]), 3)})
    for t, adj in zip(tests, holm([t["p"] for t in tests])):
        t["p_holm"] = adj
    power = {
        "detect_2.6pts_at_70pct": n_needed(0.720, 0.694),
        "detect_5pts_at_70pct": n_needed(0.72, 0.67),
        "detect_2pts_at_93pct": n_needed(0.942, 0.922),
    }
    drops = {
        "cot": round(SOURCES["codex_cot_hard"][3] - SOURCES["codex_cot_gsm8k"][3], 4),
        "pal": round(SOURCES["codex_pal_hard"][3] - SOURCES["codex_pal_gsm8k"][3], 4),
    }
    # Projection, NOT a measurement: TOC computes exactly like PAL (a solver, not the LLM),
    # so assume TOC loses what PAL loses on GSM-Hard (translation errors only).
    projection = {"toc_gsmhard_projected": round(SOURCES["codex_decl_gsm8k"][3] + drops["pal"], 4),
                  "method": "Declarative+SymPy GSM8K accuracy + PAL's GSM8K->GSM-Hard change (Codex)"}
    out = {"accuracy": acc, "tests": tests, "power": power, "gsmhard_drop": drops, "projection": projection}
    os.makedirs(os.path.join(HERE, "results"), exist_ok=True)
    for path in (os.path.join(HERE, "results", "published_stats.json"), os.path.join(HERE, "..", "deck", "src", "published.json")):
        with open(path, "w") as f:
            json.dump(out, f, indent=1)
    for t in tests:
        print(f"{t['question']}\n   diff={t['diff']:+.3f} z={t['z']} p={t['p']:.3g} Holm={t['p_holm']:.3g} h={t['h']}")
    print("power:", power, "\ndrops:", drops, "\nprojection:", projection)


if __name__ == "__main__":
    main()

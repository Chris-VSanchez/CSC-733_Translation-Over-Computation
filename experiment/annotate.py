"""Sample wrong answers into a CSV that YOU label by hand (the error taxonomy).

  python annotate.py --dataset gsm8k --model claude-haiku-5-5 --per-method 40

Open results/annotations/errors_<dataset>_<model>.csv in Excel/Sheets, fill the
'category' column with ONE code per row, save as CSV (same name), then re-run analyze.py.

Codebook (keep it fixed for every method):
  arithmetic      right setup, wrong calculation
  misread         misunderstood the question / wrong quantity / wrong relation
  missing_step    skipped part of the problem
  bad_translation TOC/PAL output unusable (bad JSON, bad code, unsolvable equations)
  ungrounded      TOC wrote a number that is not in the question (pre-computed)
  format          answer was right but extraction failed (units, rounding)
  gold_error      the dataset's answer is wrong (common in GSM-Hard)
  other           anything else (explain in notes)
"""
import argparse
import csv
import json
import os
import random

from analyze import ANNOT, load_raw

CODES = ["arithmetic", "misread", "missing_step", "bad_translation", "ungrounded", "format", "gold_error", "other"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", default="gsm8k")
    ap.add_argument("--model", required=True)
    ap.add_argument("--per-method", type=int, default=40)
    ap.add_argument("--seed", type=int, default=733)
    args = ap.parse_args()
    recs = load_raw()[args.dataset][args.model.replace("/", "_").replace(":", "_")]
    rng = random.Random(args.seed)
    os.makedirs(ANNOT, exist_ok=True)
    path = os.path.join(ANNOT, f"errors_{args.dataset}_{args.model}.csv")
    if os.path.exists(path):
        raise SystemExit(f"{path} exists; refusing to overwrite your labels.")
    rows = []
    for method, runs in recs.items():
        wrong = [r for r in runs.get(1, {}).values() if not r["correct"]]
        rng.shuffle(wrong)
        for r in wrong[: args.per_method]:
            detail = r.get("spec") or r.get("code") or r.get("raw")
            rows.append({"id": r["id"], "method": method, "question": r["question"], "gold": r["gold"],
                         "pred": r["pred"], "failure": r.get("failure") or "",
                         "model_output": json.dumps(detail) if isinstance(detail, dict) else (detail or "")[:1500],
                         "category": "", "notes": ""})
    rng.shuffle(rows)  # mix methods so you label blind-ish (hide the method column while labeling)
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]) if rows else ["id"])
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} rows -> {path}\ncodes: {', '.join(CODES)}")


if __name__ == "__main__":
    main()

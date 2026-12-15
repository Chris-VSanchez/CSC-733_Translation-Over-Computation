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

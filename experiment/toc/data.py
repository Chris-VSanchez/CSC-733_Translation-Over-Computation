"""Datasets: GSM8K (Cobbe et al., 2021) and GSM-Hard (Gao et al., 2023)."""
import json
import os
import re
import urllib.request

from . import extract

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(os.path.dirname(HERE), "data")

SOURCES = {
    "gsm8k_test.jsonl": "https://raw.githubusercontent.com/openai/grade-school-math/master/grade_school_math/data/test.jsonl",
    "gsm8k_train.jsonl": "https://raw.githubusercontent.com/openai/grade-school-math/master/grade_school_math/data/train.jsonl",
    "gsmhard.jsonl": "https://raw.githubusercontent.com/reasoning-machines/pal/main/datasets/gsmhardv2.jsonl",
}


def download():
    os.makedirs(DATA_DIR, exist_ok=True)
    for name, url in SOURCES.items():
        path = os.path.join(DATA_DIR, name)
        if os.path.exists(path):
            print(f"have {name}")
            continue
        print(f"downloading {name} ...")
        urllib.request.urlretrieve(url, path)


def _read(name):
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        raise SystemExit(f"{path} missing. Run: python run.py download")
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def load(dataset):
    """Return a list of {id, question, gold, steps} for 'gsm8k', 'gsm8k_dev' or 'gsmhard'."""
    if dataset == "gsm8k":
        rows = _read("gsm8k_test.jsonl")
        return [{"id": f"gsm8k-{i}", "question": r["question"], "gold": extract.gold_gsm8k(r["answer"]),
                 "steps": extract.gsm8k_steps(r["answer"])} for i, r in enumerate(rows)]
    if dataset == "gsm8k_dev":
        # 200 TRAIN problems for prompt debugging. Never tune on the test split.
        rows = _read("gsm8k_train.jsonl")[:200]
        return [{"id": f"dev-{i}", "question": r["question"], "gold": extract.gold_gsm8k(r["answer"]),
                 "steps": extract.gsm8k_steps(r["answer"])} for i, r in enumerate(rows)]
    if dataset == "gsmhard":
        rows = _read("gsmhard.jsonl")
        # GSM-Hard is GSM8K test with bigger numbers, in a different order. The original
        # question is the docstring of each PAL program, which we use to recover step counts.
        steps = {r["question"].strip(): extract.gsm8k_steps(r["answer"]) for r in _read("gsm8k_test.jsonl")}

        def original(code):
            m = re.search(r'"""(.*?)"""', code, flags=re.S)
            return m.group(1).strip() if m else None

        return [{"id": f"gsmhard-{i}", "question": r["input"], "gold": float(r["target"]),
                 "steps": steps.get(original(r.get("code", "")))} for i, r in enumerate(rows)]
    raise ValueError(dataset)

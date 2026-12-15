"""Run the experiments.

  python run.py download
  python run.py smoke  --backend anthropic --model claude-haiku-5-5
  python run.py eval   --backend anthropic --model claude-haiku-5-5 --dataset gsm8k \
                       --methods cot pal toc --runs 3 --workers 8

Results are appended to results/raw/<dataset>/<model>/<method>/run<k>.jsonl.
Re-running the same command resumes: finished problem ids are skipped.
"""
import argparse
import concurrent.futures as cf
import json
import os
import sys
import threading

from toc import data, extract
from toc.llm import make_llm
from toc.methods import METHODS

HERE = os.path.dirname(os.path.abspath(__file__))


def out_path(dataset, model, method, run, solver):
    m = method if method != "toc" or solver == "sympy" else f"toc-{solver}"
    safe_model = model.replace("/", "_").replace(":", "_")
    return os.path.join(HERE, "results", "raw", dataset, safe_model, m, f"run{run}.jsonl")


def done_ids(path):
    if not os.path.exists(path):
        return set()
    with open(path) as f:
        return {json.loads(line)["id"] for line in f if line.strip()}


def evaluate(args):
    problems = data.load(args.dataset)
    if args.limit:
        problems = problems[: args.limit]
    gold_lookup = {p["question"]: p["gold"] for p in problems}
    for run in range(1, args.runs + 1):
        llm = make_llm(args.backend, args.model, effort=args.effort, thinking=args.thinking,
                       temperature=args.temperature, gold_lookup=gold_lookup, seed=run)
        for method in args.methods:
            path = out_path(args.dataset, args.model, method, run, args.solver)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            skip = done_ids(path)
            todo = [p for p in problems if p["id"] not in skip]
            print(f"[run {run}] {method:6s} {len(todo)} to do ({len(skip)} already done) -> {os.path.relpath(path, HERE)}")
            lock = threading.Lock()
            correct = total = 0

            def one(p):
                rec = METHODS[method](llm, p["question"], solver=args.solver)
                rec.update(id=p["id"], question=p["question"], gold=p["gold"], steps=p["steps"],
                           method=method, model=args.model, dataset=args.dataset, run=run,
                           backend=args.backend, effort=args.effort, thinking=args.thinking)
                rec["correct"] = extract.is_correct(rec["pred"], p["gold"])
                return rec

            with open(path, "a") as f, cf.ThreadPoolExecutor(max_workers=args.workers) as pool:
                for i, rec in enumerate(pool.map(one, todo), 1):
                    with lock:
                        f.write(json.dumps(rec, default=str) + "\n")
                        f.flush()
                        total += 1
                        correct += rec["correct"]
                    if i % 50 == 0 or i == len(todo):
                        print(f"    {i}/{len(todo)}  running accuracy {correct / max(total, 1):.3f}")


def smoke(args):
    """Five dev problems through every method, printed in full. Do this before spending money."""
    problems = data.load("gsm8k_dev")[:5]
    llm = make_llm(args.backend, args.model, effort=args.effort, thinking=args.thinking,
                   temperature=args.temperature, gold_lookup={p["question"]: p["gold"] for p in problems})
    for p in problems:
        print("=" * 80)
        print(p["question"], "\nGOLD:", p["gold"])
        for method in args.methods:
            rec = METHODS[method](llm, p["question"], solver=args.solver)
            ok = extract.is_correct(rec["pred"], p["gold"])
            print(f"--- {method}: pred={rec['pred']} correct={ok} failure={rec['failure']} "
                  f"tokens={rec['input_tokens']}+{rec['output_tokens']}")
            if method == "toc":
                print("    spec:", json.dumps(rec.get("spec")))
                print("    grounded:", rec.get("grounded"), rec.get("ungrounded_literals"), "no_leak:", rec.get("no_leak"))
            if rec.get("error"):
                print("    ERROR:", rec["error"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["download", "smoke", "eval"])
    ap.add_argument("--backend", default="anthropic", choices=["anthropic", "ollama", "mock"])
    ap.add_argument("--model", default="claude-opus-5-5")
    ap.add_argument("--dataset", default="gsm8k", choices=["gsm8k", "gsm8k_dev", "gsmhard"])
    ap.add_argument("--methods", nargs="+", default=["direct", "cot", "pal", "toc"], choices=list(METHODS))
    ap.add_argument("--solver", default="sympy", choices=["sympy", "wolfram"])
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--limit", type=int, default=0, help="only the first N problems (0 = all)")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--effort", default="low", help="Claude effort: low|medium|high|xhigh|max ('' to omit)")
    ap.add_argument("--thinking", default="default", choices=["default", "off"],
                    help="'off' disables Claude thinking where the model allows it (not claude-opus-5-5)")
    ap.add_argument("--temperature", type=float, default=0.0, help="Ollama only")
    args = ap.parse_args()
    if args.command == "download":
        data.download()
    elif args.command == "smoke":
        smoke(args)
    else:
        evaluate(args)


if __name__ == "__main__":
    sys.exit(main())

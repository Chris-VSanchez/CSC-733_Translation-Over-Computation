"""The four methods. Each returns a flat dict that run.py writes as one JSONL line."""
import os
import subprocess
import sys
import tempfile

from . import extract, prompts, verify
from .solvers import SOLVERS, SolverError


def _base(llm_result):
    return {
        "raw": llm_result["text"],
        "input_tokens": llm_result["input_tokens"],
        "output_tokens": llm_result["output_tokens"],
        "latency_s": round(llm_result["latency_s"], 3),
        "stop_reason": llm_result["stop_reason"],
        "error": llm_result["error"],
    }


def run_direct(llm, question, **_):
    r = llm(*prompts.build_messages("direct", question))
    out = _base(r)
    out["pred"] = extract.answer_from_text(r["text"])
    out["failure"] = None if out["pred"] is not None else ("api" if r["error"] else "no_answer")
    return out


def run_cot(llm, question, **_):
    r = llm(*prompts.build_messages("cot", question))
    out = _base(r)
    out["pred"] = extract.answer_from_text(r["text"])
    out["failure"] = None if out["pred"] is not None else ("api" if r["error"] else "no_answer")
    return out


def execute_python(code, timeout=10):
    """Run model-written code in a separate, isolated interpreter with a timeout.

    WARNING: this executes code an LLM wrote. Run experiments inside a container or VM
    if you are not comfortable with that. The PAL paper's method requires executing code.
    """
    program = code + "\n\nif __name__ == '__main__':\n    print(repr(solution()))\n"
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "prog.py")
        with open(path, "w") as f:
            f.write(program)
        try:
            p = subprocess.run([sys.executable, "-I", path], capture_output=True, text=True,
                               timeout=timeout, cwd=d, env={"PATH": os.environ.get("PATH", "")})
        except subprocess.TimeoutExpired:
            return None, "timeout"
    if p.returncode != 0:
        return None, (p.stderr.strip().splitlines() or ["error"])[-1][:300]
    return extract.to_number(p.stdout.strip()), None


def run_pal(llm, question, **_):
    r = llm(*prompts.build_messages("pal", question))
    out = _base(r)
    if r["error"]:
        out.update(pred=None, failure="api")
        return out
    code = extract.code_block(r["text"], "python")
    pred, err = execute_python(code)
    out.update(code=code, pred=pred, exec_error=err)
    out["failure"] = None if pred is not None else "exec_error"
    return out


def run_toc(llm, question, solver="sympy", **_):
    """Translation Over Computation: route -> translate -> verify -> solve."""
    r = llm(*prompts.build_messages("toc", question))
    out = _base(r)
    out.update(solver=solver, pred=None, spec=None, solver_output=None,
               grounded=None, ungrounded_literals=None, no_leak=None, solver_used=False)
    if r["error"]:
        out["failure"] = "api"
        return out
    spec = extract.json_block(r["text"])
    out["spec"] = spec
    if not isinstance(spec, dict) or "equations" not in spec or "target" not in spec:
        out["failure"] = "bad_translation"
        return out
    out["routed_math"] = bool(spec.get("is_math", True))
    if not out["routed_math"]:
        out["failure"] = "router_said_not_math"
        return out
    try:
        value, shown = SOLVERS[solver](spec["equations"], spec["target"])
    except SolverError as e:
        out["failure"] = "solver_error"
        out["solver_output"] = str(e)[:300]
        eqs = spec["equations"] if isinstance(spec["equations"], list) else []
        prov = verify.check(question, [e for e in eqs if isinstance(e, str)])
        out.update(grounded=prov["grounded"], ungrounded_literals=prov["ungrounded_literals"])
        return out
    prov = verify.check(question, spec["equations"], value)
    out.update(pred=value, solver_output=shown, solver_used=True, failure=None, **prov)
    return out


METHODS = {"direct": run_direct, "cot": run_cot, "pal": run_pal, "toc": run_toc}

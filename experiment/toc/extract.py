"""Answer parsing and scoring, shared by every method so no method gets a softer grader."""
import json
import math
import re

NUM_RE = re.compile(r"-?\$?\d[\d,]*(?:\.\d+)?")


def to_number(text):
    """'$1,250.50' -> 1250.5. Returns None if nothing numeric."""
    if text is None:
        return None
    if isinstance(text, (int, float)):
        return float(text)
    m = NUM_RE.findall(str(text))
    if not m:
        return None
    s = m[-1].replace("$", "").replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def answer_from_text(text):
    """Prefer an explicit 'Answer: n' line; otherwise the last number in the reply."""
    if not text:
        return None
    m = re.findall(r"Answer\s*[:=]\s*([^\n]+)", text, flags=re.I)
    if m:
        n = to_number(m[-1])
        if n is not None:
            return n
    return to_number(text)


def gold_gsm8k(answer_field):
    """GSM8K answers end with '#### 72'."""
    return to_number(answer_field.split("####")[-1])


def gsm8k_steps(answer_field):
    """Number of calculator annotations <<...>> = number of arithmetic steps in the reference."""
    return max(1, answer_field.count("<<"))


def code_block(text, lang):
    m = re.search(rf"```(?:{lang})?\s*\n(.*?)```", text or "", flags=re.S | re.I)
    return m.group(1).strip() if m else (text or "").strip()


def json_block(text):
    raw = code_block(text, "json")
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text or "", flags=re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except json.JSONDecodeError:
                return None
    return None


def is_correct(pred, gold, tol=1e-4):
    if pred is None or gold is None:
        return False
    if isinstance(pred, float) and (math.isnan(pred) or math.isinf(pred)):
        return False
    return abs(pred - gold) <= tol * max(1.0, abs(gold))

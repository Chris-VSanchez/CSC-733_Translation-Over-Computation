"""Provenance guard: evidence that the number came from the solver, not from the LLM.

Three checks, each recorded separately so you can report them:
  grounded     every numeric literal in the equations appears in the question
               (after normalizing number words), or is an allowed constant.
               An ungrounded literal is usually an intermediate result the LLM
               computed itself, which is exactly what this project forbids.
  no_leak      the solver's final value is not written as a literal anywhere in
               the equations (unless the question itself contains that number).
  solver_used  the value came back from the solver call (set by the pipeline).
"""
import re

from .solvers import NUM_LIT_RE

WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13,
    "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
    "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
    "seventy": 70, "eighty": 80, "ninety": 90, "hundred": 100, "thousand": 1000,
    "million": 1000000, "twice": 2, "double": 2, "doubles": 2, "triple": 3, "triples": 3,
    "thrice": 3, "half": 2, "halves": 2, "quarter": 4, "quarters": 4, "third": 3,
    "thirds": 3, "fourth": 4, "fifth": 5, "dozen": 12, "dozens": 12, "pair": 2,
    "pairs": 2, "once": 1, "single": 1, "quadruple": 4, "decade": 10, "century": 100,
}
# 100 for percents; common unit facts; 1 and 0 are always allowed.
ALLOWED_CONSTANTS = {0, 1, 2, 7, 10, 12, 24, 52, 60, 100, 365, 1000, 3600}


def numbers_in_question(question):
    q = question.lower().replace(",", "")
    nums = {float(x) for x in re.findall(r"\d+(?:\.\d+)?", q)}
    for word, val in WORDS.items():
        if re.search(rf"\b{word}\b", q):
            nums.add(float(val))
    # "1/2" style fractions contribute both parts already; "%" implies 100
    if "%" in q or "percent" in q:
        nums.add(100.0)
    return nums


def literals_in_equations(equations):
    lits = []
    for eq in equations:
        lits += [float(x) for x in NUM_LIT_RE.findall(eq)]
    return lits


def trivially_derived(qnums):
    """Numbers one trivial step away from the question: 20% -> 0.2, 'a fourth' -> 0.25, 1 - 20% -> 0.8."""
    out = set()
    for x in qnums:
        out |= {x / 100, 1 - x / 100, 1 + x / 100, x * 100}
        if x:
            out.add(1 / x)
    return {round(v, 9) for v in out}


def check(question, equations, value=None, lenient=False):
    """lenient=True also accepts trivially derived numbers (see trivially_derived)."""
    qnums = numbers_in_question(question)
    allowed = qnums | {float(c) for c in ALLOWED_CONSTANTS}
    if lenient:
        allowed |= trivially_derived(qnums)
    lits = literals_in_equations(equations)
    ungrounded = sorted({x for x in lits if x not in allowed and round(x, 9) not in allowed})
    no_leak = True
    if value is not None and float(value) not in qnums:
        no_leak = all(abs(x - float(value)) > 1e-9 for x in lits)
    return {
        "grounded": not ungrounded,
        "ungrounded_literals": ungrounded,
        "no_leak": no_leak,
    }

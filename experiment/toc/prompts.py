"""Prompts for every method.

Fair-comparison rule: every method sees the SAME four worked examples
(written for this project, not copied from any paper), only rendered in
that method's own output format. If you change an example, change it for
all methods at once, and never tune prompts on the GSM8K *test* split.
"""

EXEMPLARS = [
    {
        "question": "A bakery makes 48 muffins in the morning and 36 in the afternoon. "
        "It packs them in boxes of 6, and each box sells for $9. How much money does "
        "the bakery make if it sells every box?",
        "cot": "The bakery makes 48 + 36 = 84 muffins. That fills 84 / 6 = 14 boxes. "
        "Selling every box earns 14 * 9 = 126 dollars.\nAnswer: 126",
        "pal": (
            "def solution():\n"
            "    muffins = 48 + 36\n"
            "    boxes = muffins / 6\n"
            "    revenue = boxes * 9\n"
            "    return revenue"
        ),
        "toc": {
            "is_math": True,
            "equations": [
                "muffins = 48 + 36",
                "boxes = muffins / 6",
                "revenue = boxes * 9",
            ],
            "target": "revenue",
        },
        "answer": 126,
    },
    {
        "question": "Lena reads 15 pages on Monday. On Tuesday she reads twice as many pages "
        "as on Monday, and on Wednesday she reads 7 fewer pages than on Tuesday. How many "
        "pages does she read over the three days?",
        "cot": "Tuesday is 2 * 15 = 30 pages. Wednesday is 30 - 7 = 23 pages. In total she "
        "reads 15 + 30 + 23 = 68 pages.\nAnswer: 68",
        "pal": (
            "def solution():\n"
            "    monday = 15\n"
            "    tuesday = 2 * monday\n"
            "    wednesday = tuesday - 7\n"
            "    return monday + tuesday + wednesday"
        ),
        "toc": {
            "is_math": True,
            "equations": [
                "monday = 15",
                "tuesday = 2 * monday",
                "wednesday = tuesday - 7",
                "total = monday + tuesday + wednesday",
            ],
            "target": "total",
        },
        "answer": 68,
    },
    {
        "question": "Sam is 4 years older than twice his sister's age. Together their ages add "
        "up to 31. How old is Sam?",
        "cot": "Let the sister be x. Sam is 2x + 4. Then x + 2x + 4 = 31, so 3x = 27 and "
        "x = 9. Sam is 2 * 9 + 4 = 22.\nAnswer: 22",
        "pal": (
            "def solution():\n"
            "    # sister + (2 * sister + 4) = 31  ->  3 * sister = 27\n"
            "    sister = (31 - 4) / 3\n"
            "    sam = 2 * sister + 4\n"
            "    return sam"
        ),
        "toc": {
            "is_math": True,
            "equations": [
                "sam = 2 * sister + 4",
                "sam + sister = 31",
            ],
            "target": "sam",
        },
        "answer": 22,
    },
    {
        "question": "A jacket costs $80. It is on sale for 25% off, and then a 10% sales tax is "
        "added to the sale price. What is the final price in dollars?",
        "cot": "25% off $80 is a discount of 80 * 25 / 100 = 20, so the sale price is "
        "80 - 20 = 60. Tax is 60 * 10 / 100 = 6, so the final price is 60 + 6 = 66.\nAnswer: 66",
        "pal": (
            "def solution():\n"
            "    price = 80\n"
            "    sale = price * (1 - 25 / 100)\n"
            "    final = sale * (1 + 10 / 100)\n"
            "    return final"
        ),
        "toc": {
            "is_math": True,
            "equations": [
                "price = 80",
                "sale = price * (1 - 25 / 100)",
                "final = sale * (1 + 10 / 100)",
            ],
            "target": "final",
        },
        "answer": 66,
    },
]

# ---------------------------------------------------------------- Direct
DIRECT_SYSTEM = (
    "You answer grade-school math word problems. Reply with only the final numeric "
    "answer on one line in the form 'Answer: <number>'. Do not show any work."
)

# ---------------------------------------------------------------- Chain-of-Thought
COT_SYSTEM = (
    "You solve grade-school math word problems. Reason step by step in plain sentences, "
    "doing the arithmetic yourself. End with a final line of the form 'Answer: <number>' "
    "containing only the number (no units, no commas)."
)

# ---------------------------------------------------------------- PAL
PAL_SYSTEM = (
    "You solve grade-school math word problems by writing a Python function. "
    "Write exactly one function named solution() that takes no arguments and returns "
    "the numeric answer. Use only plain Python (no imports, no input, no printing). "
    "Reply with only the code inside one ```python block."
)

# ---------------------------------------------------------------- Translation Over Computation
TOC_SYSTEM = """You are a TRANSLATOR, not a calculator.
You turn a math word problem into a system of equations that an external solver
(SymPy or Wolfram|Alpha) will solve. You must never compute anything yourself.

Reply with only one JSON object inside a ```json block, with exactly these keys:
  "is_math":   true if the question needs a numeric calculation, else false
  "equations": a list of strings, each of the form "<expression> = <expression>"
  "target":    the name of the variable whose value answers the question

Rules for equations:
  1. Use only numbers that appear in the problem text (you may write number words
     such as "twice", "half", "dozen" or "three" as digits), plus 100 for percents
     and standard unit facts (60 minutes, 7 days, 12 months, 52 weeks, 24 hours).
  2. NEVER write the result of a calculation as a number. Write "boxes = 84 / 6",
     never "boxes = 14". The solver does all arithmetic.
  3. Variable names are lowercase letters, digits and underscores.
  4. Allowed operators: + - * / ** ( ). Allowed functions: floor, ceiling, Min, Max, Abs.
  5. Equations may be given in any order and may be implicit (e.g. "a + b = 31").
  6. Do not include the answer anywhere. There is no "answer" key."""


def _fmt_toc(spec):
    import json

    return "```json\n" + json.dumps(spec, indent=2) + "\n```"


def build_messages(method: str, question: str):
    """Return (system, messages) for a method, with the shared few-shot examples."""
    system = {
        "direct": DIRECT_SYSTEM,
        "cot": COT_SYSTEM,
        "pal": PAL_SYSTEM,
        "toc": TOC_SYSTEM,
    }[method]
    messages = []
    for ex in EXEMPLARS:
        messages.append({"role": "user", "content": ex["question"]})
        if method == "direct":
            reply = f"Answer: {ex['answer']}"
        elif method == "cot":
            reply = ex["cot"]
        elif method == "pal":
            reply = "```python\n" + ex["pal"] + "\n```"
        else:
            reply = _fmt_toc(ex["toc"])
        messages.append({"role": "assistant", "content": reply})
    messages.append({"role": "user", "content": question})
    return system, messages

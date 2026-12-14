# CSC 733: Translation Over Computation

Routing mathematical evaluation from LLMs to natural mathematical solvers.

| Path | What it is |
|---|---|
| `slides.pptx`, `slides.pdf` | **The deck** (19 slides, speaker notes included): plan, implementation, a no-LLM pilot, and comparison with published PAL / ToRA / CoT results |
| `GUIDE.md` | What each number in the deck is based on, then step-by-step: setup, pilot, full runs, analysis, swapping in your own results |
| `deck/` | The live deck (React + Vite, same kit as the class slide decks). `npm install && npm run dev`, press N for notes |
| `experiment/` | Python harness: Direct, Chain-of-Thought, PAL and TOC (LLM -> equations -> SymPy/Wolfram), verification, statistics |
| `experiment/offline_studies.py` | The pilot (Studies A and B): the TOC solver + verifier on real GSM8K / GSM-Hard data, no LLM needed |
| `experiment/published_stats.py` | Significance tests, effect sizes and power on published PAL / ToRA / CoT numbers |

Reproduce everything in the deck now (no API key needed):

```bash
cd experiment && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && python -m pytest -q && python run.py download
python offline_studies.py && python published_stats.py
```

Run TOC for real (needs `ANTHROPIC_API_KEY`), then follow GUIDE.md Phase 5 to put your numbers on slides 16-18:

```bash
python run.py smoke --model claude-haiku-5-5 --thinking off
```

Re-export the deck with `cd deck && npm install && npm run export`.

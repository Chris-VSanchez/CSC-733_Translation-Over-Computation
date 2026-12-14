# Step-by-step guide: Translation Over Computation (CSC 733)

## Read this first: what the deck shows now

The deck (`slides.pptx` / `slides.pdf`, **19 slides**) is the short version: it presents the
**plan and the implementation**, a **pilot** that needs no language model, and a comparison with
**published** PAL and ToRA results. Slide 13 ("Where the project stands") says plainly that the
live multi-day comparison was not run for lack of time. Each results slide has a label chip:

| Chip | Where it comes from | How to reproduce it |
|---|---|---|
| **published** | Numbers from the PAL, ToRA, CoT and He-Yueya et al. papers | Check against the PDFs (Phase 1) |
| **offline** | The pilot: TOC's solver + verifier on real GSM8K / GSM-Hard data (slides 14-15) | `python offline_studies.py` |
| **computed** | z-tests, Holm, power, computed from published numbers (slides 12, 16-18) | `python published_stats.py` |
| **projected** | One bar only: TOC on GSM-Hard (58.6%) | `published_stats.py` |

TOC's accuracy stand-in is He-Yueya et al.'s "Declarative + SymPy" on Codex (69.4% GSM8K),
the closest published system. The speaker notes (press **N**) say this out loud.

The full 30-slide version is kept at `deck/src/slides_full.jsx` (not shown in the deck).

The rest of this guide is the full plan, if you ever run the live comparison. After a live run,
replace the stand-in / projected TOC values on slides 16-18 with your measured numbers.

```
csc733-translation-over-computation/
  GUIDE.md            <- you are here
  slides.pptx/.pdf    <- the filled deck as exported now
  deck/               <- the live deck (React + Vite, same kit as the class decks)
  experiment/         <- the code that produces every result
    offline_studies.py   <- Studies A and B (no LLM, no API key)
    published_stats.py   <- statistics on published PAL / ToRA / CoT numbers
```

---

## Phase 0. One-time setup (about 30 minutes)

You need **Python 3.10+**, **Node 18+**, and access to an LLM.

1. **Claude API access.** Make an account at the Claude Console (console.anthropic.com;
   it is separate from a claude.ai chat subscription). Then sign in from your terminal:

   ```bash
   ant auth login
   ```

   or create an API key in the Console and `export ANTHROPIC_API_KEY=...`. Add a small
   spending limit in the Console so a bug cannot cost you much.
2. **Optional: Wolfram|Alpha AppID** (only for the Wolfram solver comparison). Create a free
   developer AppID at developer.wolframalpha.com and choose the **Short Answers API**. Free
   AppIDs have a monthly call limit, so check the current limit and use Wolfram on a subset only.
   Then `export WOLFRAM_APPID=...`.
3. **Optional: a free local model** via Ollama (ollama.com), for example `ollama pull qwen2.5:7b`.
   Small open models make many arithmetic errors, which is useful for your thesis.

Set up the experiment code:

```bash
cd experiment
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m pytest -q              # 13 offline tests, no API key needed
python run.py download           # GSM8K test + train, GSM-Hard into experiment/data/
```

Look at the deck:

```bash
cd ../deck
npm install
npm run dev                      # open http://localhost:4733
```

Keys in the deck: Right/Space next, Left back, **N speaker notes**, G slide overview, F fullscreen.
Notes tagged **FILL** list everything you must replace or check before presenting.

---

## Phase 1. Literature work (week 1)

1. Read the seven papers on slides 5 and 6 (full citations on the last slide). The four you must
   read closely: **PAL** (Gao et al. 2023), **ToRA** (Gou et al. 2024), **Faithful CoT** (Lyu et al. 2023)
   and **He-Yueya et al. 2023** (declarative equations + SymPy).
2. **Check every published number against the PDFs** (slides 5, 16, 17). I checked them against
   the papers, repos and secondary sources I could reach, but confirm them yourself before you present.
3. **Fix one sentence in your proposal and positioning.** The proposal says existing work does "not
   explore the possibility of separating the interpretation and computation". Faithful CoT and
   He-Yueya et al. *do* separate them. A reviewer will catch this. Position your novelty as slide 6 does:
   - a **provenance verifier** that checks that every number came from the question (and measures how often
     models sneak their own arithmetic into tool inputs),
   - a **solver-agnostic** representation run on two solvers,
   - a **router**, an **error decomposition**, and a test on **current models**.

---

## Phase 2. Pilot: make sure the plumbing works (1 to 2 days)

1. **Plumbing test with fake data** (free, no key). It shows you what every output looks like.
   Do this in a copy, or delete the results afterwards:

   ```bash
   python run.py eval --backend mock --model mock --limit 100 --runs 2
   python analyze.py --deck /tmp/mock_results.json
   rm -rf results/raw/*/mock            # delete the fake results
   ```

   Mock numbers are random. **Never** put them in the deck. (If you do by accident, every slide shows
   a red "MOCK DATA" banner.)
2. **Smoke test with a real model** on 5 *training* problems, printed in full:

   ```bash
   python run.py smoke --model claude-haiku-5-5 --thinking off
   ```

   Read every output. Does the TOC JSON parse? Are the equations sensible? Does PAL's code run?
3. **Prompt debugging on the dev set** (200 GSM8K *train* problems, never the test set):

   ```bash
   python run.py eval --model claude-haiku-5-5 --thinking off --dataset gsm8k_dev --runs 1
   python analyze.py --deck ""
   ```

   Look at `results/raw/gsm8k_dev/.../toc/run1.jsonl` for `"failure"` values. Common fixes go in
   `toc/prompts.py`. **If you change an example, change it for all four methods.** When you are happy,
   freeze the prompts: no more changes once you touch the test set.

---

## Phase 3. Choose models and estimate cost

Run **two models**, so a ceiling effect cannot hide the result:

| Role | Suggested | Why |
|---|---|---|
| Model A (cheap, error-prone) | `claude-haiku-5-5` with `--thinking off` | Makes arithmetic errors on its own, so there is something for TOC to fix; no hidden reasoning. Pass `--primary-model claude-haiku-5-5` to analyze.py to headline it. |
| Model B (frontier) | `claude-opus-5-5` (`--effort low`) | Tests whether the gap survives on a top model. Its thinking cannot be turned off, so mention it in the talk. |
| Optional | an Ollama model | Free; an open model of the kind the earlier papers used. |

**Measure cost before the full run.** Run 50 problems, then read the cost table that `analyze.py` prints
into `results/summary/results.json` (`cost` -> `usd_per_1k`):

```bash
python run.py eval --model claude-opus-5-5 --limit 50 --runs 1
python analyze.py --deck ""
```

The full design is 1,319 problems × 4 methods × 3 runs × 2 datasets ≈ 31,700 calls per model.
A rough ballpark at list prices: well under $20 for Haiku 5.5, and a few hundred dollars for Opus 5.5.
The analysis prices every input token at full rate; prompt caching (on in `llm.py`) makes the real bill lower.
**If Opus is too expensive**, use this cheaper design for Model B and say so on slide 12:
3 methods (CoT, PAL, TOC), 1 run on both datasets, plus 3 runs on the first 300 problems for consistency.

---

## Phase 4. The real runs (2 to 4 days of wall-clock time; mostly waiting)

Run everything from `experiment/`. Runs are **resumable**: if something crashes, run the same command
again and it continues where it stopped. Record the date: hosted models change.

```bash
# Model A: GSM8K and GSM-Hard, all four methods, 3 runs each
python run.py eval --model claude-haiku-5-5 --thinking off --dataset gsm8k   --runs 3
python run.py eval --model claude-haiku-5-5 --thinking off --dataset gsmhard --runs 3

# Model B
python run.py eval --model claude-opus-5-5 --effort low --dataset gsm8k   --runs 3
python run.py eval --model claude-opus-5-5 --effort low --dataset gsmhard --runs 3
```

```bash
# Optional: Wolfram|Alpha solver on a 200-problem subset (same translations, different solver)
python run.py eval --model claude-haiku-5-5 --thinking off --dataset gsm8k --methods toc --solver wolfram --limit 200 --runs 1
```

```bash
# Optional: a local open model
python run.py eval --backend ollama --model qwen2.5:7b --dataset gsm8k --runs 3 --workers 2
```

Things to know:
- `--workers 8` runs 8 requests at once. Lower it if you see rate-limit errors (the SDK already retries).
- A refusal (`stop_reason: "refusal"`) is recorded and scored as wrong. I deliberately did **not** enable
  automatic fallback to another model, because then a different model would answer some problems.
- PAL **executes model-written Python** (isolated process, 10-second timeout). If that worries you,
  run the experiment inside Docker or a VM.

---

## Phase 5. Analysis: fill the slides (1 hour)

```bash
python analyze.py --primary-model claude-haiku-5-5 --secondary-model claude-opus-5-5
```

This writes:
- `deck/src/results.json`: **the deck updates itself** (refresh the browser)
- `results/summary/accuracy.csv`, `pairwise_tests.csv`: tables for your report
- a printed summary in the terminal

Where your measured numbers go (19-slide deck): slide 13 (status: move items to "Done"),
slide 16 (accuracy bars: your TOC bars replace the stand-in and the projection), slide 17
(TOC column of the comparison table), slide 18 (RQ answers). Values live in `deck/src/slides.jsx`.

How to read the statistics (say these in your own words in the talk):
- **Cochran's Q** asks "do the 4 methods differ at all?" If p ≥ 0.05, stop claiming differences.
- **McNemar** compares two methods using only problems where they disagree ("only A right" vs "only B right").
- **Holm** adjusts the p-values because you ran 4 pairwise tests.
- **Bootstrap CI** on the difference: if it excludes 0 and Holm p < 0.05, call it significant.
- **Interaction p** (logistic regression): a small value means TOC's advantage changes with problem length.

---

## Phase 6. Error taxonomy (half a day of careful labeling)

```bash
python annotate.py --dataset gsm8k --model claude-haiku-5-5 --per-method 40
```

1. Open `results/annotations/errors_gsm8k_claude-haiku-5-5.csv` in Excel or Google Sheets.
2. **Hide the `method` column** while you label, to reduce bias.
3. Put one code in `category` per row: `arithmetic`, `misread`, `missing_step`, `bad_translation`,
   `ungrounded`, `format`, `gold_error`, `other` (definitions at the top of `annotate.py`).
4. Save as CSV with the same name, then run `python analyze.py ...` again. Put the counts on a new slide after slide 15.
5. Optional but strong: have a classmate label 40 of the same rows and report agreement (Cohen's kappa).

---

## Phase 7. Finish the slides

1. Make the replacements in the Phase 5 table. Then press **N** on every slide and update
   any speaker note that still says "proxy" or "projected" for a number you have now measured.
   Slide 3's example is illustrative; swap in a real wrong CoT answer from your runs.
2. If a result goes against your hypothesis, **keep it**. "TOC did not beat PAL on a frontier model,
   and the error breakdown shows why" is a valid finding.
3. Export PowerPoint and PDF (needs Google Chrome, or set `CHROME_PATH`):

   ```bash
   cd deck
   npm run export                  # writes ../slides.pptx and ../slides.pdf
   ```

---

## Suggested timeline

| Week | Work |
|---|---|
| 1 | Phase 0 + 1: setup, read papers, fix positioning |
| 2 | Phase 2: pilot, dev-set prompt debugging, freeze prompts |
| 3 | Phase 3 + 4: cost check, full runs for Model A, then Model B |
| 4 | Phase 5 + 6: analysis, error labeling |
| 5 | Phase 7: slides, report, rehearsal |

## Reproducibility checklist for the write-up

- [ ] Model IDs, run dates, effort/thinking settings, and `--workers` recorded
- [ ] Prompts frozen before any test-set run (commit or zip `toc/prompts.py` with a date)
- [ ] Same examples, settings and grader for every method
- [ ] Headline TOC number is the **strict, no-fallback** one
- [ ] All p-values Holm-corrected; effect sizes with CIs reported
- [ ] GSM-Hard label noise acknowledged; `gold_error` count reported
- [ ] Code and raw JSONL results archived

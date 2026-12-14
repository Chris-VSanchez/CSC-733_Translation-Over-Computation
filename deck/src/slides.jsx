import { S, Cols, Stack, Reveal, Ask, Callout, Steps, Table, Code, C } from "./ui.jsx";
import { Bars, HBars, COLORS } from "./charts.jsx";
import PUB from "./published.json";
import OFF from "./offline.json";

/* CSC 733 course project deck (short version: plan, implementation, pilot).
   The full 30-slide version is not used; the live LLM comparison was not run (time).
   Evidence comes from three places, and every slide says which one it uses:
     PUBLISHED  numbers reported in the papers (PAL, He-Yueya et al., ToRA)
     OFFLINE    two studies I ran with no LLM (experiment/offline_studies.py)
     COMPUTED   statistics I computed from the published numbers (experiment/published_stats.py)
   Notes (press N): SAY = what to say, WATCH = likely questions and how to answer them. */

const A = (k) => PUB.accuracy[k];
const T = (a, b) => PUB.tests.find((t) => t.a === a && t.b === b);
const SA = OFF.study_a_oracle_gsm8k;
const SB = OFF.study_b_pal_audit_gsmhard;
const FC = OFF.flag_rate_comparison;
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const pts = (x, d = 1) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)} pts`;
const pv = (p) => (p < 0.001 ? (p < 1e-10 ? "< 10⁻¹⁰" : "< 0.001") : p.toFixed(3));
const ci = (k) => `${pct(A(k).lo)} to ${pct(A(k).hi)}`;
const PROJ = PUB.projection.toc_gsmhard_projected;

function Src({ kind }) {
  const map = {
    published: ["Published results", "#56637a"],
    offline: ["My offline studies (no LLM)", "#1e8e5a"],
    computed: ["Computed from published numbers", "#4453c4"],
    projected: ["Projection, not measured", "#c77d0a"],
  };
  const [label, color] = map[kind];
  return <span className="src-chip" style={{ borderColor: color, color }}>{label}</span>;
}

export const slides = [
  /* ------------------------------------------------------------ Cover */
  {
    title: "Translation Over Computation",
    part: "intro",
    notes: `
      SAY: My project asks one question. If a language model is unreliable at arithmetic, why make it do arithmetic at all?
      SAY: In my pipeline the model only translates a word problem into equations. A real math solver, SymPy or Wolfram Alpha, does all the computing, and a verifier checks that the model did not sneak in its own arithmetic.
      SAY: Up front: this talk is mostly about the plan and the implementation. I built and tested the full pipeline, and ran a small pilot that needs no language model. I did not have time for the full multi-day live comparison, so for accuracy I compare against published results for PAL and ToRA, and I will be clear about which numbers are mine.
    `,
    body: () => (
      <S className="title-slide">
        <div className="title-kicker">CSC 733 | Course Project</div>
        <h1 className="title-main">Translation Over Computation</h1>
        <div className="title-sub">Routing mathematical evaluation from LLMs to natural mathematical solvers</div>
        <div className="title-row">
          <div className="title-chip"><b>Presented by:</b> Christopher Vasquez Sanchez</div>
          <div className="title-chip"><b>Status:</b> plan, implementation, pilot</div>
          <div className="title-chip"><b>Compared with:</b> CoT, PAL, ToRA</div>
        </div>
      </S>
    ),
  },

  /* ------------------------------------------------------------ Roadmap */
  {
    title: "Roadmap",
    part: "intro",
    notes: `
      SAY: Six parts. The problem, what others have done, my idea, how I built it, how I planned to evaluate it, and what the pilot and the published numbers tell us so far.
      SAY: The thesis in one sentence is at the bottom.
    `,
    body: () => (
      <S kicker="Roadmap" title="What this talk covers">
        <Cols split="1fr 1fr" gap={28}>
          <Steps items={[
            <><b>The problem:</b> LLMs compute probabilistically</>,
            <><b>Existing research:</b> CoT, PAL, ToRA, solver-backed methods</>,
            <><b>My approach:</b> the LLM translates, a solver computes</>,
          ]} />
          <Steps start={4} items={[
            <><b>Implementation:</b> what I built</>,
            <><b>Evaluation plan</b> and project status</>,
            <><b>Pilot results</b> and comparison with PAL and ToRA</>,
          ]} />
        </Cols>
        <Callout kind="why" title="One-sentence thesis">
          Separating <b>interpretation</b> (what the problem says) from <b>computation</b> (what the numbers come to)
          should remove a whole class of LLM errors: the arithmetic ones.
        </Callout>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 3 Problem */
  {
    title: "LLMs guess at arithmetic",
    part: "problem",
    steps: 1,
    notes: `
      SAY: A language model produces the next token that is most likely. For text that is great. For arithmetic, "most likely" and "correct" are not the same thing.
      SAY: The reasoning on the left is fine. The setup is right. Then one multiplication is wrong, and the whole answer is wrong.
      SAY: A calculator never makes that mistake. That is the gap this project goes after.
      SAY: To be clear, I built this example to show the failure mode. Later slides show the same effect at scale: on GSM-Hard, where the numbers are large, Codex with Chain-of-Thought falls from 65.6% to 23.1%.
      WATCH: If someone asks "do modern models still do this?": yes, less often on small numbers, but GSM-Symbolic (2025) shows accuracy still drops when only the numbers change.
    `,
    body: () => (
      <S kicker="1 | The problem" title="Language models guess at arithmetic">
        <Cols split="1.1fr 1fr" gap={26}>
          <Stack gap={12}>
            <Callout title="A word problem">
              A store orders 37 crates with 24 bottles each. 129 bottles break. The rest sell for $3 each. How much money does the store make?
            </Callout>
            <Code lang="text" title="Illustrative chain-of-thought reply" mark={[1]}>{`37 crates * 24 bottles = 878 bottles.
878 - 129 = 749 bottles left.
749 * 3 = 2247 dollars.
Answer: 2247`}</Code>
          </Stack>
          <Stack gap={12}>
            <Reveal>
              <Callout kind="warn" title="What went wrong">
                The setup is right. One product is wrong: <b>37 × 24 = 888</b>, not 878. Everything after it inherits the error.
                Correct answer: (888 − 129) × 3 = <b>2277</b>.
              </Callout>
            </Reveal>
            <Callout kind="why" title="Why it happens">
              The model predicts likely digits; it does not run an algorithm. A solver gets <C>37*24</C> right every time.
            </Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 4 Error types + RQs */
  {
    title: "Three kinds of error, three research questions",
    part: "problem",
    notes: `
      SAY: From the proposal: LLM math errors come in three kinds. Arithmetic slips, flawed reasoning, and misreading the question.
      SAY: My pipeline can only fix the first kind directly. A solver does not help if the equations are wrong. So I have to measure which kind of error goes away, not just the total.
      SAY: That gives three research questions.
    `,
    body: () => (
      <S kicker="1 | The problem" title="Three kinds of error, three research questions">
        <Cols split="1fr 1fr 1fr" gap={16}>
          <Callout title="Arithmetic error">Right setup, wrong number. <span className="muted">A solver removes these entirely.</span></Callout>
          <Callout title="Flawed reasoning">Wrong steps or a missing step. <span className="muted">A solver cannot fix these.</span></Callout>
          <Callout title="Misinterpretation">Misread a quantity or relation. <span className="muted">Moves into the translation step.</span></Callout>
        </Cols>
        <Table widths={["10%", "90%"]} head={["", "Research question"]} rows={[
          [<b>RQ1</b>, <>Does translating to equations and solving externally (<b>TOC</b>) give <b>higher accuracy</b> on GSM8K than Chain-of-Thought and PAL?</>],
          [<b>RQ2</b>, <>Is TOC <b>more reliable</b>: fewer failures, more consistent answers across runs, and verifiably solver-computed?</>],
          [<b>RQ3</b>, <><b>Which problems benefit most</b>: longer multi-step problems, or problems with large numbers (GSM-Hard)?</>],
        ]} />
      </S>
    ),
  },

  /* ------------------------------------------------------------ Prior work overview */
  {
    title: "Existing research: CoT, PAL, ToRA",
    part: "prior",
    notes: `
      SAY: Three lines of work matter most, and these are the numbers I compare against later. All are as reported in the papers.
      SAY: Chain-of-Thought, Wei et al. 2022: the model writes its reasoning before the answer. Big gains, but the model still does every calculation itself.
      SAY: PAL, Gao et al. 2023: the model writes a Python program and Python computes. Same model, Codex, same test set: 65.6% for CoT versus 72.0% for PAL. On GSM-Hard, the same problems with large numbers, CoT collapses to 23.1% while PAL keeps 61.2%. Only the arithmetic got harder, so that gap is the cost of letting the model compute. That is the strongest motivation for my project.
      SAY: ToRA, Gou et al. 2024: open models fine-tuned to interleave reasoning with tool calls. Strongest numbers, 84.3% for the 70B model, but it needs a curated training corpus and fine-tuning.
      WATCH: "Do modern models still make arithmetic slips?" Less often on small numbers, but GSM-Symbolic (ICLR 2025) shows accuracy still drops when only the numbers in a problem change.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="Three ways others attack LLM math errors">
        <Src kind="published" />
        <Cols split="1fr 1fr 1fr" gap={14}>
          <Callout title="Chain-of-Thought (Wei et al., 2022)">The model writes step-by-step reasoning, then the answer. <b>The LLM still computes every number.</b></Callout>
          <Callout title="PAL (Gao et al., 2023)">The model writes a Python program; <b>the interpreter computes</b>. Nothing checks where the numbers in the code came from.</Callout>
          <Callout title="ToRA (Gou et al., 2024)">Models <b>fine-tuned</b> to interleave reasoning with program and SymPy calls. Needs a training corpus.</Callout>
        </Cols>
        <Table className="compact" widths={["40%", "20%", "20%", "20%"]} head={["As reported", "GSM8K", "GSM-Hard", "MATH"]} rows={[
          ["CoT (Codex)", "65.6%", <b className="no">23.1%</b>, "n/a"],
          ["PAL (Codex)", "72.0%", "61.2%", "n/a"],
          ["CoT / PAL (GPT-4)", "92.0% / 94.2%", "n/a", "42.5% / 51.8%"],
          ["ToRA-Code-7B / ToRA-70B (fine-tuned)", "72.6% / 84.3%", "n/a", "44.6% / 49.7%"],
        ]} />
      </S>
    ),
  },

  /* ------------------------------------------------------------ Closest work + gap */
  {
    title: "Closest work and the gap",
    part: "prior",
    notes: `
      SAY: Being honest: two papers already separate translation from computation. Faithful CoT translates into a symbolic language and runs a deterministic solver. He-Yueya et al. have the model write declarative equations and solve them with SymPy.
      SAY: He-Yueya et al. are the closest to TOC. Their method is essentially TOC's core, so I use their published numbers as the stand-in for TOC's accuracy later.
      SAY: The table shows who interprets, who computes, and who checks. The bottom row is mine: the model only interprets, the solver only computes, and a verifier checks the hand-off. Nobody else checks where the numbers in the translation came from.
      WATCH: "So this has been done?" The separation has been done. Checking the hand-off has not, and my pilot shows it matters: over a quarter of PAL's programs contain a number that is not in the question.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="Who interprets, who computes, who checks">
        <Table className="compact" widths={["24%", "16%", "18%", "16%", "13%", "13%"]}
          head={["Method", "Interprets", "Computes", "Provenance check", "Training?", "Solver-agnostic"]}
          rows={[
            ["Chain-of-Thought", "LLM", "LLM", <span className="no">no</span>, "no", "n/a"],
            ["PAL / PoT", "LLM", "Python", <span className="no">no</span>, "no", <span className="no">no</span>],
            ["Faithful CoT (Lyu et al.)", "LLM", "Solver", <span className="part">by design</span>, "no", <span className="part">per task</span>],
            ["Declarative + SymPy (He-Yueya et al.)", "LLM", "SymPy", <span className="no">no</span>, "no", <span className="no">no</span>],
            ["ToRA", "LLM", "LLM + tools", <span className="no">no</span>, <b>yes</b>, <span className="no">no</span>],
            [<b>TOC (mine)</b>, <b>LLM</b>, <b>SymPy or Wolfram</b>, <span className="yes">yes</span>, "no", <span className="yes">yes</span>],
          ]} />
        <Callout kind="why" title="What TOC adds">A <b>provenance verifier</b> (every number must come from the question), a <b>router</b>, one representation for <b>two solvers</b>, and an <b>error decomposition</b>: translation errors vs. computation errors.</Callout>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 11 Pipeline */
  {
    title: "The TOC pipeline",
    part: "approach",
    notes: `
      SAY: Here is the whole system. Five boxes, and only the first two involve the language model.
      SAY: Route: is this a math question? Translate: write equations, no numbers computed. Verify: is every number in those equations from the question? Solve: SymPy or Wolfram computes. Answer: the number, with a record of where it came from.
      SAY: The model is never asked for the answer. There is no answer field in its output at all.
    `,
    body: () => (
      <S kicker="3 | My approach" title="The LLM translates. The solver computes.">
        <div className="pipe">
          <div className="pipe-box llm"><h3>1. Route</h3><p>Does this question need calculation?</p><span className="who">LLM</span></div>
          <div className="pipe-arrow">→</div>
          <div className="pipe-box llm"><h3>2. Translate</h3><p>Word problem → system of equations + target</p><span className="who">LLM</span></div>
          <div className="pipe-arrow">→</div>
          <div className="pipe-box code"><h3>3. Verify</h3><p>Syntax whitelist; every number grounded in the question</p><span className="who">Code</span></div>
          <div className="pipe-arrow">→</div>
          <div className="pipe-box solver"><h3>4. Solve</h3><p>SymPy (exact, local) or Wolfram|Alpha</p><span className="who">Solver</span></div>
          <div className="pipe-arrow">→</div>
          <div className="pipe-box code"><h3>5. Answer</h3><p>Value + provenance record</p><span className="who">Code</span></div>
        </div>
        <Cols split="1fr 1fr" gap={22}>
          <Callout kind="why" title="Design rule">The model's output contains <b>no answer field</b>. If the solver fails, the pipeline fails; it never falls back to the model's own arithmetic in the main results.</Callout>
          <Callout title="Why equations, not code?">Equations are <b>declarative</b>: any order, implicit relations allowed (<C>sam + sister = 31</C>). The solver does the algebra as well as the arithmetic.</Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 12 IR */
  {
    title: "The intermediate representation",
    part: "approach",
    notes: `
      SAY: This is the exact format the model writes. A JSON object with three keys: is it math, the equations, and which variable is the answer.
      SAY: Notice "boxes = muffins / 6". The model writes the operation, never "14". That is rule 2 of the prompt, and the verifier enforces it.
      SAY: The same JSON goes to SymPy locally or becomes a Wolfram query, so the representation does not depend on the solver.
    `,
    body: () => (
      <S kicker="3 | My approach" title="One representation, any solver">
        <Cols split="1fr 1fr" gap={22}>
          <Stack gap={10}>
            <Callout title="Question">A bakery makes 48 muffins in the morning and 36 in the afternoon. It packs them in boxes of 6, and each box sells for $9. How much money does it make?</Callout>
            <Code lang="json" title="LLM output: translation only">{`{
  "is_math": true,
  "equations": [
    "muffins = 48 + 36",
    "boxes = muffins / 6",
    "revenue = boxes * 9"
  ],
  "target": "revenue"
}`}</Code>
          </Stack>
          <Stack gap={10}>
            <Code lang="text" title="SymPy backend">{`solve([Eq(muffins, 48+36), Eq(boxes, muffins/6),
       Eq(revenue, boxes*9)])  ->  revenue = 126`}</Code>
            <Code lang="text" title="Wolfram|Alpha backend (variables renamed)">{`solve x3 = 48 + 36, x2 = x3 / 6,
      x1 = x2 * 9 for x1        ->  x1 = 126`}</Code>
            <Callout kind="why">Numbers are parsed as <b>exact rationals</b>, so <C>0.1 + 0.2</C> is exactly <C>3/10</C>: no floating-point drift.</Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 13 Verification */
  {
    title: "Verifying that the solver did the math",
    part: "approach",
    steps: 1,
    notes: `
      SAY: The proposal promised verification that the answer comes from the solver, not the LLM. Here is how that becomes code.
      SAY: The grounding check is the interesting one. Every number in the equations must appear in the question, as digits or as words like "twice" or "dozen", or be a standard constant like 100 for percent or 60 minutes.
      SAY: If the model writes "bought = 15", 15 is not in the question. The model computed it. Flagged.
      SAY: I report accuracy two ways: plain, and strict, where a flagged translation counts as wrong even if the number is right.
    `,
    body: () => (
      <S kicker="3 | My approach" title="Verification: did the solver do the math?">
        <Table widths={["22%", "48%", "30%"]} head={["Check", "Rule", "If it fails"]} rows={[
          [<b>Syntax whitelist</b>, "Only variables, numbers, + − × ÷ ** ( ) and floor / ceiling / Min / Max / Abs", "Rejected before parsing (also blocks code injection)"],
          [<b>Grounded</b>, "Every number in the equations appears in the question (digits or words) or is a standard constant", "Flagged: the model probably precomputed a value"],
          [<b>No leak</b>, "The final value is not written as a number anywhere in the equations", "Flagged: the model wrote the answer in"],
          [<b>Solver used</b>, "The value came back from the SymPy or Wolfram call", "Pipeline failure (no fallback)"],
        ]} />
        <Reveal>
          <Cols split="1fr 1fr" gap={20}>
            <Code lang="json" title="Grounded: passes">{`"Tom has 12 apples and buys 3 bags of 5."
["bought = 3 * 5", "total = 12 + bought"]`}</Code>
            <Code lang="json" title="Ungrounded: flagged (15 not in question)" mark={[2]}>{`"Tom has 12 apples and buys 3 bags of 5."
["bought = 15", "total = 12 + bought"]`}</Code>
          </Cols>
        </Reveal>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 15 Architecture */
  {
    title: "Implementation: code layout",
    part: "impl",
    notes: `
      SAY: The implementation is a small Python package. Every method shares the same LLM wrapper, the same answer extraction and the same grader. That makes the comparison fair.
      SAY: Results are appended line by line, so a crashed run resumes where it stopped.
    `,
    body: () => (
      <S kicker="4 | Implementation" title="How the code is organized">
        <Cols split="1fr 1fr" gap={22}>
          <Code lang="text" title="experiment/">{`run.py          download | smoke | eval (resumable)
analyze.py      statistics -> CSV + deck/results.json
annotate.py     sample wrong answers for labeling
offline_studies.py  Study A + B (no LLM needed)
published_stats.py  stats from published results
toc/
  prompts.py    4 shared examples, 4 output formats
  llm.py        Claude | Ollama | mock backends
  methods.py    direct, cot, pal, toc
  solvers.py    SymPy + Wolfram|Alpha backends
  verify.py     grounding + leak checks
  extract.py    one answer parser + grader for all
tests/          offline tests (no API key needed)`}</Code>
          <Stack gap={12}>
            <Callout title="Stack">Python 3.10+, Anthropic SDK, SymPy, NumPy, SciPy, statsmodels. Optional: Wolfram|Alpha AppID, Ollama for local open models.</Callout>
            <Callout kind="why" title="Fairness by construction">Every method gets the <b>same four worked examples</b> (rendered in its own format), the same model settings, and is scored by the <b>same grader</b> (|pred − gold| ≤ 10⁻⁴·|gold|).</Callout>
            <Callout kind="warn" title="Safety">PAL executes model-written code: isolated interpreter, empty environment, 10 s timeout. Run inside a container to be safe.</Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 16 Prompts */
  {
    title: "Implementation: the TOC prompt",
    part: "impl",
    notes: `
      SAY: This is the core of the translator prompt. The first line sets the role: translator, not calculator.
      SAY: Rule 2 is the heart of the project. Write the operation, never the result.
      SAY: The other three methods get the same four examples, rendered as reasoning, as Python, or as a bare answer.
    `,
    body: () => (
      <S kicker="4 | Implementation" title="The translator prompt (abridged)">
        <Code lang="text" title="toc/prompts.py: TOC_SYSTEM" mark={[1, 7, 8]}>{`You are a TRANSLATOR, not a calculator.
Reply with one JSON object: "is_math", "equations", "target".
Rules for equations:
  1. Use only numbers that appear in the problem text (number words
     as digits), plus 100 for percents and standard unit facts.
  2. NEVER write the result of a calculation as a number.
     Write "boxes = 84 / 6", never "boxes = 14".
     The solver does all arithmetic.
  3. Variable names: lowercase letters, digits, underscores.
  4. Operators: + - * / ** ( ). Functions: floor, ceiling, Min, Max, Abs.
  5. Equations may be in any order and may be implicit.
  6. Do not include the answer anywhere.`}</Code>
        <Callout title="Few-shot examples (shared by every method)">Muffin boxes (multi-step) · reading pages ("twice", "fewer") · ages (implicit system of equations) · discount and tax (percents).</Callout>
      </S>
    ),
  },

  /* ------------------------------------------------------------ Evaluation plan */
  {
    title: "The evaluation plan",
    part: "design",
    notes: `
      SAY: This is the experiment I designed, and the harness for it is built and tested.
      SAY: Four methods, all with the same model, the same four worked examples and the same grader, so the only difference is who computes: Direct answer, Chain-of-Thought, PAL, and TOC.
      SAY: Two datasets: GSM8K, and GSM-Hard, the same problems with large numbers. Two models: a small cheap one and a frontier one, to see whether the gap survives on a strong model. Three runs each, to measure consistency.
      SAY: Statistics are paired, because every method answers the same problems: Cochran's Q across all four, then McNemar for each pair with Holm correction, plus bootstrap confidence intervals.
      SAY: The full run is about four days of compute and labeling, which I did not have time for. The next slide is honest about what is done.
      WATCH: "Why paired tests?" With 1,319 problems, an unpaired test would need about 4,800 problems to detect a 2.6-point gap. Paired McNemar only uses the problems where the methods disagree, which is far more sensitive.
    `,
    body: () => (
      <S kicker="5 | Evaluation plan" title="How I planned to test TOC">
        <Table className="compact" widths={["20%", "80%"]} head={["", "Plan"]} rows={[
          [<b>Methods</b>, "Direct · Chain-of-Thought · PAL · TOC (same model, same 4 examples, same grader)"],
          [<b>Datasets</b>, "GSM8K test (1,319 problems) and GSM-Hard (same problems, large numbers)"],
          [<b>Models</b>, "A small, cheap model and a frontier model; 3 runs each for consistency"],
          [<b>Metrics</b>, "Accuracy (95% Wilson CI) · failure rate · run-to-run consistency · % translations flagged by the verifier"],
          [<b>Statistics</b>, "Cochran's Q → pairwise exact McNemar, Holm-corrected · paired bootstrap CI · accuracy vs. step count (logistic regression)"],
          [<b>Errors</b>, "Hand-label wrong answers: arithmetic · misread · missing step · bad translation · ungrounded"],
        ]} />
        <Callout kind="why" title="Why this design">Paired tests on the same problems detect small gaps that 1,319 problems cannot detect with unpaired tests (a 2.6-point gap would need about <b>{PUB.power["detect_2.6pts_at_70pct"].toLocaleString()}</b> problems per method).</Callout>
      </S>
    ),
  },

  /* ------------------------------------------------------------ Status */
  {
    title: "Project status",
    part: "design",
    notes: `
      SAY: Here is exactly where the project stands.
      SAY: Done: the full pipeline, all four methods, both solvers, the verifier, the statistics scripts, and offline tests. And a pilot that runs the parts of TOC that do not need a language model on real data: the solver and the verifier.
      SAY: Not done: the live multi-day comparison with a language model. I did not have enough time to run it and label the errors properly, and I would rather show no number than a rushed one.
      SAY: So for accuracy I use published results. The closest published system to TOC is He-Yueya et al.'s declarative equations plus SymPy, run on the same model and test set as PAL. I use it as the stand-in for TOC's core, and I label every slide with where its numbers come from.
      WATCH: "So you have no TOC accuracy?" Not from my own live run. I have the closest published measurement of the same idea, plus my own pilot of the solver and verifier. The harness is ready; running it is one command per method.
    `,
    body: () => (
      <S kicker="5 | Evaluation plan" title="Where the project stands">
        <Cols split="1fr 1fr" gap={20}>
          <Callout kind="why" title="Done">
            <ul>
              <li>TOC pipeline: route → translate → verify → solve</li>
              <li>Baselines: Direct, CoT, PAL (sandboxed)</li>
              <li>Solvers: SymPy (exact) and Wolfram|Alpha</li>
              <li>Provenance verifier; statistics scripts; 13 offline tests</li>
              <li><b>Pilot</b> of the solver and verifier on 2,638 real problems</li>
            </ul>
          </Callout>
          <Callout kind="warn" title="Not done (time)">
            <ul>
              <li>The live, multi-day LLM comparison (4 methods × 2 datasets × 2 models × 3 runs)</li>
              <li>Hand-labeled error taxonomy</li>
            </ul>
            Accuracy therefore comes from <b>published results</b>. TOC's stand-in: <b>Declarative + SymPy</b> (He-Yueya et al. 2023), the closest published system, same model and test set as PAL.
          </Callout>
        </Cols>
        <div className="chips"><Src kind="published" /><Src kind="offline" /><Src kind="computed" /><Src kind="projected" /></div>
        <div className="small muted">Every results slide carries one of these labels.</div>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 20 Study A */
  {
    title: "Pilot 1: the solver never miscalculates",
    part: "results",
    notes: `
      SAY: Since the live run did not fit in the time I had, I ran a pilot of the parts of TOC that need no language model: the solver and the verifier. Pilot 1 asks: if the translation is perfect, does the rest of TOC work?
      SAY: Every GSM8K reference solution marks each calculation, like "16 minus 3 minus 4 equals 9". I converted those marks into TOC's equation format automatically, with intermediate results turned into variables, and ran them through the real TOC solver and verifier.
      SAY: 1,208 of the 1,319 problems converted cleanly. The rest had marks my converter could not parse, such as percent signs. The solver got all 1,208 right. Zero computation errors. So with a correct translation, TOC's accuracy is limited only by translation, never by arithmetic.
      SAY: The second number calibrates my verifier. Even correct, human-written solutions use a number that is not in the question 15.7% of the time, mostly mental-arithmetic steps the author did not write down, or unit facts. That is the verifier's false-flag rate, and it is the baseline I compare PAL against on the next slide.
      WATCH: "Isn't 100% trivial?" It is expected, and that is the point: a solver turns computation errors from a probability into zero. It also confirms my parser, exact-rational arithmetic and target selection work on 1,208 real problems.
    `,
    body: () => (
      <S kicker="6 | Pilot results" title="Pilot 1: with a correct translation, the solver is always right">
        <Src kind="offline" />
        <Cols split="1fr 1fr 1fr" gap={14}>
          <div className="stat"><div className="stat-num">{pct(SA.solver_accuracy_on_converted)}</div><div className="stat-lab">solver accuracy<br />({SA.solver_correct.toLocaleString()} / {SA.converted.toLocaleString()} oracle translations)</div></div>
          <div className="stat"><div className="stat-num">{pct(SA.converted_rate)}</div><div className="stat-lab">reference solutions converted to TOC equations automatically</div></div>
          <div className="stat"><div className="stat-num warn">{pct(SA.false_flag_rate)}</div><div className="stat-lab">verifier flags on correct human solutions (strict); {pct(1 - SA.grounded_lenient_rate)} lenient</div></div>
        </Cols>
        <Cols split="1.1fr 1fr" gap={18}>
          <Code lang="text" title="GSM8K reference marks -> TOC equations -> SymPy">{`<<16-3-4=9>>  ...  <<9*2=18>>      (reference marks)
r1 = 16 - 3 - 4
r2 = r1 * 2      target r2  ->  SymPy 18 (gold 18)`}</Code>
          <Callout kind="why" title="What this shows">
            TOC's accuracy ceiling is set by <b>translation alone</b>; computation errors are zero. The verifier needs a tolerance: humans also skip writing some steps (most common unexplained numbers: {SA.top_ungrounded_literals.slice(0, 4).map((x) => x[0]).join(", ")}).
          </Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 21 Study B */
  {
    title: "Pilot 2: PAL programs smuggle in numbers",
    part: "results",
    notes: `
      SAY: Pilot 2 is the provenance audit, and it is the new measurement in my project.
      SAY: The GSM-Hard release includes the actual Python program Codex wrote for each of its 1,319 problems using PAL. 97.4% of them are straight-line code, where every line is "variable equals expression", which is already an equation system. So I ran them through exactly the same solver and verifier as TOC.
      SAY: 28.6% of PAL programs contain a number that does not appear in the question. For correct human solutions it was 15.7%. That gap is 12.9 points, z equals 7.7, p below 10 to the minus 10.
      SAY: Many flags are percent conversions: the question says 20% and the code says 0.2. That is a tiny calculation, but it is still the model computing. If I excuse those trivial conversions, the lenient rate is 17.4% for PAL versus 12.9% for humans, still significant, p equals 0.002.
      SAY: So in more than one in six programs, PAL relies on numbers the model produced itself. PAL has no mechanism to detect this. TOC's verifier does.
      WATCH: "All 1,283 programs matched the target, so where's the harm?" GSM-Hard's targets were created by running these same programs, so that match is circular; it only confirms my converter. The point is provenance: these numbers are unchecked model output.
      WATCH: "Isn't writing 0.2 for 20% harmless?" Usually. But it is exactly the kind of silent computation the verifier exists to catch, and the strict and lenient rates are both reported.
    `,
    body: () => (
      <S kicker="6 | Pilot results" title="Pilot 2: PAL code uses numbers that are not in the question">
        <Src kind="offline" />
        <Cols split="1.15fr 1fr" gap={20} align="start">
          <Stack gap={8}>
            <HBars width={640} max={0.35} rows={[
              { label: "PAL programs, strict", value: FC.strict.pal_flag_rate, color: COLORS.pal },
              { label: "Human solutions, strict", value: FC.strict.human_flag_rate, color: "#9aa3b2" },
              { label: "PAL programs, lenient", value: FC.lenient.pal_flag_rate, color: COLORS.pal },
              { label: "Human solutions, lenient", value: FC.lenient.human_flag_rate, color: "#9aa3b2" },
            ]} />
            <div className="small muted">Lenient also accepts one-step conversions of question numbers (20% → 0.2, "a fourth" → 0.25).</div>
          </Stack>
          <Stack gap={12}>
            <Callout kind="warn" title="Difference vs. human baseline">
              Strict: <b>{pts(FC.strict.diff)}</b>, z = {FC.strict.z}, p {pv(FC.strict.p)}<br />
              Lenient: <b>{pts(FC.lenient.diff)}</b>, z = {FC.lenient.z}, p = {pv(FC.lenient.p)}
            </Callout>
            <Callout title="Sample">
              {SB.n.toLocaleString()} Codex-written PAL programs; {SB.converted.toLocaleString()} ({pct(SB.converted_rate)}) straight-line, {SB.solved.toLocaleString()} solved by SymPy. Most common unexplained numbers: {SB.top_ungrounded_literals.slice(0, 6).map((x) => x[0]).join(", ")}.
            </Callout>
            <Callout kind="why">PAL cannot tell which numbers the model computed itself. <b>TOC's verifier can.</b></Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 22 Accuracy */
  {
    title: "Published accuracy, same model",
    part: "compare",
    notes: `
      SAY: Now accuracy. Since I did not run the live comparison, every solid bar here is a published result. Every solid bar is a published result using the same model, Codex, on the same test set, with 95% confidence intervals I computed.
      SAY: On GSM8K: Chain-of-Thought 65.6%, PAL 72.0%, and TOC's core, declarative equations plus SymPy, 69.4%. Both solver-based methods beat letting the model compute.
      SAY: On GSM-Hard, Chain-of-Thought collapses to 23.1% and PAL holds 61.2%. He-Yueya et al. did not run GSM-Hard, so the hatched TOC bar is my projection, not a measurement: TOC computes exactly like PAL, so I assume it loses what PAL loses, 10.8 points, giving 58.6%. My live run will measure it.
      SAY: The strongest published evidence for TOC is on harder algebra. On the ALGEBRA set the declarative approach scores 76.3%, about 20 points above PAL, because equations can be solved in any order while a program has to be written step by step.
      WATCH: If asked why TOC's core is below PAL on GSM8K: 2.6 points, and a two-proportion z-test I computed gives p = 0.14: not statistically significant. PAL over CoT, by contrast, is significant: 6.4 points, Holm-corrected p = 0.002. GSM8K problems are mostly straight-line, which suits code; the declarative advantage appears when problems need real equation solving.
    `,
    body: () => (
      <S kicker="7 | Comparison" title="Accuracy: who computes matters (Codex, published)">
        <div className="chips"><Src kind="published" /><Src kind="computed" /><Src kind="projected" /></div>
        <Bars width={1180} height={300} groups={[
          { label: "GSM8K (n = 1,319)", items: [
            { label: "CoT", value: A("codex_cot_gsm8k").acc, lo: A("codex_cot_gsm8k").lo, hi: A("codex_cot_gsm8k").hi, color: COLORS.cot, tip: `CoT, Codex: 65.6% (95% CI ${ci("codex_cot_gsm8k")})` },
            { label: "PAL", value: A("codex_pal_gsm8k").acc, lo: A("codex_pal_gsm8k").lo, hi: A("codex_pal_gsm8k").hi, color: COLORS.pal, tip: `PAL, Codex: 72.0% (95% CI ${ci("codex_pal_gsm8k")})` },
            { label: "TOC core", value: A("codex_decl_gsm8k").acc, lo: A("codex_decl_gsm8k").lo, hi: A("codex_decl_gsm8k").hi, color: COLORS.toc, tip: `Declarative + SymPy, Codex: 69.4% (95% CI ${ci("codex_decl_gsm8k")})` },
          ] },
          { label: "GSM-Hard (n = 1,319)", items: [
            { label: "CoT", value: A("codex_cot_hard").acc, lo: A("codex_cot_hard").lo, hi: A("codex_cot_hard").hi, color: COLORS.cot },
            { label: "PAL", value: A("codex_pal_hard").acc, lo: A("codex_pal_hard").lo, hi: A("codex_pal_hard").hi, color: COLORS.pal },
            { label: "TOC", value: PROJ, color: COLORS.toc, projected: true, tip: "Projection: 69.4% − 10.8 pts (PAL's drop) = 58.6%. Not measured." },
          ] },
          { label: "ALGEBRA (n = 222)", items: [
            { label: "TOC core", value: A("codex_decl_algebra").acc, lo: A("codex_decl_algebra").lo, hi: A("codex_decl_algebra").hi, color: COLORS.toc, tip: "Declarative + SymPy, Codex: 76.3%; reported as about 20 points above PAL" },
          ] },
        ]} />
        <Cols split="1fr 1fr" gap={14}>
          <Callout title="TOC core = Declarative + SymPy (He-Yueya et al.)">PAL vs CoT: <b>{pts(T("codex_pal_gsm8k", "codex_cot_gsm8k").diff)}</b>, Holm p = {pv(T("codex_pal_gsm8k", "codex_cot_gsm8k").p_holm)}. TOC core vs PAL: {pts(T("codex_decl_gsm8k", "codex_pal_gsm8k").diff)}, p = {pv(T("codex_decl_gsm8k", "codex_pal_gsm8k").p)} (tie). ALGEBRA: <b>about +20 pts over PAL</b>.</Callout>
          <Callout kind="warn" title="* Projected bar">GSM-Hard was not run for the declarative method. Projection = 69.4% + PAL's change (−10.8 pts) = <b>{pct(PROJ)}</b>. Not a measurement.</Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ Comparison */
  {
    title: "TOC compared with PAL and ToRA",
    part: "compare",
    notes: `
      SAY: Pulling it together, TOC against PAL and ToRA.
      SAY: Accuracy: TOC's published stand-in ties PAL on GSM8K, p = 0.14, and is about 20 points above PAL on hard algebra. ToRA is higher, but it needs fine-tuning.
      SAY: The rows below accuracy are where TOC differs by design, and the provenance row is backed by my pilot: over a quarter of PAL's programs contain a number that is not in the question, and nothing in PAL notices. TOC checks every number.
      SAY: The large-numbers cell for TOC is a projection, not a measurement: TOC computes the way PAL does, so I assume it loses what PAL loses on GSM-Hard.
    `,
    body: () => (
      <S kicker="7 | Comparison" title="TOC vs. PAL vs. ToRA">
        <div className="chips"><Src kind="published" /><Src kind="offline" /><Src kind="projected" /></div>
        <Table className="compact" widths={["22%", "26%", "26%", "26%"]} head={["", "PAL", "ToRA", <b>TOC (mine)</b>]} rows={[
          [<b>GSM8K accuracy</b>, "72.0% (Codex)", "84.3% (70B, fine-tuned)", <><b>69.4%</b> stand-in (Codex); tied with PAL, p = {pv(T("codex_decl_gsm8k", "codex_pal_gsm8k").p)}</>],
          [<b>Hard algebra</b>, "about 20 pts below declarative", "n/a", <b>76.3% (ALGEBRA)</b>],
          [<b>Large numbers</b>, "61.2% on GSM-Hard", "n/a", <>projected {pct(PROJ)}</>],
          [<b>Training</b>, "none", <span className="no">fine-tuning + corpus</span>, <span className="yes">none</span>],
          [<b>Provenance check</b>, <span className="no">none: {pct(SB.ungrounded_rate)} of programs flagged</span>, <span className="no">none</span>, <span className="yes">every number verified</span>],
          [<b>Computation errors</b>, "interpreter: none", "tools: none", <span className="yes">solver: 0 / {SA.converted.toLocaleString()} (pilot)</span>],
          [<b>Solver-agnostic</b>, <span className="no">Python only</span>, <span className="no">fixed tools</span>, <span className="yes">SymPy or Wolfram</span>],
        ]} />
      </S>
    ),
  },

  /* ------------------------------------------------------------ Conclusion */
  {
    title: "Conclusion and next steps",
    part: "wrap",
    notes: `
      SAY: To wrap up, what the evidence so far says about each research question, and what I would do next.
      SAY: RQ1, accuracy: handing computation to a tool significantly beats letting the model compute: PAL beats CoT by 6.4 points with the same model. TOC's published stand-in ties PAL on GSM8K and beats it by about 20 points on hard algebra. My own live run is needed to confirm this for TOC.
      SAY: RQ2, reliability: in my pilot the solver made zero computation errors on 1,208 problems, and over a quarter of PAL's programs contain numbers the model computed itself, which only TOC's verifier detects.
      SAY: RQ3, where it helps: large numbers, where CoT loses 42.5 points and PAL 10.8, and problems that need real equation solving.
      SAY: With more time, the first thing I would do is the live run in my plan. The harness is ready. Thank you, happy to take questions.
    `,
    body: () => (
      <S kicker="Wrap up" title="What the evidence says so far">
        <Cols split="1.25fr 1fr" gap={20}>
          <Stack gap={10}>
            <Callout title="RQ1: Accuracy">Tool computation beats LLM computation: PAL − CoT <b>{pts(T("codex_pal_gsm8k", "codex_cot_gsm8k").diff)}</b> (Holm p = {pv(T("codex_pal_gsm8k", "codex_cot_gsm8k").p_holm)}). TOC's stand-in: tied with PAL on GSM8K, about <b>+20 pts</b> on algebra. <span className="muted">Needs my live run to confirm.</span></Callout>
            <Callout title="RQ2: Reliability">Pilot: <b>0 computation errors</b> in {SA.converted.toLocaleString()} problems; <b>{pct(SB.ungrounded_rate)}</b> of PAL programs contain numbers not in the question, which only TOC's verifier catches.</Callout>
            <Callout title="RQ3: Where it helps">Large numbers (CoT <b>{pts(PUB.gsmhard_drop.cot)}</b> vs PAL <b>{pts(PUB.gsmhard_drop.pal)}</b> on GSM-Hard) and problems that need equation solving.</Callout>
          </Stack>
          <Callout kind="why" title="Next steps (with more time)">
            <ul>
              <li>Run the live plan: 4 methods × GSM8K + GSM-Hard, paired tests</li>
              <li>Hand-label errors: translation vs. computation</li>
              <li>Self-repair: send verifier flags back to the translator</li>
              <li>Solver ensemble: SymPy and Wolfram must agree</li>
              <li>Harder sets: ALGEBRA, MATH, GSM-Symbolic</li>
            </ul>
          </Callout>
        </Cols>
      </S>
    ),
  },
  /* ------------------------------------------------------------ 30 References */
  {
    title: "References",
    part: "wrap",
    notes: `
      SAY: References, and all code and data for the offline studies are in my project repository.
    `,
    body: () => (
      <S kicker="References" title="References">
        <ol className="refs">
          <li>Cobbe, K., et al. (2021). Training Verifiers to Solve Math Word Problems. arXiv:2110.14168. (GSM8K)</li>
          <li>Wei, J., et al. (2022). Chain-of-Thought Prompting Elicits Reasoning in Large Language Models. NeurIPS 2022.</li>
          <li>Wang, X., et al. (2023). Self-Consistency Improves Chain of Thought Reasoning in Language Models. ICLR 2023.</li>
          <li>Gao, L., et al. (2023). PAL: Program-aided Language Models. ICML 2023. (GSM-Hard)</li>
          <li>Chen, W., et al. (2023). Program of Thoughts Prompting. TMLR.</li>
          <li>Schick, T., et al. (2023). Toolformer: Language Models Can Teach Themselves to Use Tools. NeurIPS 2023.</li>
          <li>Lyu, Q., et al. (2023). Faithful Chain-of-Thought Reasoning. IJCNLP-AACL 2023.</li>
          <li>He-Yueya, J., Poesia, G., Wang, R. E., Goodman, N. D. (2023). Solving Math Word Problems by Combining Language Models With Symbolic Solvers. NeurIPS 2023 MATH-AI Workshop. arXiv:2304.09102.</li>
          <li>Gou, Z., et al. (2024). ToRA: A Tool-Integrated Reasoning Agent for Mathematical Problem Solving. ICLR 2024.</li>
          <li>Mirzadeh, I., et al. (2025). GSM-Symbolic: Understanding the Limitations of Mathematical Reasoning in Large Language Models. ICLR 2025.</li>
          <li>Holm, S. (1979). A simple sequentially rejective multiple test procedure. Scandinavian Journal of Statistics.</li>
          <li>Meurer, A., et al. (2017). SymPy: symbolic computing in Python. PeerJ Computer Science.</li>
        </ol>
      </S>
    ),
  },
];

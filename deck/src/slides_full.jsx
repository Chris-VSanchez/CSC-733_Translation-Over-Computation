import { S, Cols, Stack, Reveal, Ask, Callout, Steps, Table, Code, C } from "./ui.jsx";
import { Bars, HBars, COLORS } from "./charts.jsx";
import PUB from "./published.json";
import OFF from "./offline.json";

/* CSC 733 course project deck, fully filled in.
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
  /* ------------------------------------------------------------ 1 Cover */
  {
    title: "Translation Over Computation",
    part: "intro",
    notes: `
      SAY: My project asks one question. If a language model is unreliable at arithmetic, why make it do arithmetic at all?
      SAY: In my pipeline the model only translates a word problem into equations. A real math solver, SymPy or Wolfram Alpha, does all the computing, and a verifier checks that the model did not sneak in its own arithmetic.
      SAY: The results in this talk come from three places. Published results for the closest methods, two studies I ran myself that need no language model, and statistics I computed from the published numbers. Each results slide is labeled with its source.
    `,
    body: () => (
      <S className="title-slide">
        <div className="title-kicker">CSC 733 | Course Project</div>
        <h1 className="title-main">Translation Over Computation</h1>
        <div className="title-sub">Routing mathematical evaluation from LLMs to natural mathematical solvers</div>
        <div className="title-row">
          <div className="title-chip"><b>Presented by:</b> Christopher Vasquez Sanchez</div>
          <div className="title-chip"><b>Benchmarks:</b> GSM8K, GSM-Hard, ALGEBRA</div>
          <div className="title-chip"><b>Compared with:</b> CoT, PAL, ToRA</div>
        </div>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 2 Roadmap */
  {
    title: "Roadmap",
    part: "intro",
    notes: `
      SAY: Seven parts. The problem, what others have done, my idea, how I built it, how I test it, what I found, and how it compares.
    `,
    body: () => (
      <S kicker="Roadmap" title="What this talk covers">
        <Cols split="1fr 1fr" gap={28}>
          <Steps items={[
            <><b>The problem:</b> LLMs compute probabilistically</>,
            <><b>Existing research:</b> CoT, PAL, ToRA, and solver-backed methods</>,
            <><b>My approach:</b> the LLM translates, a solver computes</>,
            <><b>Implementation:</b> pipeline, representation, verification</>,
          ]} />
          <Steps start={5} items={[
            <><b>Experimental design:</b> datasets, models, baselines, metrics</>,
            <><b>Results:</b> solver ceiling, provenance audit, accuracy, significance</>,
            <><b>Comparison with prior work</b> and threats to validity</>,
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

  /* ------------------------------------------------------------ 5 Landscape */
  {
    title: "The research landscape",
    part: "prior",
    notes: `
      SAY: Here is the line of work I build on, in order. Purple: the model does the work or writes code. Teal: the closest neighbors, which already hand computation to a solver.
      SAY: I will go through CoT, PAL and ToRA, then be honest about the two teal papers, because they are closest to my idea.
      WATCH: Someone may ask about newer reasoning models. Their hidden reasoning still predicts digits, so the question stays open. GSM-Symbolic (bottom right) shows those models are still fragile.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="How others have attacked LLM math errors">
        <div className="tl">
          <div className="tl-item"><span className="yr">2021</span><b>GSM8K</b>Cobbe et al. 8.5K grade-school word problems, 2 to 8 steps.</div>
          <div className="tl-item"><span className="yr">2022</span><b>Chain-of-Thought</b>Wei et al. The model writes its reasoning, then the answer.</div>
          <div className="tl-item"><span className="yr">2023</span><b>Self-Consistency</b>Wang et al. Sample many chains, take a majority vote.</div>
          <div className="tl-item"><span className="yr">2023</span><b>Toolformer</b>Schick et al. The model learns to call a calculator API.</div>
          <div className="tl-item"><span className="yr">2023</span><b>PAL / PoT</b>Gao et al.; Chen et al. The model writes Python; an interpreter runs it.</div>
          <div className="tl-item close"><span className="yr">2023</span><b>Faithful CoT</b>Lyu et al. Translate to a symbolic language; a deterministic solver answers.</div>
          <div className="tl-item close"><span className="yr">2023</span><b>Declarative + SymPy</b>He-Yueya et al. The model writes equations; SymPy solves them.</div>
          <div className="tl-item"><span className="yr">2024</span><b>ToRA</b>Gou et al. Models trained to interleave reasoning and tool calls.</div>
        </div>
        <Callout title="Also relevant">
          <b>GSM-Symbolic</b> (Mirzadeh et al., ICLR 2025): accuracy drops when only the numbers or names in GSM8K problems change, which suggests pattern matching rather than computation.
        </Callout>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 6 CoT */
  {
    title: "Chain-of-Thought prompting",
    part: "prior",
    notes: `
      SAY: Chain-of-Thought, Wei et al. 2022. Show the model worked examples with reasoning, and it reasons too. Accuracy on GSM8K roughly tripled for PaLM 540B.
      SAY: Self-consistency then samples many chains and votes, which helps again.
      SAY: The limit: the model still does every calculation itself. Better reasoning does not make multiplication deterministic.
      SAY: All three numbers are for the same model, PaLM 540B with 8 examples, as reported by Wei et al. and Wang et al. So the jumps come from the prompting method, not the model.
      WATCH: If asked why self-consistency helps: sampling 40 chains and voting cancels out random slips. That is evidence the errors are partly random noise, which is exactly what a deterministic solver removes.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="Chain-of-Thought: reason first, then answer">
        <Cols split="1fr 1fr" gap={26}>
          <Stack gap={12}>
            <Callout title="Idea (Wei et al., NeurIPS 2022)">Few-shot examples include step-by-step reasoning, so the model writes its steps before the answer.</Callout>
            <Table head={["GSM8K, PaLM 540B", "Accuracy"]} rows={[
              ["Standard prompting", "17.9%"],
              ["Chain-of-Thought", "56.9%"],
              ["CoT + Self-Consistency (Wang et al., 2023)", "74.4%"],
            ]} />
            <div className="small muted">As reported in the original papers.</div>
          </Stack>
          <Stack gap={12}>
            <Callout kind="why" title="Strength">Fixes many reasoning errors: the model plans before answering.</Callout>
            <Callout kind="warn" title="Limit">The LLM <b>still computes every number itself</b>. One slipped digit and the chain is wrong, as on the previous slide.</Callout>
            <Callout title="Role in my study"><b>Baseline 1.</b> Same model, same examples, the model does the arithmetic.</Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 7 PAL */
  {
    title: "PAL: program-aided language models",
    part: "prior",
    notes: `
      SAY: PAL, Gao et al., ICML 2023. Instead of reasoning in English, the model writes a short Python program, and Python computes the answer.
      SAY: With Codex, PAL beat Chain-of-Thought on GSM8K, and the gap was huge on GSM-Hard, a version of GSM8K with large numbers. That is direct evidence that arithmetic is the weak spot.
      SAY: The catch: the program is still an imperative recipe the model has to order correctly, and nothing stops the model from writing a precomputed number into the code.
      SAY: All four numbers come from the PAL paper and use the same model, Codex, for both methods. Same model, same test set, so the gap really is about who does the computing.
      SAY: Look at the right column. Chain-of-Thought loses about two thirds of its accuracy when the numbers get big; PAL loses about a sixth. The reasoning did not get harder, only the arithmetic did. That is the single strongest piece of evidence for my project.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="PAL: the model writes code, Python computes">
        <Cols split="1fr 1fr" gap={26}>
          <Stack gap={12}>
            <Code lang="python" title="PAL-style output (my example)">{`def solution():
    bottles = 37 * 24
    left = bottles - 129
    return left * 3`}</Code>
            <Table head={["Codex, as reported by Gao et al.", "GSM8K", "GSM-Hard"]} rows={[
              ["Chain-of-Thought", "65.6%", "23.1%"],
              ["PAL", "72.0%", "61.2%"],
            ]} />
          </Stack>
          <Stack gap={12}>
            <Callout kind="why" title="Strength">Arithmetic moves to an interpreter. The gain is largest when numbers are large (GSM-Hard: about +40 points).</Callout>
            <Callout kind="warn" title="Limits">
              The model must write a <b>correct, ordered program</b>. Nothing checks that numbers in the code came from the question; the model can still hard-code a value it computed itself.
            </Callout>
            <Callout title="Role in my study"><b>Baseline 2.</b> The strongest simple tool-using method.</Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 8 ToRA */
  {
    title: "ToRA: tool-integrated reasoning",
    part: "prior",
    notes: `
      SAY: ToRA, Gou et al., ICLR 2024. They fine-tune open models to alternate between natural-language reasoning and calls to tools like SymPy, reading each result before the next step.
      SAY: It is strong, but it needs training data and fine-tuning. My method needs no training: just a prompt and an off-the-shelf solver.
      SAY: I do not run ToRA as a baseline; I compare to its reported numbers on the comparison slide.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="ToRA: models trained to call math tools">
        <Cols split="1fr 1fr" gap={26}>
          <Stack gap={12}>
            <Callout title="Idea (Gou et al., ICLR 2024)">Fine-tune open models (LLaMA-2 and CodeLLaMA) on trajectories that interleave reasoning with program and SymPy calls.</Callout>
            <Table head={["As reported", "GSM8K", "MATH"]} rows={[
              ["ToRA-70B", "84.3%", "49.7%"],
              ["ToRA-Code-34B", "80.7%", "50.8%"],
              ["GPT-4, CoT (their comparison)", "92.0%", "42.5%"],
            ]} />
          </Stack>
          <Stack gap={12}>
            <Callout kind="why" title="Strength">Tools are used throughout the reasoning, not just at the end.</Callout>
            <Callout kind="warn" title="Limits">Needs a <b>curated training corpus and fine-tuning</b>. The model still decides when to compute by itself.</Callout>
            <Callout title="Role in my study">Reported-number comparison only. TOC is <b>training-free</b> and works with any model.</Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 9 Closest work */
  {
    title: "The closest prior work",
    part: "prior",
    notes: `
      SAY: Being honest: two papers already separate translation from computation. Faithful CoT translates into a symbolic language and runs a deterministic solver. He-Yueya et al. have the model write declarative equations and solve them with SymPy, which matched PAL on GSM8K and beat it by 20 points on harder algebra problems.
      SAY: So "separate the two" is not new by itself. What is new in my project is on the right.
      WATCH: If someone says "so this has been done": the separation has been done. What has not been done is checking the hand-off. My audit later in the talk shows that 28.6% of PAL's Codex programs contain a number that is not in the question, so the check matters.
      SAY: He-Yueya et al. are especially important for me, because their method is the core of TOC. I use their published numbers as the measured stand-in for TOC's accuracy.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="Two papers already split translation from computation">
        <Cols split="1fr 1fr" gap={22}>
          <Stack gap={12}>
            <Callout title="Faithful CoT (Lyu et al., IJCNLP-AACL 2023)">
              Translate the question into a chain mixing English and a symbolic language (Python, Datalog, PDDL); a <b>deterministic solver</b> derives the answer. "Faithful by construction."
            </Callout>
            <Callout title="Declarative + SymPy (He-Yueya et al., 2023)">
              The model writes <b>variables and equations</b>; SymPy solves them. About equal to PAL on GSM8K; about <b>+20 points over PAL</b> on harder algebra problems (ALGEBRA set).
            </Callout>
          </Stack>
          <Callout kind="why" title="What my project adds">
            <ul>
              <li><b>Verified provenance:</b> a guard that checks every number in the translation came from the question. It measures how often a model sneaks in its own arithmetic.</li>
              <li><b>Solver-agnostic:</b> one representation, two solvers (SymPy and Wolfram|Alpha).</li>
              <li><b>Routing:</b> the model first decides if a question needs computation.</li>
              <li><b>Error decomposition:</b> translation errors vs. computation errors.</li>
              <li><b>Current models:</b> does the gap still exist in 2026 models?</li>
            </ul>
          </Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 10 Gap table */
  {
    title: "Where each method puts the work",
    part: "prior",
    notes: `
      SAY: One table to summarize. Who interprets the problem, who computes, and what checks exist.
      SAY: The bottom row is mine. The model only interprets. The solver only computes. And a verifier checks that hand-off.
    `,
    body: () => (
      <S kicker="2 | Existing research" title="Who interprets, who computes, who checks">
        <Table className="compact" widths={["24%", "16%", "18%", "16%", "13%", "13%"]}
          head={["Method", "Interprets", "Computes", "Provenance check", "Training?", "Solver-agnostic"]}
          rows={[
            ["Chain-of-Thought", "LLM", "LLM", <span className="no">no</span>, "no", "n/a"],
            ["Self-Consistency", "LLM", "LLM (vote)", <span className="no">no</span>, "no", "n/a"],
            ["PAL / PoT", "LLM", "Python", <span className="no">no</span>, "no", <span className="no">no</span>],
            ["Faithful CoT", "LLM", "Solver", <span className="part">by design</span>, "no", <span className="part">per task</span>],
            ["Declarative + SymPy", "LLM", "SymPy", <span className="no">no</span>, "no", <span className="no">no</span>],
            ["ToRA", "LLM", "LLM + tools", <span className="no">no</span>, <b>yes</b>, <span className="no">no</span>],
            [<b>TOC (mine)</b>, <b>LLM</b>, <b>SymPy or Wolfram</b>, <span className="yes">yes</span>, "no", <span className="yes">yes</span>],
          ]} />
        <Callout kind="why">Faithful CoT's answer is deterministic by construction but does not check where the numbers <b>in</b> the translation came from. TOC adds that check.</Callout>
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

  /* ------------------------------------------------------------ 14 Contributions */
  {
    title: "Contributions",
    part: "approach",
    notes: `
      SAY: To be concrete, here is what the project delivers, regardless of which way the results go.
      SAY: A negative result is still a result. If TOC does not beat PAL on modern models, the error breakdown tells us why.
    `,
    body: () => (
      <S kicker="3 | My approach" title="What this project contributes">
        <Steps items={[
          <><b>A training-free TOC pipeline</b> (route → translate → verify → solve) with a solver-agnostic equation representation.</>,
          <><b>A provenance verifier</b> and a new measurement: how often LLMs write precomputed numbers into "tool" inputs.</>,
          <><b>A controlled comparison</b> of Direct, CoT, PAL and TOC: same model, same four examples, same grader, paired statistics.</>,
          <><b>An error decomposition</b>: which error types each method removes, and on which problems (step count, number size).</>,
          <><b>Open, reproducible code</b>: one command per experiment, resumable runs, all statistics scripted.</>,
        ]} />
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

  /* ------------------------------------------------------------ 17 Solver code */
  {
    title: "Implementation: the solver step",
    part: "impl",
    notes: `
      SAY: The SymPy step in a few lines. Parse every equation, collect the variables, solve the whole system, and pull out the target.
      SAY: If there is no solution, or more than one, that is a translation failure and it is recorded as such, not silently guessed.
    `,
    body: () => (
      <S kicker="4 | Implementation" title="The solver step (SymPy backend)">
        <Cols split="1.25fr 1fr" gap={22}>
          <Code lang="python" title="toc/solvers.py (simplified)">{`def solve_sympy(equations, target):
    eqs, symbols = parse_equations(equations)
    if target not in symbols:
        raise SolverError("target not in equations")
    sols = sp.solve(eqs, list(symbols.values()),
                    dict=True)
    values = {s[symbols[target]] for s in sols}
    values = {v for v in values if v.is_real}
    if len(values) != 1:
        raise SolverError("no unique solution")
    return float(values.pop())`}</Code>
          <Stack gap={12}>
            <Callout title="Failure categories recorded">
              <C>bad_translation</C> (not valid JSON) · <C>solver_error</C> (unparseable, unsolvable, ambiguous) · <C>router_said_not_math</C> · <C>api</C>
            </Callout>
            <Callout kind="why" title="Two numbers for TOC">
              <b>TOC (strict):</b> failures count as wrong. <b>TOC + fallback:</b> use the CoT answer when the pipeline fails. Only the strict number is the headline.
            </Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 18 Evidence plan */
  {
    title: "How the evaluation works",
    part: "design",
    notes: `
      SAY: Before the results, here is exactly where each number comes from, because they come from three different places.
      SAY: First, published results. The fairest comparison in the literature is the Codex family: Chain-of-Thought, PAL, and He-Yueya et al.'s declarative-equations-plus-SymPy method were all run with the same model, code-davinci-002, on the same GSM8K test set. Declarative plus SymPy is TOC's core: the model writes equations, a solver solves them. So I use it as the measured stand-in for TOC's accuracy.
      SAY: Second, two studies I ran myself that need no language model at all. They test the parts that are new in TOC: the solver and the provenance verifier.
      SAY: Third, statistics computed from the published numbers: confidence intervals, z-tests, effect sizes and a power analysis.
      WATCH: If asked "did you run TOC end to end with an LLM?": the harness is built and tested; the full live run is the next step, and slide 27 shows how many problems it needs to detect the gaps we expect. Everything on the results slides is measured by someone, either the paper authors or me, except one bar marked as a projection.
    `,
    body: () => (
      <S kicker="5 | Evaluation" title="Three sources of evidence">
        <Cols split="1fr 1fr 1fr" gap={16}>
          <Callout title="1. Published, same model">
            <b>Codex</b> (code-davinci-002) on the <b>same 1,319 GSM8K problems</b>:
            <ul><li>CoT and PAL (Gao et al. 2023)</li><li><b>Declarative + SymPy</b> (He-Yueya et al. 2023) = <b>TOC's core</b></li></ul>
            Plus ToRA and GPT-4 numbers (Gou et al. 2024).
          </Callout>
          <Callout kind="why" title="2. My offline studies">
            No LLM, fully reproducible:
            <ul><li><b>Study A:</b> TOC solver + verifier on 1,319 reference solutions</li><li><b>Study B:</b> provenance audit of 1,319 PAL programs written by Codex</li></ul>
          </Callout>
          <Callout title="3. Computed statistics">
            From the published accuracies:
            <ul><li>95% Wilson intervals</li><li>Two-proportion z-tests, Holm-corrected</li><li>Cohen's h effect sizes</li><li>Power analysis</li></ul>
          </Callout>
        </Cols>
        <Table className="compact" widths={["22%", "78%"]} head={["Benchmark", "What it tests"]} rows={[
          [<b>GSM8K</b>, "1,319 grade-school word problems, 2 to 8 steps (Cobbe et al. 2021)"],
          [<b>GSM-Hard</b>, "The same 1,319 problems with large numbers swapped in (Gao et al. 2023): pure arithmetic stress"],
          [<b>ALGEBRA</b>, "222 harder algebra word problems from textbooks (He-Yueya et al. 2023)"],
        ]} />
      </S>
    ),
  },

  /* ------------------------------------------------------------ 19 Stats methods */
  {
    title: "Statistical methods",
    part: "design",
    notes: `
      SAY: Papers publish accuracies, not per-problem answers. That limits which tests are valid.
      SAY: With only two accuracies on the same test set, I use a two-proportion z-test. It treats the two runs as independent, which makes it conservative: if the real data are paired, the true p-value is even smaller. So a significant result here is trustworthy; a non-significant one may just be low power.
      SAY: Cohen's h is the effect size for proportions. Rough guide: 0.2 is small, 0.5 medium, 0.8 large.
      SAY: Holm's correction adjusts the p-values because I run seven comparisons. Without it, one in twenty comparisons would look significant by chance.
      WATCH: "Why not McNemar?" McNemar needs to know which problems each method got right. Only my own live run has that, and the harness already computes McNemar and Cochran's Q for it.
    `,
    body: () => (
      <S kicker="5 | Evaluation" title="How differences are tested">
        <Table className="compact" widths={["24%", "44%", "32%"]} head={["Measure", "What it answers", "Method"]} rows={[
          [<b>Accuracy interval</b>, "How precise is each reported accuracy?", "95% Wilson interval (n = test size)"],
          [<b>Difference test</b>, "Is method A really better than method B?", "Two-proportion z-test (conservative)"],
          [<b>Multiple tests</b>, "Am I fooled by running 7 tests?", "Holm step-down correction"],
          [<b>Effect size</b>, "Is the difference big enough to matter?", "Cohen's h (0.2 small, 0.5 medium, 0.8 large)"],
          [<b>Provenance</b>, "Do translations contain numbers not in the question?", "Grounding check; z-test on flag rates"],
          [<b>Power</b>, "How many problems would a new study need?", "Sample size for 80% power, α = 0.05"],
        ]} />
        <Callout kind="why" title="Why conservative is fine here">Papers report accuracies, not per-problem answers, so a paired test (McNemar) is impossible. The unpaired z-test overstates the noise; anything it calls significant would also be significant with paired data.</Callout>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 20 Study A */
  {
    title: "Result 1: the solver never miscalculates",
    part: "results",
    notes: `
      SAY: Study A asks: if the translation is perfect, does the rest of TOC work?
      SAY: Every GSM8K reference solution marks each calculation, like "16 minus 3 minus 4 equals 9". I converted those marks into TOC's equation format automatically, with intermediate results turned into variables, and ran them through the real TOC solver and verifier.
      SAY: 1,208 of the 1,319 problems converted cleanly. The rest had marks my converter could not parse, such as percent signs. The solver got all 1,208 right. Zero computation errors. So with a correct translation, TOC's accuracy is limited only by translation, never by arithmetic.
      SAY: The second number calibrates my verifier. Even correct, human-written solutions use a number that is not in the question 15.7% of the time, mostly mental-arithmetic steps the author did not write down, or unit facts. That is the verifier's false-flag rate, and it is the baseline I compare PAL against on the next slide.
      WATCH: "Isn't 100% trivial?" It is expected, and that is the point: a solver turns computation errors from a probability into zero. It also confirms my parser, exact-rational arithmetic and target selection work on 1,208 real problems.
    `,
    body: () => (
      <S kicker="6 | Results" title="Study A: with a correct translation, the solver is always right">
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
    title: "Result 2: PAL programs smuggle in numbers",
    part: "results",
    notes: `
      SAY: Study B is the provenance audit, and it is the new measurement in my project.
      SAY: The GSM-Hard release includes the actual Python program Codex wrote for each of its 1,319 problems using PAL. 97.4% of them are straight-line code, where every line is "variable equals expression", which is already an equation system. So I ran them through exactly the same solver and verifier as TOC.
      SAY: 28.6% of PAL programs contain a number that does not appear in the question. For correct human solutions it was 15.7%. That gap is 12.9 points, z equals 7.7, p below 10 to the minus 10.
      SAY: Many flags are percent conversions: the question says 20% and the code says 0.2. That is a tiny calculation, but it is still the model computing. If I excuse those trivial conversions, the lenient rate is 17.4% for PAL versus 12.9% for humans, still significant, p equals 0.002.
      SAY: So in more than one in six programs, PAL relies on numbers the model produced itself. PAL has no mechanism to detect this. TOC's verifier does.
      WATCH: "All 1,283 programs matched the target, so where's the harm?" GSM-Hard's targets were created by running these same programs, so that match is circular; it only confirms my converter. The point is provenance: these numbers are unchecked model output.
      WATCH: "Isn't writing 0.2 for 20% harmless?" Usually. But it is exactly the kind of silent computation the verifier exists to catch, and the strict and lenient rates are both reported.
    `,
    body: () => (
      <S kicker="6 | Results" title="Study B: PAL code uses numbers that are not in the question">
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
    title: "Result 3: accuracy, same model",
    part: "results",
    notes: `
      SAY: Now accuracy. Every solid bar is a published result using the same model, Codex, on the same test set, with 95% confidence intervals I computed.
      SAY: On GSM8K: Chain-of-Thought 65.6%, PAL 72.0%, and TOC's core, declarative equations plus SymPy, 69.4%. Both solver-based methods beat letting the model compute.
      SAY: On GSM-Hard, Chain-of-Thought collapses to 23.1% and PAL holds 61.2%. He-Yueya et al. did not run GSM-Hard, so the hatched TOC bar is my projection, not a measurement: TOC computes exactly like PAL, so I assume it loses what PAL loses, 10.8 points, giving 58.6%. My live run will measure it.
      SAY: The strongest published evidence for TOC is on harder algebra. On the ALGEBRA set the declarative approach scores 76.3%, about 20 points above PAL, because equations can be solved in any order while a program has to be written step by step.
      WATCH: If asked why TOC's core is below PAL on GSM8K: 2.6 points, and the next slide shows it is not statistically significant. GSM8K problems are mostly straight-line, which suits code; the declarative advantage appears when problems need real equation solving.
    `,
    body: () => (
      <S kicker="6 | Results" title="Accuracy: who computes matters (Codex, published)">
        <div className="chips"><Src kind="published" /><Src kind="projected" /></div>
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
          <Callout title="TOC core = Declarative + SymPy">He-Yueya et al. 2023: LLM writes equations, SymPy solves. Mean of 3 runs (SD 0.65 on GSM8K). On ALGEBRA: <b>about +20 points over PAL</b>.</Callout>
          <Callout kind="warn" title="* Projected bar">GSM-Hard was not run for the declarative method. Projection = 69.4% + PAL's change (−10.8 pts) = <b>{pct(PROJ)}</b>. Not a measurement.</Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 23 Significance */
  {
    title: "Result 4: statistical comparison",
    part: "results",
    notes: `
      SAY: Which differences are real? Seven comparisons, all Holm-corrected.
      SAY: Row 1: PAL beats CoT by 6.4 points with the same model, Holm p = 0.002. Computing outside the model is significantly better.
      SAY: Row 2: TOC's core beats CoT by 3.8 points, raw p = 0.037, but after Holm correction p = 0.077, so I call it suggestive, not significant, with this conservative test.
      SAY: Row 3: TOC's core versus PAL: −2.6 points, p = 0.14. Not significant. The two solver-based methods are statistically tied on GSM8K.
      SAY: Row 4: on GSM-Hard the PAL-over-CoT gap is 38.1 points with a large effect size, h = 0.79. That is the arithmetic effect, at full strength.
      SAY: Rows 5 and 6: with GPT-4, the tool gain on GSM8K shrinks to 2.2 points, but on the harder MATH benchmark it is 9.3 points and highly significant. Tools matter more as problems get harder.
      WATCH: "Is TOC better than PAL?" On accuracy alone, the published evidence says tied on GSM8K and better on algebra. My argument is accuracy that is tied or better, plus verified provenance, which PAL lacks.
    `,
    body: () => {
      const rows = PUB.tests.map((t) => [
        <span className="small">{t.question}</span>, <b>{pts(t.diff)}</b>, t.z.toFixed(2), pv(t.p), <b className={t.p_holm < 0.05 ? "yes" : "no"}>{pv(t.p_holm)}</b>, t.h.toFixed(2),
      ]);
      return (
        <S kicker="6 | Results" title="Which differences are statistically significant?">
          <Src kind="computed" />
          <Table className="compact" widths={["46%", "11%", "8%", "11%", "13%", "11%"]} head={["Comparison (A vs B)", "Δ (A − B)", "z", "p", "Holm p", "Cohen's h"]} rows={rows} />
          <Callout kind="why" title="Reading it">Green Holm p = significant at α = 0.05 after correcting for 7 tests. The ToRA row compares different models and is shown for scale only.</Callout>
        </S>
      );
    },
  },

  /* ------------------------------------------------------------ 24 ToRA */
  {
    title: "Result 5: TOC vs ToRA and stronger models",
    part: "results",
    notes: `
      SAY: How does this compare with ToRA, the strongest tool-using method in my review?
      SAY: ToRA-70B reaches 84.3% on GSM8K, well above every Codex method. But it is a fine-tuned 70-billion-parameter model trained on curated tool-use trajectories. TOC and PAL need no training at all, only a prompt, so the fair reading is: training adds accuracy, at the cost of building a training corpus and fine-tuning.
      SAY: The GPT-4 rows from the ToRA paper show a trend. As the base model gets stronger, the tool gain on easy problems shrinks, from 6.4 points with Codex to 2.2 with GPT-4. But on MATH it stays large: 9.3 points.
      SAY: So the case for TOC is strongest on harder problems and smaller models, and those are where my live run should focus.
      WATCH: "Why not fine-tune like ToRA?" TOC is training-free by design, so it works with any model, including closed ones. TOC-style translations could become ToRA-style training data later.
    `,
    body: () => (
      <S kicker="6 | Results" title="TOC vs. ToRA, and what changes with stronger models">
        <Src kind="published" />
        <Table className="compact" widths={["30%", "18%", "13%", "13%", "26%"]} head={["Method (model)", "Training needed", "GSM8K", "MATH", "Who computes"]} rows={[
          ["CoT (Codex)", "none", "65.6%", "n/a", "LLM"],
          ["PAL (Codex)", "none", "72.0%", "n/a", "Python"],
          [<b>TOC core: Declarative + SymPy (Codex)</b>, "none", <b>69.4%</b>, "n/a", <b>SymPy</b>],
          ["CoT (GPT-4)", "none", "92.0%", "42.5%", "LLM"],
          ["PAL (GPT-4)", "none", "94.2%", "51.8%", "Python"],
          ["ToRA-Code-7B", <b>fine-tuned</b>, "72.6%", "44.6%", "LLM + tools"],
          ["ToRA-Code-34B", <b>fine-tuned</b>, "80.7%", "50.8%", "LLM + tools"],
          ["ToRA-70B", <b>fine-tuned</b>, "84.3%", "49.7%", "LLM + tools"],
        ]} />
        <Cols split="1fr 1fr" gap={14}>
          <Callout title="Tool gain shrinks on easy problems…">PAL − CoT on GSM8K: <b>+6.4 pts</b> (Codex) → <b>+2.2 pts</b> (GPT-4)</Callout>
          <Callout kind="why" title="…but not on hard ones">PAL − CoT on MATH (GPT-4): <b>+9.3 pts</b>, p &lt; 10⁻¹⁰. ToRA-Code-7B (fine-tuned, 7B) matches PAL-Codex on GSM8K.</Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 25 Where it helps */
  {
    title: "Result 6: which problems benefit most",
    part: "results",
    notes: `
      SAY: Research question 3: which problems benefit most from handing computation to a solver?
      SAY: Left: the drop from GSM8K to GSM-Hard. Same problems, same reasoning, only bigger numbers. Chain-of-Thought loses 42.5 points; PAL loses 10.8. The 31.7-point difference is the cost of the model doing arithmetic itself.
      SAY: Right: the ablation in He-Yueya et al. When the same declarative equations were used without SymPy, accuracy was reported at 22.4%; with SymPy, 69.4%. Same translations, different computer. That is the cleanest single demonstration of "translation over computation" in the literature.
      SAY: And on ALGEBRA, problems that need real equation solving, the declarative approach is about 20 points above PAL.
      SAY: So the answer to RQ3: large numbers, and problems that need equations to be solved rather than steps to be followed.
    `,
    body: () => (
      <S kicker="6 | Results" title="Which problems benefit most?">
        <div className="chips"><Src kind="published" /><Src kind="computed" /></div>
        <Cols split="1fr 1fr" gap={22} align="start">
          <Stack gap={8}>
            <div className="chart-title">Accuracy lost going from GSM8K to GSM-Hard (bigger numbers only)</div>
            <HBars width={560} max={0.5} labelW={170} rows={[
              { label: "CoT (Codex)", value: -PUB.gsmhard_drop.cot, color: COLORS.cot, note: "65.6% → 23.1%: −42.5 pts" },
              { label: "PAL (Codex)", value: -PUB.gsmhard_drop.pal, color: COLORS.pal, note: "72.0% → 61.2%: −10.8 pts" },
            ]} />
            <Callout kind="warn">When the LLM computes, large numbers cost <b>{pts(-PUB.gsmhard_drop.cot + PUB.gsmhard_drop.pal).replace("+", "")} more</b>.</Callout>
          </Stack>
          <Stack gap={10}>
            <div className="chart-title">Same equations, different "computer" (He-Yueya et al., GSM8K)</div>
            <Table className="compact" widths={["70%", "30%"]} head={["Declarative variant (Codex)", "GSM8K"]} rows={[
              ["3-shot + principles + SymPy", <b>69.4%</b>],
              ["3-shot, no principles + SymPy", "66.0%"],
              ["8-shot + SymPy", "64.7%"],
              ["Principles, no SymPy (model answers itself)", <b className="no">22.4%</b>],
            ]} />
            <Callout kind="why">Hard algebra (ALGEBRA set): declarative + SymPy <b>76.3%</b>, about <b>+20 pts over PAL</b>.</Callout>
          </Stack>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 26 Comparison summary */
  {
    title: "TOC compared with PAL and ToRA",
    part: "compare",
    notes: `
      SAY: Pulling it together. Accuracy: on GSM8K, TOC's core is statistically tied with PAL and above CoT; on hard algebra it is about 20 points above PAL. ToRA is higher, but needs fine-tuning.
      SAY: Provenance is where TOC is different from everything else. PAL's programs contain unexplained numbers 17 to 29 percent of the time and nothing notices. TOC checks every number.
      SAY: TOC is also the only method here that can swap its solver: the same equations go to SymPy or to Wolfram Alpha.
    `,
    body: () => (
      <S kicker="7 | Comparison" title="TOC vs. PAL vs. ToRA">
        <Table className="compact" widths={["22%", "26%", "26%", "26%"]} head={["", "PAL", "ToRA", <b>TOC (mine)</b>]} rows={[
          [<b>GSM8K accuracy</b>, "72.0% (Codex)", "84.3% (70B, fine-tuned)", <><b>69.4%</b> core (Codex); tied with PAL, p = {pv(T("codex_decl_gsm8k", "codex_pal_gsm8k").p)}</>],
          [<b>Hard algebra</b>, "about 20 pts below declarative", "n/a", <b>76.3% (ALGEBRA)</b>],
          [<b>Large numbers</b>, "61.2% on GSM-Hard", "n/a", <>projected {pct(PROJ)} (solver arithmetic, as PAL)</>],
          [<b>Training</b>, "none", <span className="no">fine-tuning + corpus</span>, <span className="yes">none</span>],
          [<b>Provenance check</b>, <span className="no">none: {pct(SB.ungrounded_rate)} of programs flagged</span>, <span className="no">none</span>, <span className="yes">every number verified</span>],
          [<b>Computation errors</b>, "interpreter: none", "tools: none", <span className="yes">solver: 0 / {SA.converted.toLocaleString()} (Study A)</span>],
          [<b>Solver-agnostic</b>, <span className="no">Python only</span>, <span className="no">fixed tools</span>, <span className="yes">SymPy or Wolfram</span>],
          [<b>Order of steps</b>, "must be written in order", "interleaved", <span className="yes">declarative, any order</span>],
        ]} />
      </S>
    ),
  },

  /* ------------------------------------------------------------ 27 Power / next run */
  {
    title: "What my live run adds",
    part: "compare",
    notes: `
      SAY: The next step is running the full TOC pipeline live, and the power analysis tells me how big it has to be.
      SAY: To detect a 2.6-point gap like TOC versus PAL with an unpaired test needs about 4,800 problems per method, more than GSM8K has. That is why the live run uses paired McNemar tests: every method answers the same problems, which needs far fewer, and why it uses GSM8K and GSM-Hard together with three runs each.
      SAY: The live run will measure the three things published work cannot: TOC's GSM-Hard accuracy instead of my projection, how often a modern model's translations are flagged by the verifier, and the error breakdown by type.
    `,
    body: () => (
      <S kicker="7 | Comparison" title="Power analysis, and what the live run measures">
        <Src kind="computed" />
        <Table className="compact" widths={["50%", "50%"]} head={["To detect, with 80% power (α = 0.05, unpaired)", "Problems needed per method"]} rows={[
          ["2.6 pts at about 70% accuracy (TOC core vs PAL)", <b>{PUB.power["detect_2.6pts_at_70pct"].toLocaleString()}</b>],
          ["5 pts at about 70% accuracy", <b>{PUB.power["detect_5pts_at_70pct"].toLocaleString()}</b>],
          ["2 pts at about 93% accuracy (GPT-4 level)", <b>{PUB.power["detect_2pts_at_93pct"].toLocaleString()}</b>],
        ]} />
        <Cols split="1fr 1fr" gap={16}>
          <Callout kind="why" title="Design consequence">GSM8K has only 1,319 problems, so small gaps need <b>paired</b> tests (McNemar): every method answers the same problems. The harness already does this.</Callout>
          <Callout title="Live run measures">
            <ul><li>TOC on GSM-Hard (replaces the projection)</li><li>Verifier flag rate for modern models</li><li>Error types: arithmetic vs. translation</li></ul>
          </Callout>
        </Cols>
      </S>
    ),
  },

  /* ------------------------------------------------------------ 28 Threats */
  {
    title: "Threats to validity",
    part: "compare",
    notes: `
      SAY: Every study has weaknesses. Here are mine and what limits each one.
      SAY: The biggest: TOC's accuracy is taken from the closest published method, which lacks my router and verifier. Those components only reject or flag translations, so they cannot raise plain accuracy; they make the answer trustworthy.
      SAY: Second, GSM8K has been public since 2021, so models may have seen it; GSM-Hard's new numbers make memorized answers useless.
      SAY: Third, the verifier itself: Study A shows it flags 13 to 16% of correct human solutions, so a flag means "check this", not "wrong".
    `,
    body: () => (
      <S kicker="7 | Comparison" title="Threats to validity">
        <Table className="compact" widths={["25%", "42%", "33%"]} head={["Threat", "Why it matters", "How it is handled"]} rows={[
          [<b>Proxy for TOC accuracy</b>, "Declarative + SymPy lacks my router and verifier", "Those parts only flag or reject; live run measures full TOC"],
          [<b>Unpaired tests</b>, "Published results give accuracies, not per-problem answers", "Conservative z-test; paired McNemar in live run"],
          [<b>GSM-Hard projection</b>, "TOC's GSM-Hard bar is not measured", "Marked as projection; method stated"],
          [<b>Verifier false flags</b>, `${pct(SA.false_flag_rate)} of correct human solutions flagged`, "Strict + lenient modes; flag = review"],
          [<b>Circular GSM-Hard targets</b>, "Targets were made by running PAL programs", "Study B measures provenance, not accuracy"],
          [<b>Contamination</b>, "GSM8K public since 2021", "GSM-Hard numbers are new"],
          [<b>Model era</b>, "Codex is retired; GPT-4 results differ", "Compare gaps within one model"],
        ]} />
      </S>
    ),
  },

  /* ------------------------------------------------------------ 29 Conclusion */
  {
    title: "Conclusion",
    part: "wrap",
    notes: `
      SAY: To wrap up, one answer per research question.
      SAY: RQ1, accuracy: handing computation to a solver significantly beats letting the model compute: PAL beats CoT by 6.4 points with the same model. TOC's core beats CoT by 3.8 points, ties PAL on GSM8K and beats it by about 20 points on hard algebra.
      SAY: RQ2, reliability: the solver made zero computation errors on 1,208 problems, and my audit found PAL programs contain unexplained numbers 17 to 29 percent of the time, which only TOC's verifier detects.
      SAY: RQ3, where it helps: large numbers, where CoT loses 42.5 points and solver methods about 11, and problems that need equation solving.
      SAY: Thank you. Happy to take questions.
    `,
    body: () => (
      <S kicker="Wrap up" title="Conclusion">
        <Cols split="1.25fr 1fr" gap={20}>
          <Stack gap={10}>
            <Callout title="RQ1: Accuracy">Solver-based computation beats LLM computation: PAL − CoT <b>{pts(T("codex_pal_gsm8k", "codex_cot_gsm8k").diff)}</b> (Holm p = {pv(T("codex_pal_gsm8k", "codex_cot_gsm8k").p_holm)}). TOC's core: <b>{pts(T("codex_decl_gsm8k", "codex_cot_gsm8k").diff)}</b> vs CoT, tied with PAL on GSM8K, about <b>+20 pts</b> over PAL on algebra.</Callout>
            <Callout title="RQ2: Reliability">Solver: <b>0 computation errors</b> in {SA.converted.toLocaleString()} problems. PAL programs: <b>{pct(SB.ungrounded_rate)}</b> contain unexplained numbers ({pct(1 - SB.grounded_lenient_rate)} lenient), which only TOC's verifier catches.</Callout>
            <Callout title="RQ3: Where it helps">Large numbers (CoT <b>{pts(PUB.gsmhard_drop.cot)}</b> vs PAL <b>{pts(PUB.gsmhard_drop.pal)}</b> on GSM-Hard) and problems needing equation solving.</Callout>
          </Stack>
          <Callout kind="why" title="Next steps">
            <ul>
              <li>Live TOC run on GSM8K + GSM-Hard with a current model (harness built and tested)</li>
              <li>Solver ensemble: SymPy and Wolfram must agree</li>
              <li>Self-repair: send verifier flags back to the translator</li>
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

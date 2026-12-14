"""LLM backends. Every call returns the same record shape so methods stay backend-agnostic.

  anthropic  Claude via the official Anthropic SDK (credentials: `ant auth login` or ANTHROPIC_API_KEY)
  ollama     a local open model through Ollama's own REST API (http://localhost:11434)
  mock       no network; fakes replies from the gold answer. ONLY for testing the plumbing.
             Mock results are meaningless and must never go in your slides.
"""
import json
import os
import random
import time
import urllib.request

from . import prompts


class LLMResult(dict):
    """keys: text, input_tokens, output_tokens, latency_s, stop_reason, error"""


class AnthropicLLM:
    def __init__(self, model, effort="low", thinking="default", max_tokens=8000):
        import anthropic  # imported lazily so the mock backend needs no SDK

        self.anthropic = anthropic
        self.client = anthropic.Anthropic(max_retries=4)
        self.model = model
        self.effort = effort
        self.thinking = thinking
        self.max_tokens = max_tokens

    def __call__(self, system, messages):
        # cache_control: the system prompt + 4 examples are identical on every call of a method,
        # so automatic prompt caching makes repeat input much cheaper (silently skipped if the
        # prefix is below the model's minimum cacheable length).
        kwargs = dict(model=self.model, max_tokens=self.max_tokens, system=system, messages=messages,
                      cache_control={"type": "ephemeral"})
        if self.effort:
            kwargs["output_config"] = {"effort": self.effort}
        if self.thinking == "off":
            # Accepted on e.g. claude-haiku-5-5 at effort <= high; claude-opus-5-5 rejects it (400).
            kwargs["thinking"] = {"type": "disabled"}
        t0 = time.time()
        try:
            r = self.client.messages.create(**kwargs)
        except self.anthropic.BadRequestError as e:
            return LLMResult(text="", input_tokens=0, output_tokens=0, latency_s=time.time() - t0,
                             stop_reason="error", error=f"bad request: {e.message}")
        except self.anthropic.APIStatusError as e:
            return LLMResult(text="", input_tokens=0, output_tokens=0, latency_s=time.time() - t0,
                             stop_reason="error", error=f"api {e.status_code}: {e.message}")
        except self.anthropic.APIConnectionError as e:
            return LLMResult(text="", input_tokens=0, output_tokens=0, latency_s=time.time() - t0,
                             stop_reason="error", error=f"connection: {e}")
        text = "".join(b.text for b in r.content if b.type == "text")
        u = r.usage
        return LLMResult(
            text=text,
            input_tokens=u.input_tokens + (u.cache_read_input_tokens or 0) + (u.cache_creation_input_tokens or 0),
            output_tokens=r.usage.output_tokens,
            latency_s=time.time() - t0,
            stop_reason=r.stop_reason,  # "refusal" is recorded and scored as a failure
            error=None,
        )


class OllamaLLM:
    def __init__(self, model, temperature=0.0, host=None, max_tokens=2048):
        self.model = model
        self.temperature = temperature
        self.host = host or os.environ.get("OLLAMA_HOST", "http://localhost:11434")
        self.max_tokens = max_tokens

    def __call__(self, system, messages):
        body = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, *messages],
            "stream": False,
            "options": {"temperature": self.temperature, "num_predict": self.max_tokens},
        }
        req = urllib.request.Request(f"{self.host}/api/chat", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"})
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                d = json.loads(r.read())
        except Exception as e:  # noqa: BLE001
            return LLMResult(text="", input_tokens=0, output_tokens=0, latency_s=time.time() - t0,
                             stop_reason="error", error=str(e))
        return LLMResult(
            text=d.get("message", {}).get("content", ""),
            input_tokens=d.get("prompt_eval_count", 0),
            output_tokens=d.get("eval_count", 0),
            latency_s=time.time() - t0,
            stop_reason=d.get("done_reason", "stop"),
            error=None,
        )


class MockLLM:
    """Plumbing test only. Looks up the gold answer and is 'right' with a per-method probability."""

    P = {"direct": 0.70, "cot": 0.85, "pal": 0.88, "toc": 0.90}

    def __init__(self, gold_lookup, seed=0):
        self.gold = gold_lookup
        self.rng = random.Random(seed)

    def __call__(self, system, messages):
        q = messages[-1]["content"]
        g = self.gold.get(q, 0)
        method = {prompts.DIRECT_SYSTEM: "direct", prompts.COT_SYSTEM: "cot",
                  prompts.PAL_SYSTEM: "pal", prompts.TOC_SYSTEM: "toc"}[system]
        v = g if self.rng.random() < self.P[method] else g + self.rng.choice([-10, -1, 1, 2, 10])
        v = int(v) if float(v).is_integer() else v
        if method in ("direct", "cot"):
            text = f"Some reasoning.\nAnswer: {v}"
        elif method == "pal":
            text = f"```python\ndef solution():\n    return {v}\n```"
        else:
            text = "```json\n" + json.dumps({"is_math": True, "equations": [f"a = {v}", "b = a * 1"], "target": "b"}) + "\n```"
        return LLMResult(text=text, input_tokens=600, output_tokens=60, latency_s=0.01,
                         stop_reason="end_turn", error=None)


def make_llm(backend, model, **kw):
    if backend == "anthropic":
        return AnthropicLLM(model, effort=kw.get("effort"), thinking=kw.get("thinking", "default"))
    if backend == "ollama":
        return OllamaLLM(model, temperature=kw.get("temperature", 0.0))
    if backend == "mock":
        return MockLLM(kw["gold_lookup"], seed=kw.get("seed", 0))
    raise ValueError(backend)

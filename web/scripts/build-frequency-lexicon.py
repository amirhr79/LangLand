#!/usr/bin/env python3
"""Generate the bundled English frequency lexicon from wordfreq's licensed data.

Install the pinned generator dependency with:
  python3 -m venv .venv-frequency
  .venv-frequency/bin/pip install wordfreq==3.1.1
  .venv-frequency/bin/python scripts/build-frequency-lexicon.py
"""
from __future__ import annotations

import json
import re
from importlib.metadata import version
from pathlib import Path

from wordfreq import top_n_list

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "english-frequency.json"
TARGET_SIZE = 5_000
CANDIDATES = 30_000
WORD = re.compile(r"^[a-z]+$")
IRREGULAR = {
    "am": "be", "are": "be", "is": "be", "was": "be", "were": "be", "been": "be", "being": "be",
    "has": "have", "had": "have", "does": "do", "did": "do", "done": "do",
    "goes": "go", "went": "go", "gone": "go", "got": "get", "gotten": "get",
    "saw": "see", "seen": "see", "wrote": "write", "written": "write",
    "took": "take", "taken": "take", "gave": "give", "given": "give",
    "made": "make", "knew": "know", "known": "know", "thought": "think",
    "bought": "buy", "brought": "bring", "found": "find", "felt": "feel",
    "left": "leave", "kept": "keep", "held": "hold", "told": "tell",
    "said": "say", "paid": "pay", "stood": "stand", "understood": "understand",
    "men": "man", "women": "woman", "children": "child", "people": "person",
    "mice": "mouse", "teeth": "tooth", "feet": "foot", "better": "good", "best": "good",
    "worse": "bad", "worst": "bad",
}
KEEP_AS_IS = {"news", "series", "species", "business", "address", "unless", "always", "perhaps"}


def candidates(word: str):
    """Conservative inflection candidates; only use a candidate present in source vocabulary."""
    if word in IRREGULAR:
        yield IRREGULAR[word]
    if word in KEEP_AS_IS or len(word) < 4:
        return
    if word.endswith("ies") and len(word) > 4:
        yield word[:-3] + "y"
    if word.endswith("ves"):
        yield word[:-3] + "f"
        yield word[:-3] + "fe"
    if word.endswith("ing") and len(word) > 5:
        stem = word[:-3]
        yield stem
        if len(stem) > 2 and stem[-1] == stem[-2]:
            yield stem[:-1]
        yield stem + "e"
    if word.endswith("ied") and len(word) > 4:
        yield word[:-3] + "y"
    if word.endswith("ed") and len(word) > 4:
        stem = word[:-2]
        yield stem
        if len(stem) > 2 and stem[-1] == stem[-2]:
            yield stem[:-1]
        yield stem + "e"
    if word.endswith("est") and len(word) > 5:
        stem = word[:-3]
        yield stem
        if len(stem) > 2 and stem[-1] == stem[-2]:
            yield stem[:-1]
        yield stem + "e"
    if word.endswith("er") and len(word) > 4:
        stem = word[:-2]
        yield stem
        if len(stem) > 2 and stem[-1] == stem[-2]:
            yield stem[:-1]
        yield stem + "e"
    if word.endswith("es") and len(word) > 4:
        yield word[:-2]
        yield word[:-1]
    elif word.endswith("s") and len(word) > 3 and not word.endswith(("ss", "us", "is")):
        yield word[:-1]


def lemma(word: str, source_vocabulary: set[str]) -> str:
    for candidate in candidates(word):
        if candidate in source_vocabulary:
            return candidate
    return word


def main() -> None:
    installed = version("wordfreq")
    if installed != "3.1.1":
        raise SystemExit(f"Expected wordfreq==3.1.1; found {installed}. Install the pinned version to reproduce the asset.")

    source_words = [item.lower() for item in top_n_list("en", CANDIDATES) if WORD.fullmatch(item.lower())]
    source_vocabulary = set(source_words)
    lemmas: list[str] = []
    seen: set[str] = set()
    for source_word in source_words:
        normalized = lemma(source_word, source_vocabulary)
        if normalized not in seen:
            seen.add(normalized)
            lemmas.append(normalized)
            if len(lemmas) == TARGET_SIZE:
                break
    if len(lemmas) != TARGET_SIZE:
        raise SystemExit(f"Only generated {len(lemmas)} lemmas; expected {TARGET_SIZE}.")

    data = {
        "schemaVersion": 1,
        "source": "wordfreq 3.1.1 English top_n_list('en', 30000), normalized to simple lemmas",
        "license": "CC BY-SA 4.0 (underlying word-frequency data; see ENGLISH-FREQUENCY-LICENSE.md)",
        "normalization": "lowercase alphabetic unigrams; conservative inflection and irregular-form mapping",
        "words": lemmas,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(lemmas)} lemmas to {OUTPUT}")


if __name__ == "__main__":
    main()

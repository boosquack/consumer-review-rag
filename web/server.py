"""Web front end for the review intelligence project: a small API plus a static site.

Run locally with:
    uv run uvicorn web.server:app --reload

This module is UI plumbing only. Retrieval and generation go through
``src.generate.answer`` and every chart number comes from ``src.eda``.
"""

import json
import logging
import threading
import time
from collections import deque
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src import config, eda, index
from src.generate import STATUS_ERROR, STATUS_RATE_LIMITED, answer

log = logging.getLogger("web")

STATIC_DIR = Path(__file__).resolve().parent / "static"

# Words counted in each brand's 1-2 star reviews for the brand cards.
THEME_WORDS = ["bottle", "smell", "dry", "scalp", "greasy", "formula"]
# A gold question that passed grading, shown on first load so visitors see a
# cited answer without spending a model call.
SAMPLE_ID = "q04"

MAX_QUESTION_CHARS = 300
# Shared by all visitors: protects the Groq free-tier quota on a public link.
ASKS_PER_MINUTE = 12

BUSY_TEXT = "The model is busy right now. Wait a minute, then ask again."
FAILED_TEXT = "The answer could not be generated. The retrieved reviews are still listed below."

_index_ready = threading.Event()
_index_failed = threading.Event()
_recent_asks: deque[float] = deque()
_recent_lock = threading.Lock()


def _prepare_index() -> None:
    try:
        index.build_index(rebuild=False, log=lambda _message: None)
    except Exception:
        log.exception("index build failed")
        _index_failed.set()
    else:
        _index_ready.set()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Build in the background so the page and charts load while it runs.
    threading.Thread(target=_prepare_index, daemon=True).start()
    yield


app = FastAPI(title="Haircare Review Intelligence", lifespan=lifespan)


class Question(BaseModel):
    question: str = Field(max_length=MAX_QUESTION_CHARS)
    brand: str | None = None
    rating_band: str | None = None


def _source(number: int, hit: dict, cited: bool) -> dict:
    return {
        "number": number,
        "brand": hit["brand"],
        "rating": int(hit["rating"]),
        "date": str(hit.get("review_date") or "")[:10],
        "product": hit.get("product_name") or "",
        "text": hit["review_text"],
        "cited": cited,
    }


def _sample(clean, question_id: str = SAMPLE_ID) -> dict | None:
    """One saved, graded answer from the evaluation run, with its full reviews."""
    if not config.EVAL_ANSWERS_JSON.exists():
        return None
    run = json.loads(config.EVAL_ANSWERS_JSON.read_text(encoding="utf-8"))
    saved = next((q for q in run["questions"] if q["id"] == question_id), None)
    if saved is None:
        return None
    rows = clean.set_index("review_id")
    sources = []
    for item in saved["sources"]:
        if item["review_id"] not in rows.index:
            return None
        row = rows.loc[item["review_id"]]
        hit = {**row.to_dict(), "review_id": item["review_id"]}
        sources.append(_source(item["number"], hit, item["number"] in saved["citation_numbers"]))
    return {
        "question": saved["question"],
        "status": saved["status"],
        "text": saved["text"],
        "sources": sources,
        "run_date": run["run_at"][:10],
    }


def _evaluation() -> dict | None:
    if not (config.EVAL_ANSWERS_JSON.exists() and config.EVAL_FAITHFULNESS_JSON.exists()):
        return None
    run = json.loads(config.EVAL_ANSWERS_JSON.read_text(encoding="utf-8"))
    grades = json.loads(config.EVAL_FAITHFULNESS_JSON.read_text(encoding="utf-8"))["grades"]
    summary = run["summary"]
    answered = [q["id"] for q in run["questions"] if q["status"] == "answered"]
    hit = summary["hit_at_k"]
    refusal = summary["refusal_accuracy"]
    citation = summary["citation_validity"]
    return {
        "questions": summary["questions"],
        "found": {"n": hit["n"], "of": hit["of"]},
        "declined": {"n": refusal["n"], "of": refusal["of"]},
        "supported": {"n": sum(bool(grades[i]["pass"]) for i in answered), "of": len(answered)},
        "cited": {"n": citation["n"], "of": citation["of"]},
    }


@lru_cache(maxsize=1)
def _overview() -> dict:
    clean = eda.load_clean()
    report = eda.load_report()
    distribution = eda.rating_distribution(clean)
    yearly = eda.yearly_summary(clean)

    brands = []
    for brand in config.BRANDS:
        rows = clean[clean["brand"] == brand]
        themes = eda.term_mention_share(rows, THEME_WORDS)["pct_low"].sort_values(ascending=False)
        brands.append(
            {
                "name": brand,
                "color": config.EDA_BRAND_COLORS[brand],
                "reviews": len(rows),
                "mean_rating": round(float(rows["rating"].mean()), 2),
                "stars": [round(float(distribution.loc[brand, star]), 1) for star in range(1, 6)],
                "themes": [{"word": word, "pct": round(float(pct), 1)} for word, pct in themes.items()],
                "years": [
                    {
                        "year": int(row.year),
                        "reviews": int(row.n_reviews),
                        # Too few reviews to average honestly.
                        "rating": round(float(row.mean_rating), 2)
                        if row.n_reviews >= config.EDA_MIN_MONTH_REVIEWS
                        else None,
                        "partial": bool(row.partial_year),
                    }
                    for row in yearly[yearly["brand"] == brand].itertuples()
                ],
            }
        )

    return {
        "total_reviews": int(report["total_rows"]),
        "first_year": int(report["date_range"]["min"][:4]),
        "last_year": int(report["date_range"]["max"][:4]),
        "brands": brands,
        "evaluation": _evaluation(),
        "sample": _sample(clean),
    }


@app.get("/api/overview")
def overview() -> dict:
    return _overview()


def _take_slot() -> bool:
    now = time.monotonic()
    with _recent_lock:
        while _recent_asks and now - _recent_asks[0] > 60:
            _recent_asks.popleft()
        if len(_recent_asks) >= ASKS_PER_MINUTE:
            return False
        _recent_asks.append(now)
        return True


@app.post("/api/ask")
def ask(body: Question) -> dict:
    question = body.question.strip()
    if not question:
        raise HTTPException(422, "Type a question first.")
    if body.brand is not None and body.brand not in config.BRANDS:
        raise HTTPException(422, "Unknown brand.")
    if body.rating_band is not None and body.rating_band not in config.RATING_BANDS:
        raise HTTPException(422, "Unknown rating filter.")
    if _index_failed.is_set():
        raise HTTPException(503, "Search is unavailable because the review index could not be built.")
    if not _index_ready.is_set():
        raise HTTPException(503, "The review index is still loading. Try again in a minute.")
    if not _take_slot():
        raise HTTPException(429, BUSY_TEXT)

    try:
        result = answer(question, brand=body.brand, rating_band=body.rating_band)
    except (FileNotFoundError, ValueError, RuntimeError):
        log.exception("answer failed")
        raise HTTPException(503, "The answer could not be generated. Try again.") from None

    # Provider error text can carry account details, so it is logged, not sent.
    text = result.text
    if result.status in (STATUS_ERROR, STATUS_RATE_LIMITED):
        log.warning("generation %s: %s", result.status, result.text)
        text = BUSY_TEXT if result.status == STATUS_RATE_LIMITED else FAILED_TEXT

    cited = {hit["review_id"] for hit in result.citations}
    return {
        "question": question,
        "status": result.status,
        "text": text,
        "uncited": result.uncited,
        "sources": [_source(n, hit, hit["review_id"] in cited) for n, hit in enumerate(result.sources, start=1)],
    }


# Mounted last so /api routes win.
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")

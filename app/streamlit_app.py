"""Streamlit demo: cited RAG answers plus EDA highlights over haircare reviews (CAP-6).

Run with: uv run streamlit run app/streamlit_app.py

This module is UI only. Retrieval, generation, and chart logic all live in
``src/`` and are imported unchanged: ``src.retrieve.retrieve`` (via
``src.generate.answer``), ``src.generate.answer``, and ``src.eda``'s loaders
and plot helpers. No client or retriever is injected into ``answer()``, so
``src/retrieve.py``'s module-level ``lru_cache(maxsize=1)`` loaders build the
embedding model, the Chroma collection, and the reviews frame once per
container and reuse them across reruns.

``GROQ_API_KEY`` is read the same way ``src.generate.answer`` already reads it
locally (a git-ignored ``.env``). When deployed, Streamlit Secrets holds the
key instead of a ``.env`` file, so this module copies
``st.secrets["GROQ_API_KEY"]`` into ``os.environ`` once, before the first
``answer()`` call, and only when the environment does not already have it. The
key is never displayed or logged.
"""

import os
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import streamlit as st

# Streamlit puts this script's own directory (app/) on sys.path, not the repo
# root, so "src" is not importable without this (same fix notebooks/01_eda.ipynb
# uses for the same reason).
_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from src import config, eda, index
from src.generate import (
    STATUS_ANSWERED,
    STATUS_ERROR,
    STATUS_NO_REVIEWS,
    STATUS_RATE_LIMITED,
    STATUS_REFUSED,
    answer,
)

ALL_BRANDS = "All brands"
ALL_BANDS = "All ratings"
BAND_LABELS = {"low": "low (1-2★)", "mid": "mid (3★)", "high": "high (4-5★)"}


# --- Secrets and index setup -------------------------------------------------------------


def _load_groq_secret() -> None:
    """Copy GROQ_API_KEY from Streamlit Secrets into the environment, once.

    Only runs when the environment does not already have the key (local .env
    already sets it via python-dotenv inside answer()). Streamlit Secrets
    raises when no secrets.toml/section exists at all (the local dev case, and
    a deployed app that has not set the secret yet); that is not an error
    here, just "no secret available".
    """
    if os.environ.get(config.GROQ_API_KEY_ENV, "").strip():
        return
    try:
        secret_value = st.secrets.get(config.GROQ_API_KEY_ENV)
    except Exception:
        return
    if secret_value:
        os.environ[config.GROQ_API_KEY_ENV] = str(secret_value)


@st.cache_resource(show_spinner="Preparing the review index (first load only; can take several minutes)...")
def _ensure_index() -> dict:
    """Build the Chroma index once per running app if it is missing or stale.

    ``build_index`` checks the corpus fingerprint itself and skips embedding
    when the on-disk index already matches, so calling it here is cheap after
    the first successful build.
    """
    return index.build_index(rebuild=False, log=lambda _message: None)


# --- Rendering ---------------------------------------------------------------------------


def _render_source(number: int, hit: dict, cited_numbers: set[int]) -> None:
    date = (hit["review_date"] or "")[:10] or "undated"
    badge = " ✓ cited" if number in cited_numbers else ""
    with st.container(border=True):
        st.markdown(f"**[{number}] {hit['brand']} · {hit['rating']}★**{badge}")
        st.caption(f"{date} · {hit['product_name'] or '(no product name)'}")
        st.write(hit["review_text"])


def _render_answer(result) -> None:
    if result.status == STATUS_ANSWERED:
        with st.container(border=True):
            st.markdown(result.text)
            if result.uncited:
                st.caption("Note: this answer cites no review.")
    elif result.status == STATUS_REFUSED:
        st.info(result.text)
    elif result.status == STATUS_NO_REVIEWS:
        st.warning(result.text)
    elif result.status == STATUS_RATE_LIMITED:
        st.error(result.text)
    elif result.status == STATUS_ERROR:
        st.error(result.text)

    if result.sources:
        cited_ids = {hit["review_id"] for hit in result.citations}
        cited_numbers = {
            number for number, hit in enumerate(result.sources, start=1) if hit["review_id"] in cited_ids
        }
        with st.expander(f"Sources ({len(result.sources)} reviews)"):
            for number, hit in enumerate(result.sources, start=1):
                _render_source(number, hit, cited_numbers)


def _show_chart(fig, ax, title: str) -> None:
    ax.set_ylabel("")  # the title already names the measure
    ax.set_title(title, loc="left", fontsize=11, fontweight="bold", pad=28)
    ax.legend(frameon=False, ncol=3, loc="lower left", bbox_to_anchor=(0, 1.0),
              borderaxespad=0.2, handlelength=1.2, fontsize=9)
    fig.tight_layout()
    st.pyplot(fig)
    plt.close(fig)


def _render_eda() -> None:
    try:
        clean = eda.load_clean()
        report = eda.load_report()
    except FileNotFoundError as error:
        st.error(str(error))
        return

    fig, ax = plt.subplots(figsize=(7, 3.6))
    eda.plot_rating_distribution(ax, eda.rating_distribution(clean))
    _show_chart(fig, ax, "Share of reviews by star rating (%)")
    st.caption("About two-thirds are five-star for every brand, so star mix barely separates them.")

    fig2, ax2 = plt.subplots(figsize=(7, 3.6))
    eda.plot_monthly_volume(ax2, eda.monthly_stats(clean))
    _show_chart(fig2, ax2, "Reviews per month")
    first_year = report["date_range"]["min"][:4]
    last_year = report["date_range"]["max"][:4]
    st.caption(
        f"{first_year} to {last_year}. One-month spikes may reflect launches or review "
        "campaigns; this data cannot confirm which."
    )


# --- Views ---------------------------------------------------------------------------------


def _render_ask() -> None:
    with st.form("query_form", border=False):
        question = st.text_input(
            "Ask a question about these reviews",
            placeholder="e.g. what do 1-star Pantene reviewers complain about",
        )
        col1, col2, col3 = st.columns([2, 2, 1], vertical_alignment="bottom")
        with col1:
            brand_choice = st.selectbox("Brand", [ALL_BRANDS] + list(config.BRANDS))
        with col2:
            band_choice = st.selectbox(
                "Rating", [ALL_BANDS] + list(config.RATING_BANDS), format_func=lambda v: BAND_LABELS.get(v, v)
            )
        with col3:
            submitted = st.form_submit_button("Ask", type="primary", width="stretch")

    if submitted:
        if not question.strip():
            st.warning("Enter a question first.")
        else:
            brand = None if brand_choice == ALL_BRANDS else brand_choice
            rating_band = None if band_choice == ALL_BANDS else band_choice
            _load_groq_secret()
            with st.spinner("Retrieving reviews and asking the model..."):
                try:
                    result = answer(question, brand=brand, rating_band=rating_band)
                except (FileNotFoundError, ValueError, RuntimeError) as error:
                    st.error(str(error))
                else:
                    _render_answer(result)

    st.caption("Answers use only the retrieved reviews and can still over-generalize. Check the sources.")


# --- App ---------------------------------------------------------------------------------


def main() -> None:
    st.set_page_config(page_title="Consumer Review Intelligence", page_icon="\U0001f9f4", layout="centered")
    st.title("Haircare Review Intelligence")
    st.caption("Cited answers from Amazon reviews of Head & Shoulders, Pantene and Herbal Essences.")

    try:
        _ensure_index()
    except Exception as error:
        # A cold container can fail here in ways build_index() itself never
        # names (HF model download, chromadb, disk): show it, don't crash.
        st.error(str(error))
        st.stop()

    ask_tab, trends_tab = st.tabs(["Ask", "Brand trends"])
    with ask_tab:
        _render_ask()
    with trends_tab:
        _render_eda()


if __name__ == "__main__":
    main()

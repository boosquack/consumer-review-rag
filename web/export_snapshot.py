"""Write the data that the GitHub Pages build of the site reads.

Run after the data or the evaluation changes:
    uv run python -m web.export_snapshot
"""

import json
from pathlib import Path

from src import eda
from web import server

OUTPUT = Path(__file__).resolve().parent / "frontend" / "src" / "snapshot.json"
# The example questions on the page, all taken from the graded evaluation run.
EXAMPLE_IDS = ["q06", "q11", "q09", "q04"]


def snapshot() -> dict:
    clean = eda.load_clean()
    saved = [server._sample(clean, question_id) for question_id in EXAMPLE_IDS]
    if None in saved:
        raise SystemExit("A saved answer or one of its reviews is missing.")
    return {**server._overview(), "saved": saved}


if __name__ == "__main__":
    OUTPUT.write_text(json.dumps(snapshot(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT}")

"""Tests for web/server.py. Retrieval, generation and the index build are faked.

Needs httpx for FastAPI's test client:
    uv run --with httpx python -m unittest tests.test_web -v
"""

import json
import unittest
from unittest import mock

try:
    from fastapi.testclient import TestClient

    from web import server
except (ImportError, RuntimeError) as error:  # web extras not installed
    raise unittest.SkipTest(f"web app dependencies missing: {error}") from None

from src import config, generate
from web import export_snapshot

HIT = {
    "review_id": "rid01",
    "brand": "Pantene",
    "rating": 1,
    "product_name": "Shampoo",
    "review_date": "2021-03-04",
    "review_text": "Left my hair dry.",
}


class WebApiTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch("src.index.build_index", return_value={"status": "skipped"})
        patcher.start()
        self.addCleanup(patcher.stop)
        server._recent_asks.clear()
        self.client = TestClient(server.app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        self.assertTrue(server._index_ready.wait(5))

    def ask(self, **body):
        return self.client.post("/api/ask", json={"question": "dry hair?", **body})

    def test_overview_numbers_match_the_quality_report(self):
        body = self.client.get("/api/overview").json()
        self.assertEqual(body["total_reviews"], sum(b["reviews"] for b in body["brands"]))
        self.assertEqual([b["name"] for b in body["brands"]], list(config.BRANDS))
        for brand in body["brands"]:
            self.assertAlmostEqual(sum(brand["stars"]), 100, delta=0.3)
        self.assertEqual(body["evaluation"]["supported"], {"n": 9, "of": 13})

    def test_answer_marks_cited_sources(self):
        other = {**HIT, "review_id": "rid02"}
        result = generate.Answer(status=generate.STATUS_ANSWERED, text="Dry [1].", citations=[HIT], sources=[HIT, other])
        with mock.patch.object(server, "answer", return_value=result) as fake:
            body = self.ask(brand="Pantene", rating_band="low").json()
        fake.assert_called_once_with("dry hair?", brand="Pantene", rating_band="low")
        self.assertEqual([s["cited"] for s in body["sources"]], [True, False])

    def test_provider_error_text_is_not_sent_to_visitors(self):
        result = generate.Answer(status=generate.STATUS_RATE_LIMITED, text="Groq said: org_secret123", sources=[HIT])
        with mock.patch.object(server, "answer", return_value=result):
            response = self.ask()
        self.assertNotIn("org_secret123", response.text)
        self.assertEqual(response.json()["text"], server.BUSY_TEXT)

    def test_bad_input_never_reaches_the_model(self):
        with mock.patch.object(server, "answer") as fake:
            self.assertEqual(self.ask(question="   ").status_code, 422)
            self.assertEqual(self.ask(question="x" * 301).status_code, 422)
            self.assertEqual(self.ask(brand="Redken").status_code, 422)
            self.assertEqual(self.ask(rating_band="five").status_code, 422)
        fake.assert_not_called()

    def test_shared_rate_limit(self):
        result = generate.Answer(status=generate.STATUS_REFUSED, text=config.REFUSAL_TEXT, sources=[])
        with mock.patch.object(server, "answer", return_value=result):
            codes = [self.ask().status_code for _ in range(server.ASKS_PER_MINUTE + 1)]
        self.assertEqual(codes[-1], 429)
        self.assertEqual(set(codes[:-1]), {200})

    def test_committed_snapshot_is_current(self):
        committed = json.loads(export_snapshot.OUTPUT.read_text(encoding="utf-8"))
        self.assertEqual(committed, export_snapshot.snapshot())


if __name__ == "__main__":
    unittest.main()

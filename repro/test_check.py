"""Tests use the public snapshot, with one fault injected per scenario."""

import unittest

from check import HERE, compare, read, summarize, verify


class RetrievalCheck(unittest.TestCase):
    def setUp(self):
        self.runs = read(HERE / "runs.json")
        self.published = read(HERE.parent / "assets" / "metrics.json")

    def test_public_snapshot(self):
        metrics, changes = compare(self.runs)
        verify(metrics, self.published)
        self.assertEqual(changes, {
            "better": 14, "same": 14, "worse": 0, "points": 32.44, "p95_ms": 66.6
        })

    def test_p95_uses_nearest_rank(self):
        rows = [dict(self.runs["rrf"][0], ms=ms) for ms in range(28, 0, -1)]
        self.assertEqual(summarize(rows)["p95"], 27)

    def test_pairing_uses_id_even_if_order_changes(self):
        rows = self.runs["rrf_rules"]
        rows[0].update(after5=0, rr5=0)
        result = compare(self.runs)
        rows.reverse()
        self.assertEqual(compare(self.runs), result)

    def test_missing_or_duplicate_id(self):
        rows = self.runs["rrf"]
        rows.pop()
        with self.assertRaises(ValueError):
            compare(self.runs)
        rows.append(rows[0])
        with self.assertRaises(ValueError):
            compare(self.runs)

    def test_missing_arm(self):
        del self.runs["vector"]
        with self.assertRaises(ValueError):
            compare(self.runs)

    def test_bad_numbers(self):
        row = self.runs["rrf_rules"][0]
        for key, value in (("ms", -1), ("ms", float("nan")), ("rr5", 0.7),
                           ("rr5", 0), ("after5", True), ("before5", 1.1),
                           ("recall20", 0), ("id", False)):
            with self.subTest(key=key, value=value):
                original = row[key]
                row[key] = value
                with self.assertRaises(ValueError):
                    compare(self.runs)
                row[key] = original

    def test_unexpected_field(self):
        self.runs["bm25"][0]["raw_text"] = "unexpected"
        with self.assertRaises(ValueError):
            compare(self.runs)

    def test_published_value_changed(self):
        metrics, _ = compare(self.runs)
        self.published["arms"][0]["rr5"] = 1
        with self.assertRaisesRegex(ValueError, "rr5"):
            verify(metrics, self.published)


if __name__ == "__main__":
    unittest.main()

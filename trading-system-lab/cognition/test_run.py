import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from model import Reviewer, validate
from run import baseline, event, run, settle, step


def sample(d):
    return {
        "as_of": d,
        "available_at": d,
        "active": ["G"],
        "returns": {"x": 2},
        "cohorts": {"G": ["x"]},
        "prior_anchors": {"G": ["x"]},
        "facts": {
            "M": {"mid": 1},
            "G": {
                "mid": 2,
                "first": 3,
                "chain": 1,
                "edge": 1,
                "red": 0.7,
                "high_red": 1,
            },
        },
    }


class Replay(unittest.TestCase):
    def test_isolation(self):
        day = sample("1")
        with self.assertRaises(ValueError):
            step(dict(day, available_at="2"), "A", [], None)
        with tempfile.TemporaryDirectory() as tmp:
            db = sqlite3.connect(":memory:")
            series = [day, sample("2"), sample("3")]
            for _ in range(2):
                run(db, Path(tmp), series, "A", None)
            self.assertEqual(db.execute("select count(*) from states").fetchone()[0], 3)
            original = json.loads((Path(tmp) / "A.json").read_text())
            series[-1]["returns"]["x"] = -5
            run(sqlite3.connect(":memory:"), Path(tmp), series, "A", None)
            changed = json.loads((Path(tmp) / "A.json").read_text())
            self.assertEqual(original[:2], changed[:2])
            self.assertNotEqual(original[2]["verdicts"], changed[2]["verdicts"])

    def test_settle(self):
        p = {
            "day": "1",
            "members": ["x"],
            "when": "市场上涨",
            "selected": True,
            "id": "p",
            "theme": "G",
        }
        day = sample("2")
        self.assertEqual(settle(p, day)["label"], "支持")
        day["facts"]["M"]["mid"] = 0
        self.assertEqual(settle(p, day)["label"], "未触发")
        day["returns"] = {}
        self.assertEqual(settle(p, day)["label"], "缺数据")

    def test_resume_and_correction(self):
        db = sqlite3.connect(":memory:")
        day = sample("1")
        good = baseline(day["facts"], day["active"])
        bad = json.loads(json.dumps(good))
        bad["answers"][0][-1] = 100
        with self.assertRaises(ValueError):
            validate(bad, day["facts"])
        replies = iter([bad, good])
        reviewer = Reviewer(
            db,
            1,
            100000,
            lambda p: {"content": [{"text": json.dumps(next(replies))}]},
        )
        packet = {"facts": day["facts"]}
        with self.assertRaises(RuntimeError):
            reviewer.review("C", packet)
        reviewer.calls = 1
        self.assertEqual(reviewer.review("C", packet), good)
        self.assertEqual(reviewer.review("C", packet), good)

    def test_event(self):
        day = sample("2")
        ans = {"main": "G", "choice": "重选", "picks": ["H"]}
        e = event([{"answer": ans}], day, ans, "C")
        again = event(
            [{"event": e, "answer": ans}], sample("3"), dict(ans, picks=["I"]), "C"
        )
        self.assertEqual(again["id"], e["id"])
        self.assertEqual(again["targets"], ["H", "I"])

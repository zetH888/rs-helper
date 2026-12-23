import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import refresh_players


class RefreshPlayersTest(unittest.TestCase):
    def test_saves_successes_independently_and_deduplicates_names_and_dates(self):
        names = ["Vicky_y", "Vicky y", "Bad Player", "Second Miner"]
        snapshot = json.loads((ROOT / "vicky_y.json").read_text(encoding="utf-8"))

        def fetch(name):
            if name == "Bad Player":
                raise OSError("unavailable")
            return {**snapshot, "playerData": {**snapshot["playerData"], "name": name}}

        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "data").mkdir()
            (root / "data/tracked-players.json").write_text(json.dumps(names))
            with patch.object(refresh_players, "fetch_player", side_effect=fetch) as mocked_fetch:
                self.assertEqual(refresh_players.refresh(root), 2)
                self.assertEqual(mocked_fetch.call_count, 3)
                self.assertEqual(refresh_players.refresh(root), 2)
            for name in ("vicky_y", "second_miner"):
                rows = json.loads((root / "data/history" / f"{name}.json").read_text())
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["skills"]["mining"],
                                 snapshot["playerData"]["skills"]["mining"]["fine_xp"] / 10)
            self.assertFalse((root / "data/history/bad_player.json").exists())
            self.assertTrue((root / "data/profiles/second_miner.json").exists())

    def test_keeps_older_log_entries_only_for_the_archived_player(self):
        snapshot = json.loads((ROOT / "vicky_y.json").read_text(encoding="utf-8"))
        def event(day):
            return {"date": f"2026-12-{day:02}T10:00:00Z", "type": "t", "text": f"Dzień {day}", "details": ""}
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for days in (range(1, 21), range(5, 25)):
                snapshot["playerEvents"]["events"] = [event(day) for day in reversed(days)]
                refresh_players.save_player(root, "vicky_y", snapshot)
                refresh_players.save_player(root, "second_miner", snapshot)
            events = json.loads((root / "data/events/vicky_y.json").read_text(encoding="utf-8"))
            self.assertEqual(events, [event(day) for day in range(24, 0, -1)])
            self.assertEqual([path.name for path in (root / "data/events").iterdir()], ["vicky_y.json"])

    def test_registration_requires_success_and_ignores_duplicate_alias(self):
        snapshot = json.loads((ROOT / "vicky_y.json").read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            manifest = root / "data/tracked-players.json"
            manifest.parent.mkdir()
            manifest.write_text("[]")
            with patch.object(refresh_players, "fetch_player", side_effect=ValueError("private")):
                with self.assertRaises(ValueError):
                    refresh_players.register(root, "Vicky y")
            self.assertEqual(json.loads(manifest.read_text()), [])
            with patch.object(refresh_players, "fetch_player", return_value=snapshot) as fetch:
                refresh_players.register(root, "Vicky y")
                refresh_players.register(root, "vicky_y")
                self.assertEqual(fetch.call_count, 1)
            self.assertEqual(json.loads(manifest.read_text()), ["Vicky_y"])

    def test_adds_ranks_and_minigames_from_hiscores(self):
        snapshot = {"playerData": {"skills": {"attack": {"level": 99, "fine_xp": 1}, "hitpoints": {"level": 99, "fine_xp": 1},
                                              "mining": {"level": 1, "fine_xp": 0}}}}
        refresh_players.add_hiscores(snapshot, {
            "skills": [{"id": 0, "name": "Overall", "rank": 50, "level": 199, "xp": 2},
                       {"id": 1, "name": "Attack", "rank": 367, "level": 99, "xp": 1},
                       {"id": 4, "name": "Hitpoints", "rank": 12, "level": 99, "xp": 1},
                       {"id": 15, "name": "Mining", "rank": -1, "level": 1, "xp": 0}],
            "activities": [{"id": 4, "name": "Castle Wars Games", "rank": -1, "score": 277}, {"id": 5, "name": "Bad"}],
        })
        skills = snapshot["playerData"]["skills"]
        self.assertEqual(skills["attack"]["rank"], 367)
        self.assertEqual(skills["hitpoints"]["rank"], 12)
        self.assertNotIn("rank", skills["mining"])
        self.assertEqual(snapshot["hiscores"], {
            "overall": {"rank": 50, "level": 199, "xp": 2},
            "activities": [{"id": 4, "name": "Castle Wars Games", "rank": None, "score": 277}],
        })


if __name__ == "__main__":
    unittest.main()

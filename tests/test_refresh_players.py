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


if __name__ == "__main__":
    unittest.main()

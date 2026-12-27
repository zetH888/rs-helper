import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import refresh_item_icons as icons


class RefreshItemIconsTest(unittest.TestCase):
    def titles(self, line):
        return icons.linked_titles(icons.mark_links(line))

    def test_links_name_the_items(self):
        self.assertEqual(self.titles("2 [[Ruby|cut rubies]]"), (["Ruby"], []))
        self.assertEqual(self.titles("Food\n- or [[Shark]]"), ([], ["Shark"]))

    def test_notes_and_exceptions_are_not_items(self):
        self.assertEqual(self.titles("[[Rope]] (or [[Coins (item)|coins]])")[0], ["Rope"])
        self.assertEqual(self.titles("Any bow, excluding the [[training bow]]")[0], [])

    def test_full_potion_stands_for_its_doses(self):
        page = "{{Infobox Item\n|image1 = [[File:Antipoison (1).png]]\n|image2 = [[File:Antipoison (4).png]]\n}}"
        self.assertEqual(icons.icon_file(page), "Antipoison (4).png")
        self.assertIsNone(icons.icon_file("{{Infobox NPC|image = [[File:Bob.png]]}}"))

    def test_every_icon_has_a_file(self):
        used = {name for names in json.loads(icons.ICONS.read_text()).values() for name in names}
        self.assertEqual(used, {file.stem for file in icons.FILES.glob("*.webp")})


if __name__ == "__main__":
    unittest.main()

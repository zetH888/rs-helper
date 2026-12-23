import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import refresh_quest_catalog as catalog

PAGE = """{{Quest details
|requirements =
* {{Skillreq|Mining|70}}
* {{Skillreq|Quest points|56}}
|items =
* [[Rope]] or {{Coins|1000}}
* [[Knife]] {{Tool belt req}} (can be obtained during quest)
* 8 [[mithril bar]]s or
** 4 [[mithril bar]]s
** [[Mithril longsword|Longsword]]
{{Ironmanreqs|
* 24 planks
}}
|recommended = * [[Food]]
}}"""


class RefreshQuestCatalogTest(unittest.TestCase):
    def test_items_keep_prices_options_and_tool_belt(self):
        self.assertEqual(catalog.item_list(catalog.template_field(PAGE, "items")), [
            "Rope or 1,000 coins", "Knife (tool belt works; can be obtained during quest)",
            "8 mithril bars\n- or 4 mithril bars\n- Longsword", "24 planks (ironman)"])

    def test_unknown_template_stops_the_refresh(self):
        with self.assertRaises(ValueError):
            catalog.item_list("* {{Brand new template|x}}")

    def test_prerequisites_and_levels(self):
        lua = """local quests = {
\t["Carnillean Rising"] = {"The Blood Pact", 'Partial:X'}, -- note
\t["All Souls' Eve"] = {},
}"""
        self.assertEqual(catalog.prerequisites(lua), {"Carnillean Rising": ["The Blood Pact", "Partial:X"], "All Souls' Eve": []})
        self.assertEqual(catalog.wiki_levels(PAGE), {("Mining", 70), ("QP", 56)})


if __name__ == "__main__":
    unittest.main()

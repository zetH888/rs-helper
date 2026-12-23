"""Refresh item lists and quest prerequisites in data/quest-requirements.json from the RuneScape Wiki.

Levels and other hand-checked conditions stay as they are: the script only reports where the Wiki differs.
Run: python scripts/refresh_quest_catalog.py
"""

import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

CATALOG = Path(__file__).resolve().parents[1] / "data/quest-requirements.json"
API = "https://runescape.wiki/api.php?"
PREREQUISITES = "Module:Questreq/data"
ITEM = "Przedmioty — "
# Conditions that are not a plain "complete this quest"; the catalogue keeps them as hand-written notes.
SOFT = re.compile(r"(Partial|Misc|Full|Started|Follows):")


def fetch_pages(titles):
    pages = {}
    for start in range(0, len(titles), 40):
        batch = titles[start:start + 40]
        query = urlencode({"action": "query", "format": "json", "prop": "revisions", "rvprop": "ids|content",
                           "rvslots": "main", "redirects": 1, "titles": "|".join(batch)})
        with urlopen(Request(API + query, headers={"User-Agent": "RSHelper/1.0"}), timeout=60) as response:
            result = json.load(response)["query"]
        moved = {row["from"]: row["to"] for key in ("normalized", "redirects") for row in result.get(key, [])}
        found = {page["title"]: page for page in result["pages"].values()}
        for title in batch:
            target = title
            for _ in range(3):
                target = moved.get(target, target)
            if "revisions" in found.get(target, {}):
                revision = found[target]["revisions"][0]
                pages[title] = {"rev": revision["revid"], "text": revision["slots"]["main"]["*"]}
        time.sleep(.5)
    return pages


def template_field(text, name):
    """Return one field of the Quest details template, or None when the page has no such template."""
    start = text.find("{{Quest details")
    if start < 0:
        return None
    depth, field, fields = 0, "", []
    for token in re.findall(r"\{\{|\}\}|\[\[|\]\]|\||[^{}\[\]|]+|.", text[start:], re.S):
        if token in ("{{", "[["):
            depth += 1
        elif token in ("}}", "]]"):
            depth -= 1
            if not depth:
                break
        if token == "|" and depth == 1:
            fields.append(field)
            field = ""
        else:
            field += token
    for value in [*fields, field]:
        match = re.match(rf"\s*{name}\s*=(.*)$", value, re.S)
        if match:
            return match[1].strip()
    return ""


def template_text(match):
    name, *args = [part.strip() for part in match[1].split("|")]
    name = name.lower()
    if name in ("skillreq", "skill clickpic", "scl", "sc"):
        return " ".join(args[:2])
    if name in ("coins", "nocoins"):
        return f"{int(args[0].replace(',', '')):,} coins"
    if name == "tool belt req":
        return " (tool belt will not work)" if args[:1] == ["no"] else " (tool belt works)"
    if name in ("plink", "plinkp", "fairycode", "questicon"):
        return args[0]
    if name == "kg":
        return " kg"
    if name.startswith("#vardefineecho:"):
        return args[0]
    if name in ("boostable", "not boostable", "questreqstart", "main", "geprice"):
        return ""
    raise ValueError(f"Unknown Wiki template: {match[0]}")


def plain(text):
    text = re.sub(r"<!--.*?-->|<ref[^>]*/>|<ref.*?</ref>|\[\[(?:File|Image):[^\]]*\]\]", "", text, flags=re.S)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r", \{\{GEPrice\|[^}]*\}\} coins on Grand Exchange", "", text)
    while "{{" in text:
        text, count = re.subn(r"\{\{([^{}]*)\}\}", template_text, text)
        if not count:
            raise ValueError(f"Unbalanced Wiki template: {text}")
    text = re.sub(r"'''?|</?[a-z][^>]*>|†", "", text).replace("&nbsp;", " ")
    text = re.sub(r"\s+", " ", text).strip()
    # "Knife (tool belt works) (can be obtained…)" becomes one note.
    return text.replace(") (", "; ")


def item_list(field):
    """One entry per item; the options or parts listed under it follow in separate lines."""
    field = re.sub(r"\{\{Ironmanreqs\|(.*?)\n\}\}", lambda m: re.sub(r"(?m)(?<=\S)[ \t]*$", " (ironman)", m[1]), field, flags=re.S)
    items = []
    for line in field.split("\n"):
        stars, text = re.match(r"\s*(\**)\s*(.*)", line).groups()
        text = plain(text)
        if not text:
            continue
        if len(stars) > 1 and items:
            joined = re.search(r"\bor$", items[-1])
            items[-1] = re.sub(r"[\s,;:]*(\bor)?[\s:]*$", "", items[-1]) + "\n- " + ("or " if joined else "") + re.sub(r"[;:,]? or;?$|[;:]$", "", text)
        else:
            items.append(text)
    return [re.sub(r"[\s:]+$", "", item) for item in items]


def prerequisites(lua):
    quoted = r'"(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\''
    unquote = lambda text: re.sub(r"\\(.)", r"\1", text[1:-1])
    rows = re.finditer(rf"^\s*\[({quoted})\]\s*=\s*\{{(.*?)\}},?\s*(?:--.*)?$", lua, re.M)
    return {unquote(row[1]): [unquote(text) for text in re.findall(quoted, row[2])] for row in rows}


def wiki_levels(text):
    field = template_field(text, "requirements") or ""
    return {("QP" if name.strip().lower() == "quest points" else name.strip(), int(level))
            for name, level in re.findall(r"\{\{[Ss]killreq\|([^|}]+)\|(\d+)", field)}


def refresh(catalog, pages):
    required = prerequisites(pages[PREREQUISITES]["text"])
    for title, entry in catalog["quests"].items():
        if title in required:
            hard = [name for name in required[title] if not SOFT.match(name)]
            if set(hard) != set(entry.get("requires", [])):
                print(f"{title}: requires {entry.get('requires', [])} -> {hard}")
                entry["requires"] = hard
                unknown = [name for name in hard if name not in catalog["quests"]]
                if unknown:
                    raise ValueError(f"{title}: add {unknown} to the catalogue first")
        field = template_field(pages[title]["text"], "items") if title in pages else None
        if field is None:
            continue
        levels = {(name, level) for options in entry.get("levels", []) for name, level, *_ in options}
        if levels != wiki_levels(pages[title]["text"]):
            print(f"{title}: check levels by hand, differs in {sorted(levels ^ wiki_levels(pages[title]['text']))}")
        notes = [text for text in entry.pop("manual", []) if not text.startswith(ITEM)]
        manual = notes + [ITEM + item for item in item_list(field)]
        if manual:
            entry["manual"] = manual
        entry["rev"] = pages[title]["rev"]
    catalog["retrievedOn"] = datetime.now(timezone.utc).date().isoformat()


def dump(catalog):
    """Keep one quest per line, so a refresh gives a readable diff."""
    quests = ",\n".join(f"    {json.dumps(title, ensure_ascii=False)}: "
                        f"{json.dumps(entry, ensure_ascii=False, separators=(',', ':'))}"
                        for title, entry in catalog["quests"].items())
    head = json.dumps({key: value for key, value in catalog.items() if key != "quests"}, ensure_ascii=False, indent=2)
    return f"{head[:-2]},\n  \"quests\": {{\n{quests}\n  }}\n}}\n"


def main():
    catalog = json.loads(CATALOG.read_text())
    refresh(catalog, fetch_pages([*catalog["quests"], PREREQUISITES]))
    CATALOG.write_text(dump(catalog))


if __name__ == "__main__":
    main()

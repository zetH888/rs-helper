"""Match every item from the quest catalogue with its icon from the RuneScape Wiki.

The Wiki links the items on each quest page, so the links say which icon belongs to which line.
Writes data/quest-item-icons.json (item text -> icon names) and site/items/<icon>.webp.
Run after refresh_quest_catalog.py: python scripts/refresh_item_icons.py  (needs Pillow)
"""

import html
import io
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from refresh_quest_catalog import ITEM, item_list, template_field

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data/quest-requirements.json"
ICONS = ROOT / "data/quest-item-icons.json"
FILES = ROOT / "site/items"
WIKI = "https://runescape.wiki/"
AGENT = {"User-Agent": "quest-item-icons/1.0"}
LIMIT = 4
SIZE = 64
MARK = re.compile("\x01([^\x02]*)\x02")
# Lines the quest card never shows as something to pack.
HIDDEN = re.compile(r"(Obtained during|After starting a new replay|Items marked with)\b")
QUANTITY = re.compile(r"^(?:(?:an?|the|some|any|about|at least|up to|\d[\d,.]*(?:\s*[-–]\s*\d[\d,]*)?\+?(?:\s+or more)?)\s+)+", re.I)
MEASURE = re.compile(r"^(?:(?:un-?noted|regular|normal|empty|cut|cooked|clean|pieces? of|balls? of|bolts? of|spools? of|sets? of|suits? of|full|plain)\s+)+", re.I)
# Descriptions rather than items: the picture says what kind of thing it is about.
DESCRIBED = [(re.compile(rf"\b(?:{words})\b", re.I), file) for words, file in [
    ("enter the Black Knights' Fortress", "Bronze med helm.png"),
    ("(?:backpack|inventory) (?:spaces?|slots?)|(?:spaces?|slots?) in (?:your )?backpack|empty (?:backpack|inventory)", "Backpack icon.png"),
    ("light sources?", "Torch.png"),
    ("bullseye lantern", "Bullseye lantern (lit).png"),
    ("mourner", "Mourner top.png"),
    ("pirate clothing", "Pirate bandana (white).png"),
    ("H\\.A\\.M\\. robe", "H.A.M. robe.png"),
    ("ghostly robe", "Ghostly robe (top).png"),
    ("pickaxe", "Bronze pickaxe.png"),
    ("silver weapon", "Silver sickle.png"),
    ("magic weapon|magic, or necromancy weapon", "Staff of air.png"),
    ("ranged weapon|ranged/magic", "Shortbow.png"),
    ("melee weapon|sword of any type|any weapon", "Bronze sword.png"),
    ("spears", "Bronze spear.png"),
    ("arrow of any type", "Bronze arrow 5.png"),
    ("bow", "Shortbow.png"),
    ("nails", "Steel nails.png"),
    ("logs", "Logs.png"),
    ("raw meat", "Raw beef.png"),
    ("raw fish", "Raw trout.png"),
    ("cooked fish", "Trout.png"),
    ("(?:armoured )?gloves", "Leather gloves.png"),
    ("combat (?:gear|equipment|styles?)|armour|weapons?|necromancy|equipment", "Worn Equipment icon.png"),
    ("food|heal", "Shark.png"),
    ("runes", "Air rune.png"),
    ("dye", "Red dye.png"),
    ("snail meat", "Thin snail meat.png"),
    ("water", "Bucket of water.png"),
    ("enchanted key", "Enchanted key (Making History).png"),
    ("granite", "Granite (5kg).png"),
    ("sandstone", "Sandstone (5kg).png"),
    ("commorb", "Commorb.png"),
]]
COINS = "Coins 1000.png"
# What follows is a condition or something that does not work, not an item to take.
ASIDE = re.compile(r"\b(?:excluding|except|unless|instead of|if you|cannot|will not|do not|does not|not required)\b.*", re.I | re.S)
BRACKETS = re.compile("\\((?:\x01[^\x02]*\x02|[^()])*\\)")


def call(**query):
    url = WIKI + "api.php?" + urlencode({"action": "query", "format": "json", **query})
    with urlopen(Request(url, headers=AGENT), timeout=60) as response:
        time.sleep(.3)
        return json.load(response).get("query", {})


def content(page):
    return page["revisions"][0]["slots"]["main"]["*"] if "revisions" in page else ""


def quest_pages(revisions):
    """Quest pages exactly as they were when the catalogue was refreshed."""
    texts = {}
    for start in range(0, len(revisions), 40):
        batch = "|".join(map(str, revisions[start:start + 40]))
        for page in call(prop="revisions", rvprop="ids|content", rvslots="main", revids=batch)["pages"].values():
            for revision in page["revisions"]:
                texts[revision["revid"]] = revision["slots"]["main"]["*"]
    return texts


def article_pages(titles):
    """Title -> page text, following redirects."""
    texts = {}
    titles = sorted(titles)
    for start in range(0, len(titles), 40):
        batch = titles[start:start + 40]
        result = call(prop="revisions", rvprop="content", rvslots="main", redirects=1, titles="|".join(batch))
        moved = {row["from"]: row["to"] for key in ("normalized", "redirects") for row in result.get(key, [])}
        found = {page["title"]: content(page) for page in result["pages"].values()}
        for title in batch:
            target = title
            for _ in range(3):
                target = moved.get(target, target)
            texts[title] = found.get(target, "")
    return texts


def mark_links(field):
    """Put the target of every link right after its label, so it survives the cleaning in item_list."""
    field = re.sub(r"\[\[(?!File:|Image:)([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]*))?\]\]",
                   lambda m: f"{m[3] or m[1]}\x01{m[1].strip()}\x02", field)
    field = re.sub(r"\{\{(plinkp?)\|([^{}|]+)[^{}]*\}\}", lambda m: f"{m[2]}\x01{m[2].strip()}\x02", field, flags=re.I)
    return field


def linked_titles(marked):
    """Items named in the line itself and items from the options listed under it. Notes in brackets do not count."""
    head, *parts = marked.split("\n- ")
    named = lambda text: MARK.findall(ASIDE.sub("", BRACKETS.sub("", text)))
    return named(head), [title for part in parts for title in named(part)]


def guesses(text):
    """Possible article names for a line without a link."""
    name = re.sub(r"\s*\(.*", "", text.split("\n")[0], flags=re.S)
    name = QUANTITY.sub("", re.split(r",| or | and | to | for ", name)[0]).strip(" .")
    names = []
    for option in (name, MEASURE.sub("", name)):
        names += [option, re.sub(r"s$", "", option), re.sub(r"ies$", "y", option), re.sub(r"s of ", " of ", option)]
    return [option[0].upper() + option[1:] for option in dict.fromkeys(names) if len(option) > 2 and not re.search(r"[\[\]{}|#<>]", option)]


def icon_file(text):
    """Inventory icon of an item, or the icon of a spell."""
    box = re.search(r"\{\{Infobox (?:Item|Spell)\b.*", text, re.S | re.I)
    images = re.findall(r"\|\s*image\d*\s*=\s*(?:\[\[)?(?:File:)?([^|\]\n]+?\.(?:png|gif))", box[0], re.I) if box else []
    if not images:
        return None
    # A single dose or piece is hard to recognise, so a full potion or a pile stands for the item.
    single = re.match(r"(.+[ (])1(\)?\.\w+)$", images[0])
    sizes = [int(size[1]) for image in images if single and (size := re.fullmatch(re.escape(single[1]) + r"(\d+)" + re.escape(single[2]), image))]
    return html.unescape(f"{single[1]}{max(sizes)}{single[2]}" if sizes else images[0]).strip()


def slug(file):
    return re.sub(r"[^a-z0-9]+", "-", file.rsplit(".", 1)[0].lower()).strip("-")


def hand_written_items():
    """Lists corrected by hand in site/quest-card.js."""
    source = (ROOT / "site/quest-card.js").read_text()
    block = source[source.index("const packFixes"):source.index("const packNote")]
    rows = "\n".join(re.findall(r"items: \[(.*?)\]", block, re.S))
    return [next(filter(None, row)) for row in re.findall(r"'([^']*)'|\"([^\"]*)\"", rows)]


def image_urls(files):
    """File name -> address of the picture, without files the Wiki does not have."""
    urls = {}
    files = sorted(files)
    for start in range(0, len(files), 40):
        batch = files[start:start + 40]
        result = call(prop="imageinfo", iiprop="url", redirects=1, titles="|".join(f"File:{file}" for file in batch))
        moved = {row["from"]: row["to"] for key in ("normalized", "redirects") for row in result.get(key, [])}
        found = {page["title"]: page["imageinfo"][0]["url"] for page in result["pages"].values() if "imageinfo" in page}
        for file in batch:
            target = f"File:{file}"
            for _ in range(3):
                target = moved.get(target, target)
            if target in found:
                urls[file] = found[target]
    return urls


def save_icon(file, url):
    from PIL import Image

    target = FILES / f"{slug(file)}.webp"
    if target.exists():
        return
    with urlopen(Request(url, headers=AGENT), timeout=60) as response:
        image = Image.open(io.BytesIO(response.read())).convert("RGBA")
    image = image.crop(image.getbbox())
    image.thumbnail((SIZE, SIZE), Image.LANCZOS)
    image.save(target, lossless=True, method=6)


def main():
    catalog = json.loads(CATALOG.read_text())["quests"]
    texts = quest_pages([entry["rev"] for entry in catalog.values() if entry.get("rev")])
    marked = {}
    for entry in catalog.values():
        field = template_field(texts.get(entry.get("rev"), ""), "items")
        for item in item_list(mark_links(field)) if field else []:
            marked.setdefault(MARK.sub("", item), item)
    items = [text[len(ITEM):] for entry in catalog.values() for text in entry.get("manual", []) if text.startswith(ITEM)]
    items = [text for text in dict.fromkeys([*items, *hand_written_items()]) if not HIDDEN.match(text)]

    links = {text: linked_titles(marked.get(text, text)) for text in items}
    options = {text: guesses(text) for text in items}
    pages = article_pages({title for groups in links.values() for group in groups for title in group}
                          | {title for names in options.values() for title in names})
    files = {title: icon_file(text) for title, text in pages.items()}
    urls = image_urls({file for file in files.values() if file} | {file for _, file in DESCRIBED} | {COINS})
    files = {title: file if file in urls else None for title, file in files.items()}

    icons = {}
    missing = []
    for text in items:
        found = []
        for group in (*links[text], options[text]):
            found = list(dict.fromkeys(files[title] for title in group if files[title]))
            if found:
                # Guesses are spellings of one name, not separate items.
                found = found[:1] if group is options[text] else found[:LIMIT]
                break
        head = BRACKETS.sub("", text.split("\n")[0])
        if not found or head.startswith("A disguise"):
            found = next(([file] for pattern, file in DESCRIBED if pattern.search(head) and file in urls), found)
        if re.search(r"\d coins\b", ASIDE.sub("", head)):
            rest = [file for file in found if not file.startswith("Coins")][:LIMIT - 1]
            found = [*rest, COINS] if re.search(r"\bor (?:\w+ )?\d[\d,]* coins", head) else [COINS, *rest]
        if found:
            icons[text] = found
        else:
            missing.append(text)

    print("Not on the Wiki:", [file for file in (COINS, *(file for _, file in DESCRIBED)) if file not in urls])
    FILES.mkdir(exist_ok=True)
    used = {file for found in icons.values() for file in found}
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda file: save_icon(file, urls[file]), sorted(used)))
    for file in FILES.glob("*.webp"):
        if file.stem not in {slug(name) for name in used}:
            file.unlink()
    rows = ",\n".join(f"  {json.dumps(text, ensure_ascii=False)}: {json.dumps([slug(file) for file in icons[text]])}" for text in sorted(icons))
    ICONS.write_text(f"{{\n{rows}\n}}\n")
    print(f"{len(icons)} of {len(items)} items have an icon, {len(used)} files. Without one:")
    print("\n".join(f"- {text.splitlines()[0]}" for text in missing))


if __name__ == "__main__":
    main()

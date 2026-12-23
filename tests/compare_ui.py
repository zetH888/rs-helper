"""Run: python tests/compare_ui.py (Python Playwright + Chromium)."""
import asyncio
import copy
import json
import os
import re
import shutil
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = json.loads((ROOT / "vicky_y.json").read_text())
END = datetime(2026, 12, 6, 12, tzinfo=timezone.utc)
# Prawdziwe limity poziomów w RS3; ich suma to najwyższy poziom całkowity w HiScores (3232).
CAPS = {**dict.fromkeys("mining smithing crafting fletching firemaking woodcutting runecrafting hunter".split(), 110),
        **dict.fromkeys(("attack strength ranged magic necromancy slayer dungeoneering farming herblore archaeology "
                         "construction thieving invention").split(), 120)}
SEASONAL = {"It's Snow Bother", "Great Egg-spectations", "Field of Screams", "A Christmas Reunion", "Guys and Dolls",
            "Cold Front", "Corporate Egg-spionage", "All Souls' Eve", "Holiday Chicanery"}
MINIQUESTS = {"Helping Laniakea", "Father and Son"}


def ready_now(quest):
    return quest["status"] == "NOT_STARTED" and quest.get("eligible") is True and quest["title"] not in SEASONAL


def for_cape(quest):
    return quest["title"] not in SEASONAL | MINIQUESTS and not re.search(r"\((miniquest|saga)\)$", quest["title"])


NAMES = ["North Knight", "Second Miner", "Third Knight"]


def fixture(index):
    snap = copy.deepcopy(SAMPLE)
    # Archiwum zapisuje też rangi i minigry, ale testy same decydują, kiedy je dodać (with_hiscores).
    snap.pop("hiscores", None)
    data = snap["playerData"]
    data["name"] = NAMES[index]
    for key, level, xp in [
        ("mining", [80, 90, 95][index], [1986068, 5346332, 8771558][index]),
        ("invention", 120, [194927408, 194927409, 200000000][index]),
        ("defence", 99, 200000000),
    ]:
        data["skills"][key] = {"level": level, "fine_xp": xp * 10}
    data["quests"] = {}
    for i, status in enumerate([
        ["COMPLETED", "STARTED", "NOT_STARTED"],
        ["COMPLETED", "COMPLETED", "NOT_STARTED"],
        ["NOT_STARTED", "STARTED", "NOT_STARTED"],
        ["COMPLETED", "COMPLETED", "COMPLETED"],
    ]):
        title = f"Quest {i}" if index != 2 or i != 0 else "Renamed quest"
        data["quests"][str(100 + i)] = {"title": title, "status": status[index], "qp": 1}
    snap["updatedAtUtc"] = END.isoformat()
    snap["history"] = []
    for days in [7, 30] if index < 2 else []:
        skills = {k.title(): v["fine_xp"] / 10 for k, v in data["skills"].items()}
        skills["Mining"] -= days
        snap["history"].append({"at": (END - timedelta(days=days)).isoformat(),
                                "skills": skills, "total": sum(skills.values())})
    return snap


class WebTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.server = await asyncio.create_subprocess_exec(
            sys.executable, str(ROOT / "site/serve.py"), "--port", "0",
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.url = (await self.server.stdout.readline()).decode().strip()
        self.pw = await async_playwright().start()
        self.browser = await self.pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
            args=["--no-sandbox"])
        self.page = await self.browser.new_page(viewport={"width": 1280, "height": 900})
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.delays = {}
        self.snapshots = {name: fixture(i) for i, name in enumerate(NAMES)}
        self.calls = []
        await self.page.route("**/api/player?*", self.api)
        await self.page.goto(self.url)

    async def asyncTearDown(self):
        await self.browser.close()
        await self.pw.stop()
        self.server.terminate()
        await self.server.wait()
        self.assertEqual(self.errors, [])

    async def api(self, route):
        name = parse_qs(urlsplit(route.request.url).query)["nick"][0]
        self.calls.append(name)
        if name in self.delays:
            await self.delays[name].wait()
        if name == "Offline":
            await route.abort()
        elif name == "Private":
            await route.fulfill(status=403, body="{}")
        elif name not in self.snapshots:
            await route.fulfill(status=404, json={"error": "not_found"})
        else:
            await route.fulfill(json=self.snapshots[name])

    async def compare(self, names):
        # Po wyniku formularz jest zwinięty do jednej linijki z przyciskiem „Zmień graczy”.
        if await self.page.locator("#compare-edit").is_visible():
            await self.page.locator("#compare-edit").click()
        for i in range(3):
            await self.page.locator(f"#nick-{i+1}").fill(names[i] if i < len(names) else "")
        await self.page.locator("#compare-form button").click()

    def row(self, table, title):
        # Remisy w umiejętnościach siedzą w zwiniętej tabeli pod główną.
        rows = "#compare-skills tbody tr, #compare-tie-table tbody tr" if table == "skills" else f"#compare-{table} tbody tr"
        return self.page.locator(rows).filter(
            has=self.page.locator("th[scope=row]").get_by_text(title, exact=True))

    async def test_comparison(self):
        p = self.page
        await p.locator(".compare-link").click()
        await self.compare(NAMES[:2])
        await expect(p.locator("#player-states")).to_contain_text("Wczytano profil Second Miner")
        await expect(self.row("skills", "Mining").locator("td").nth(1)).to_contain_text("+10")
        await self.compare(NAMES)
        await expect(p.locator("#player-states")).to_contain_text("Wczytano profil Third Knight")
        calls = len(self.calls)
        await p.locator('#reference label:has(input[value="1"])').click()
        mining = self.row("skills", "Mining")
        for i, delta in [(0, "−10"), (2, "+5")]:
            await expect(mining.locator("td").nth(i)).to_contain_text(delta)
        await expect(p.locator("#compare-skills th.reference-column")).to_contain_text("Punkt odniesienia")
        await expect(self.row("skills", "Defence")).to_contain_text("0 · remis")
        await p.locator('#level-mode label:has(input[value="virtual"])').click()
        for i, level in enumerate([149, 150, 150]):
            await expect(self.row("skills", "Invention").locator("td").nth(i)).to_contain_text(f"{level} poz.")
        await expect(self.row("skills", "Defence")).to_contain_text("120 poz.")
        for mode, count in [("diff", 2), ("todo", 1), ("all", 4)]:
            await p.locator(f'#quest-view label:has(input[value="{mode}"])').click()
            await expect(p.locator("#compare-quests tbody tr")).to_have_count(count)
        await p.locator("#compare-quest-search").fill("renamed")
        await expect(self.row("quests", "Renamed quest")).to_have_count(0)
        await p.locator("#compare-quest-search").fill("quest 1")
        await expect(p.locator("#compare-quest-count")).to_have_text("Liczba wyników: 1")
        await p.locator("#compare-quest-search").clear()
        await expect(self.row("summary", "Questy i miniquesty").locator("td").first).to_contain_text("3")
        for days in [7, 30]:
            await p.locator(f'#period label:has(input[value="{str(days)}"])').click()
            await expect(mining.locator("td").first).to_contain_text(f"+{days} XP")
            await expect(self.row("skills", "Defence").locator("td").first).to_contain_text("0 XP")
            await expect(mining.locator("td").nth(2)).to_contain_text("Brak danych historycznych")
            await expect(self.row("summary", "Questy i miniquesty")).to_contain_text("Brak danych historycznych")
            await expect(p.locator(".player-state").first).to_contain_text("Od ")
        await p.locator('#level-mode label:has(input[value="actual"])').click()
        await expect(mining.locator("td").first).to_contain_text("poz. · Brak danych historycznych")
        await p.locator('#period label:has(input[value="0"])').click()
        for width in [390, 320]:
            await p.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            await expect(mining.locator("td:visible")).to_have_count(2)
            await expect(mining.locator("td.reference-column")).to_be_visible()
            await p.locator('#rival label:has(input[value="2"])').click()
            await expect(mining.locator("td").nth(2)).to_be_visible()
            await expect(mining.locator("td").first).to_be_hidden()
        self.assertEqual(len(self.calls), calls)
        await self.compare(["North Knight", "north_knight"])
        await expect(p.locator("#compare-status")).to_contain_text("różne nicki")
        self.assertEqual(len(self.calls), calls)

    async def test_quest_blockers_from_vicky_profile(self):
        p = self.page
        await p.set_viewport_size({"width": 320, "height": 844})
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await p.locator("#quest-search").fill("'Phite Club")
        details = p.locator("#quest-list .quest-details")
        await details.locator(":scope > summary").click()
        await expect(details.locator(".quest-blockers")).to_contain_text(
            "Our Man in the North · Ukończ quest")
        await details.get_by_text("Braki w questach poprzedzających", exact=True).click()
        croc = details.locator(".quest-prerequisite").filter(
            has=p.get_by_text("Crocodile Tears", exact=True))
        await expect(croc).to_contain_text("Hunter 61 / 73 · brakuje 12 poziomów")
        await expect(croc).to_contain_text("Fishing 57 / 72 · brakuje 15 poziomów")
        await expect(croc).not_to_contain_text("Woodcutting")
        await croc.get_by_text("Sprawdź w grze", exact=True).click()
        await expect(croc.get_by_text("Przedmioty — Rope", exact=True)).to_be_visible()
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await p.set_viewport_size({"width": 1280, "height": 900})
        await expect(croc).to_be_visible()

    async def test_quest_log_defaults_to_ready_quests(self):
        p = self.page
        await p.set_viewport_size({"width": 375, "height": 812})
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        quests = json.loads((ROOT / "vicky_y.json").read_text())["playerData"]["quests"]
        quests = quests.values() if isinstance(quests, dict) else quests
        todo = sum(q["status"] != "COMPLETED" for q in quests)
        ready = sum(map(ready_now, quests))
        started = sum(q["status"] == "STARTED" for q in quests)
        rows = p.locator("#quest-list tr")
        await expect(rows.first.locator("td:nth-child(2) .status")).to_have_text("Rozpoczęty")
        statuses = await p.locator("#quest-list td:nth-child(2) .status").all_text_contents()
        self.assertNotIn("Ukończony", statuses)
        await expect(p.locator("#result-count")).to_contain_text(f"z {todo}")
        if started < 12 and ready:
            first_ready = rows.nth(started)
            await expect(first_ready.locator("td:nth-child(2) .status")).to_have_text("Nierozpoczęty")
            await expect(first_ready.locator(".quest-meta .quest-requirement")).to_be_visible()
            await expect(first_ready.locator(".quest-meta")).to_contain_text("Spełnione")
        await p.locator('#quest-status label:has(input[value="READY"])').click()
        await expect(p.locator("#result-count")).to_contain_text(f"z {ready}" if ready else "0 wyników")
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await p.set_viewport_size({"width": 1280, "height": 900})
        await expect(rows.first.locator(".quest-meta .quest-requirement")).to_be_hidden()
        await expect(rows.first.locator("td").nth(2)).to_be_visible()

    async def test_guide_goal_quest_cape_and_gains(self):
        p = self.page
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p).to_have_title("Vicky_y · RS Helper")
        tips = p.locator("#guide-tips li")
        await expect(tips.first).to_be_visible()
        self.assertTrue(1 <= await tips.count() <= 3)
        data = SAMPLE["playerData"]
        missing_qp = data["qp_max"] - data["qp"]
        cape = p.locator("#insight-grid .insight").filter(has_text="Szlak do Quest Cape")
        if missing_qp:
            await expect(cape.locator(".insight-headline")).to_contain_text(f"{missing_qp} QP")
        # Następny krok to gotowy quest, który otwiera najwięcej nieukończonych questów.
        catalog = json.loads((ROOT / "data/quest-requirements.json").read_text())
        def title_for(qid, title):
            return catalog["ids"].get(qid) or catalog["titles"].get(" ".join(title.lower().replace("\u2019", "'").split()))
        by_title = {title_for(qid, q["title"]): q for qid, q in data["quests"].items() if title_for(qid, q["title"])}
        dependents = {}
        for title, entry in catalog["quests"].items():
            for required in entry.get("requires", []):
                dependents.setdefault(required, []).append(title)
        def unlocks(title):
            seen, queue, count = {title}, [title], 0
            while queue:
                for nxt in dependents.get(queue.pop(), []):
                    if nxt not in seen:
                        seen.add(nxt)
                        queue.append(nxt)
                        count += nxt in by_title and by_title[nxt]["status"] != "COMPLETED"
            return count
        ready = [(unlocks(t), q) for t, q in by_title.items() if ready_now(q) and for_cape(q)]
        if ready:
            best = max(n for n, _ in ready)
            if best:
                first = cape.locator(".insight-list li").first
                await expect(first.locator(".quest-unlocks")).to_have_text(f"odblokowuje {best}")
                await first.locator("button").click()
                shown = p.locator("#quest-list tr").filter(has=p.locator("details.quest-details[open]"))
                await expect(shown.locator(".quest-unlocks")).to_have_text(f"odblokowuje {best}")
                await expect(shown).to_be_in_viewport()
        # Najbliższe awanse: od 75% drogi do poziomu, wyższy poziom pierwszy, resztę dopełnia procent.
        def curve():
            points, table = 0, [0]
            for level in range(1, 120):
                points += int(level + 300 * 2 ** (level / 7))
                table.append(points // 4)
            return table
        table = curve()
        progress = []
        for key, record in data["skills"].items():
            if key == "invention" or record["level"] >= CAPS.get(key, 99):
                continue
            xp = record["fine_xp"] / 10
            level = next(i for i, t in enumerate(table) if t > xp)
            progress.append((key.title(), level, (xp - table[level - 1]) / (table[level] - table[level - 1])))
        close = sorted([p_ for p_ in progress if p_[2] >= .75], key=lambda p_: (-p_[1], -p_[2]))
        rest = sorted([p_ for p_ in progress if p_[2] < .75], key=lambda p_: (-p_[2], -p_[1]))
        expected = [name for name, _, _ in (close + rest)[:3]]
        near = p.locator("#insight-grid .insight").filter(has_text="Najbliższe awanse").locator(".skill-name")
        names = await near.all_text_contents()
        # Invention ma własną krzywą XP i nie ma jej w wyliczeniu testu.
        if "Invention" not in names:
            self.assertEqual(names, expected)
        # Cel: własny wybór przetrwa przeładowanie, a „Cel domyślny” go usuwa.
        goal = p.locator("#goal-card")
        await goal.get_by_role("button", name="Zmień cel").click()
        await p.locator("#goal-skill").select_option("Attack")
        await p.locator("#goal-level").fill("110")
        await goal.get_by_role("button", name="Zapisz cel").click()
        await expect(p.locator("#goal-card .goal-head")).to_contain_text("Attack")
        await expect(p.locator("#goal-card .goal-head")).to_contain_text("110")
        await p.reload()
        await expect(p.locator("#goal-card .goal-head")).to_contain_text("Attack")
        await p.locator("#goal-card").get_by_role("button", name="Zmień cel").click()
        await p.locator("#goal-card").get_by_role("button", name="Cel domyślny").click()
        await expect(p.locator("#goal-card .goal-head")).not_to_contain_text("110")
        # Przyrosty: tabela dla wszystkich umiejętności z wierszem sumy.
        await p.get_by_role("button", name="Przyrosty").click()
        await expect(p.locator("#skill-gains tbody tr")).to_have_count(29)
        await expect(p.locator("#skill-list")).to_be_hidden()
        await expect(p.locator("#skill-gains tfoot")).to_contain_text("Razem")
        await p.locator("#skill-gains").get_by_role("button", name="30 dni").click()
        await expect(p.locator('#skill-gains th[aria-sort="descending"]')).to_have_text("30 dni")

    async def test_fresh_character_guide(self):
        p = self.page
        fresh = fixture(0)
        fresh["playerData"]["name"] = "Fresh One"
        for key, record in fresh["playerData"]["skills"].items():
            fresh["playerData"]["skills"][key] = {"level": 1, "fine_xp": 0}
        fresh["playerData"]["skills"]["cooking"] = {"level": 9, "fine_xp": 10000}
        fresh["playerData"]["qp"] = 0
        fresh["playerData"]["quests"] = {"200": {"title": "Cook's Assistant", "status": "NOT_STARTED", "eligible": True, "qp": 1, "difficulty": 0, "members": False}}
        fresh["history"] = []
        self.snapshots["Fresh One"] = fresh
        await p.locator("#player-name").fill("Fresh One")
        await p.locator("#lookup-submit").click()
        await expect(p.locator("#player")).to_have_text("Fresh One")
        await expect(p.locator("#guide-greeting")).to_contain_text("Witaj w Gielinorze")
        await expect(p.locator("#guide-tips")).to_contain_text("Cook's Assistant")
        await expect(p.locator("#insight-grid")).to_contain_text("Pierwsze progi")
        await expect(p.locator("#goal-card")).to_contain_text("Brak historii")

    async def test_chat_log_stats_tab_and_theme(self):
        p = self.page
        await p.add_init_script("localStorage.setItem('rs-helper:theme', 'astral')")
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        # Motyw jest ustawiony w <head>, zanim wczyta się arkusz i skrypty.
        self.assertEqual(await p.evaluate("document.documentElement.dataset.theme"), "astral")
        events = json.loads((ROOT / "vicky_y.json").read_text())["playerEvents"]["events"]
        await expect(p.locator("#event-count")).to_contain_text(str(len(events)))
        quest_types = {"rs_plog_quest", "rs_plog_qp_milestone"}
        await p.locator('[data-event-filter="quests"]').click()
        types = await p.locator("#recent-events li, #past-events li").evaluate_all("items => items.map(i => i.dataset.type)")
        expected = sum(e["type"] in quest_types for e in events)
        self.assertEqual(len(types) if expected else 0, expected)
        self.assertTrue(all(t in ("quest", "qp_milestone") for t in types if t))
        await p.locator('[data-event-filter="all"]').click()
        if any(e["type"] == "rs_plog_levelup_count" for e in events):
            await expect(p.locator("#level-banner")).to_be_visible()
        tiles = p.locator("#skill-list li")
        await expect(tiles).to_have_count(29)
        await tiles.nth(7).focus()
        await expect(p.locator(".touch-tip")).to_contain_text("Herblore")
        await expect(p.locator(".touch-tip")).to_contain_text("XP:")
        # Dwa style: RS3 domyślnie, Old School po wyborze; wybór przetrwa przeładowanie.
        self.assertEqual(await p.evaluate("document.documentElement.dataset.style"), "rs3")
        await expect(tiles.first.locator(".skill-base")).to_be_hidden()
        await p.get_by_role("button", name="Styl Old School").click()
        await expect(p.locator("html")).to_have_attribute("data-style", "classic")
        await expect(p.locator("#skin-classic")).to_have_attribute("media", "all")
        await expect(p.locator("#skin-rs3")).to_have_attribute("media", "not all")
        await p.reload()
        await expect(p.locator("html")).to_have_attribute("data-style", "classic")
        await expect(p.get_by_role("button", name="Styl Old School")).to_have_attribute("aria-pressed", "true")
        await expect(p.locator("#skill-list li").first.locator(".skill-base")).to_be_visible()
        await expect(p.locator("html")).to_have_attribute("data-theme", "astral")

    async def test_profile_slow_partial_and_races(self):
        p = self.page
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p.locator("#recent-events li")).to_have_count(6)
        await expect(p.locator("#lookup")).to_be_hidden()
        gielinor = p.get_by_role("button", name="Gielinor")
        astral = p.get_by_role("button", name="Astral")
        await expect(gielinor).to_have_attribute("aria-pressed", "true")
        await astral.focus()
        await astral.press("Space")
        await expect(astral).to_have_attribute("aria-pressed", "true")
        await expect(gielinor).to_have_attribute("aria-pressed", "false")
        await p.reload()
        await expect(p.locator("html")).to_have_attribute("data-theme", "astral")
        await expect(astral).to_have_attribute("aria-pressed", "true")
        await expect(p.locator("#recent-events li")).to_have_count(6)
        # Zakładka statystyk trzyma kolejność z gry; sortowanie działa w widoku kart.
        await expect(p.locator("#skill-list li").first).to_contain_text("Attack")
        await expect(p.get_by_role("button", name="Nazwa", exact=True)).to_be_hidden()
        await p.get_by_role("button", name="Karty").click()
        await p.get_by_role("button", name="Nazwa", exact=True).click()
        await expect(p.locator("#skill-list li").first).to_contain_text("Agility")
        await p.get_by_role("button", name="Jak w grze").click()
        await expect(p.locator("#skill-list li").first).to_contain_text("Attack")
        await p.set_viewport_size({"width": 320, "height": 844})
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        details = p.locator("#quest-list .quest-details").first
        await details.locator("summary").click()
        await expect(details.locator("dl")).to_be_visible()
        await p.set_viewport_size({"width": 1280, "height": 900})
        icons = p.locator("#skill-list img")
        await expect(icons).to_have_count(29)
        self.assertTrue(await icons.evaluate_all(
            "imgs => imgs.every(i => i.complete && i.naturalWidth === 696 && i.naturalHeight === 24 && !i.hidden)"))
        self.assertEqual(await icons.evaluate_all("imgs => new Set(imgs.map(i => i.style.objectPosition)).size"), 29)
        await p.locator("#profile-compare").click()
        await expect(p.locator("#nick-1")).to_have_value("Vicky_y")
        await expect(p.locator("#nick-2")).to_be_focused()
        self.delays[NAMES[2]] = asyncio.Event()
        await self.compare(NAMES)
        await expect(p.locator(".player-state").nth(2).locator(".skeleton")).to_be_visible()
        await expect(self.row("skills", "Mining").locator("td").first).to_contain_text("80 poz.")
        await p.emulate_media(reduced_motion="reduce")
        self.assertEqual(await p.locator(".skeleton:visible").first.evaluate(
            "node => getComputedStyle(node).animationName"), "none")
        del self.snapshots[NAMES[1]]["playerData"]["quests"]
        await self.compare(NAMES[:2])
        self.delays[NAMES[2]].set()
        await expect(p.locator("#player-states")).to_contain_text("Dane częściowe")
        await expect(p.locator(".player-state")).to_have_count(2)
        await p.locator('#quest-view label:has(input[value="todo"])').click()
        await expect(p.locator("#compare-quests")).to_contain_text("Brak potwierdzonych")
        await p.locator('#quest-view label:has(input[value="all"])').click()
        await expect(self.row("quests", "Quest 0").locator("td").nth(1)).to_contain_text("Brak danych")
        await p.locator(".back-link").click()
        self.delays[NAMES[0]] = asyncio.Event()
        async def lookup(name):
            await p.locator("#player-name").fill(name)
            await p.locator("#player-name").press("Enter")
        await lookup(NAMES[0])
        await expect(p.locator("#lookup-loading")).to_be_visible()
        await lookup(NAMES[1])
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        self.delays[NAMES[0]].set()
        await expect(p.locator("#history-chart")).to_be_visible()
        await expect(p.locator("#history-dates span")).to_have_count(2)
        start = p.locator("#history-from")
        await expect(start).to_have_value("2026-11-06")
        await start.fill("2026-12-06")
        await expect(p.locator("#history-summary")).to_contain_text("Jeden odczyt")
        await p.locator("#history-all").click()
        await expect(start).to_have_value("2026-11-06")
        await expect(p.locator("#history-scale span").first).to_be_visible()
        await p.locator("#change-player").click()
        await expect(p.locator("#player-name")).to_be_focused()
        await p.locator("#history-pick").click()
        await p.locator("#history-skill-search").fill("Constitution")
        await p.get_by_role("button", name="Constitution", exact=True).click()
        await expect(p.locator("#history-summary")).to_contain_text("odczytów")
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        for name, message in [("Missing", "Nie znaleziono"), ("Private", "prywatny"), ("Offline", "połączyć")]:
            await lookup(name)
            await expect(p.locator("#search-status")).to_contain_text(message)
            await expect(p.locator("#profile")).to_be_hidden()
            # Każdy błąd podpowiada, co zrobić dalej; ponowienie tylko tam, gdzie ma sens.
            await expect(p.locator("#search-help p")).not_to_be_empty()
            retry = p.locator("#search-help").get_by_role("button", name="Spróbuj ponownie")
            await expect(retry).to_have_count(1 if name == "Offline" else 0)

    async def test_published_history_in_fresh_browser(self):
        page = self.page
        archived = END - timedelta(days=14)
        snapshot = copy.deepcopy(SAMPLE)
        snapshot["updatedAtUtc"] = END.isoformat()
        skills = {name: skill["fine_xp"] / 10 for name, skill in snapshot["playerData"]["skills"].items()}
        skills["mining"] -= 100
        await page.route("**/vicky_y.json", lambda route: route.fulfill(json=snapshot))
        await page.route("**/data/history/vicky_y.json", lambda route: route.fulfill(json=[
            {"at": archived.isoformat(), "skills": skills},
        ]))
        await page.goto(self.url + "?demo=1#profile")
        await expect(page.locator("#history-source")).to_contain_text("zapisuje się automatycznie")
        await expect(page.locator("#history-from")).to_have_value(archived.date().isoformat())
        await expect(page.locator("#history-summary")).to_contain_text("+100 XP")
        self.assertEqual(await page.evaluate("localStorage.length"), 0)

    async def test_thresholds_partial_skills_and_unavailable_icon(self):
        p = self.page
        await p.route("**/skill-icons.png", lambda route: route.abort())
        for i, xp in enumerate([104273166, 104273167, 200000000]):
            skills = self.snapshots[NAMES[i]]["playerData"]["skills"]
            skills["defence"] = {"level": 99, "fine_xp": xp * 10}
            skills["invention"] = {"level": [1, 2, 120][i], "fine_xp": [8299, 8300, 806186540][i]}
        del self.snapshots[NAMES[2]]["playerData"]["skills"]["magic"]
        await p.locator(".compare-link").click()
        await self.compare(NAMES)
        await expect(p.locator(".skeleton:visible")).to_have_count(0)
        await p.locator('#level-mode label:has(input[value="virtual"])').click()
        for skill, expected in [("Defence", [119, 120, 120]), ("Invention", [1, 2, 120])]:
            row = self.row("skills", skill)
            for i, level in enumerate(expected):
                await expect(row.locator("td").nth(i)).to_contain_text(f"{level} poz.")
            await expect(row.locator("img")).to_be_hidden()
            await expect(row.get_by_role("rowheader")).to_be_visible()
        await expect(self.row("summary", "Poziom całkowity").locator("td").nth(2)).to_contain_text("Brak danych")
        await expect(self.row("skills", "Magic").locator("td").nth(2)).to_contain_text("Brak danych")

    async def test_recorded_levels_and_quests(self):
        p = self.page
        await p.locator(".compare-link").click()
        for days in (30, 7):
            old = fixture(0)
            old["updatedAtUtc"] = (END - timedelta(days=days)).isoformat()
            old["playerData"]["skills"]["mining"]["level"] = 79
            old["playerData"]["quests"]["100"]["status"] = "STARTED"
            self.snapshots[NAMES[0]] = old
            await self.compare(NAMES[:2])
            await expect(self.row("skills", "Mining").locator("td").first).to_contain_text("79 poz.")
            await expect(p.locator(".skeleton:visible")).to_have_count(0)
        self.snapshots[NAMES[0]] = fixture(0)
        await self.compare(NAMES[:2])
        await expect(self.row("skills", "Mining").locator("td").first).to_contain_text("80 poz.")
        for days in (7, 30):
            await p.locator(f'#period label:has(input[value="{str(days)}"])').click()
            await expect(self.row("skills", "Mining").locator("td").first).to_contain_text("+1 poz.")
            await expect(self.row("summary", "Questy i miniquesty").locator("td").first).to_contain_text("+1")

    def with_hiscores(self, snap):
        """Odpowiedź nowego Workera: rangi przy skillach, ranga ogólna i minigry."""
        snap["playerData"]["skills"]["mining"]["rank"] = 367
        snap["hiscores"] = {"overall": {"rank": 12345, "level": 2000, "xp": 1},
                            "activities": [{"id": 4, "name": "Castle Wars Games", "rank": None, "score": 277},
                                           {"id": 27, "name": "Clue Scrolls (easy)", "rank": 3271, "score": 12},
                                           {"id": 9, "name": "Duel Tournament", "rank": None, "score": 0}]}
        return snap

    @staticmethod
    def combat(snap):
        lv = {k: v["level"] for k, v in snap["playerData"]["skills"].items()}
        offence = max(lv["attack"] + lv["strength"], 2 * lv["magic"], 2 * lv["ranged"], 2 * lv.get("necromancy", 1))
        return int((offence * 1.3 + lv["defence"] + lv.get("constitution", lv.get("hitpoints")) + lv["prayer"] // 2 + lv["summoning"] // 2) // 4)

    async def test_profile_combat_ranks_minigames_and_share(self):
        p = self.page
        self.with_hiscores(self.snapshots[NAMES[0]])
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#player")).to_have_text("North Knight")
        badges = p.locator("#hero-badges")
        await expect(badges).to_contain_text(f"Poziom bojowy{self.combat(self.snapshots[NAMES[0]])}")
        await expect(badges).to_contain_text("Ranga#12\u00a0345")
        await expect(p.locator("#minigames")).to_be_visible()
        await expect(p.locator('#profile-nav a[href="#minigames"]')).to_be_visible()
        await expect(p.locator("#minigames .minigame-list")).to_contain_text("Castle Wars")
        await expect(p.locator("#minigames .minigame-list")).not_to_contain_text("Duel Tournament")
        await expect(p.locator("#minigames .clue-row")).to_contain_text("12")
        mining = p.locator("#skill-list .skill-card").filter(has=p.get_by_text("Mining", exact=True))
        self.assertIn("Ranga: #367", await mining.get_attribute("data-tip"))
        await p.locator("#profile-share").click()
        dialog = p.locator("#share-dialog")
        await expect(dialog).to_be_visible()
        await expect(dialog.locator("img")).to_have_attribute("src", re.compile("^blob:"))
        await expect(dialog.locator("input")).to_have_value(re.compile(r"\?nick=North%20Knight$"))
        await dialog.get_by_role("button", name="Zamknij udostępnianie").click()
        # Stara odpowiedź Workera: bez rang i minigier, poziom bojowy liczy się z poziomów.
        await p.goto(self.url + "?nick=Second Miner")
        await expect(p.locator("#player")).to_have_text("Second Miner")
        await expect(badges).to_contain_text(f"Poziom bojowy{self.combat(self.snapshots[NAMES[1]])}")
        await expect(badges).not_to_contain_text("Ranga")
        await expect(p.locator("#minigames")).to_be_hidden()
        await expect(p.locator('#profile-nav a[href="#minigames"]')).to_be_hidden()
        for width in [390, 320]:
            await p.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    async def test_maxed_player_cards(self):
        p = self.page
        snap = self.with_hiscores(fixture(0))
        for key, skill in snap["playerData"]["skills"].items():
            skill.update(level=CAPS.get({"runecraft": "runecrafting"}.get(key, key), 99), fine_xp=2_000_000_000)
        snap["playerData"]["name"] = "Max Player"
        self.snapshots["Max Player"] = snap
        await p.goto(self.url + "?nick=Max Player")
        await expect(p.locator("#player")).to_have_text("Max Player")
        grid = p.locator("#insight-grid")
        await expect(grid).to_contain_text("Komplet 200m XP")
        await expect(grid).to_contain_text("Minigry")
        await expect(grid).to_contain_text("Najlepsze minigry")
        await expect(grid).not_to_contain_text("Brak danych")
        await expect(grid).not_to_contain_text("Brak umiejętności")

    async def test_duel_link_scoreboard_and_share(self):
        p = self.page
        self.with_hiscores(self.snapshots[NAMES[0]])
        await p.goto(self.url + "?vs=North%20Knight,Second%20Miner#compare")
        duel = p.locator(".duel")
        await expect(duel).to_have_count(1)
        xp = [{k: v["fine_xp"] for k, v in self.snapshots[n]["playerData"]["skills"].items()} for n in NAMES[:2]]
        a, b = xp
        wins = [sum(a[k] > b[k] for k in a), sum(b[k] > a[k] for k in a)]
        ties = sum(a[k] == b[k] for k in a)
        await expect(duel).to_have_attribute("aria-label", f"North Knight {wins[0]} : {wins[1]} Second Miner")
        await expect(duel.locator(".duel-side[data-winner]")).to_contain_text("Second Miner")
        self.assertIn("vs=North%20Knight,Second%20Miner", p.url)
        # Najpierw największa różnica XP, remisy zwinięte pod tabelą.
        gaps = sorted(((abs(xp[0][k] - xp[1][k]), k) for k in xp[0] if xp[0][k] != xp[1][k]), reverse=True)
        first = p.locator("#compare-skills tbody tr").first.locator("th")
        await expect(first).to_contain_text(gaps[0][1].title())
        await expect(p.locator("#compare-skills tbody tr")).to_have_count(len(gaps))
        await expect(p.locator("#compare-ties summary")).to_contain_text(f"Remisy: {ties}")
        await expect(p.locator("#compare-ties")).not_to_have_attribute("open", "")
        await expect(self.row("summary", "Ranga ogólna").locator("td").first).to_contain_text("#12")
        await expect(self.row("minigames", "Castle Wars: rozegrane gry").locator("td").nth(1)).to_have_text("—")
        await p.locator('#skill-order label:has(input[value="game"])').click()
        await expect(p.locator("#compare-skills tbody tr").first.locator("th")).to_contain_text("Attack")
        # Na telefonie wynik jest nad ustawieniami, a formularz jest zwinięty.
        await p.set_viewport_size({"width": 390, "height": 844})
        self.assertLess(await duel.evaluate("e => e.getBoundingClientRect().top"),
                        await p.locator(".compare-options").evaluate("e => e.getBoundingClientRect().top"))
        await expect(p.locator("#compare-form")).to_be_hidden()
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await duel.locator(".duel-share").click()
        dialog = p.locator("#share-dialog")
        await expect(dialog.locator("img")).to_have_attribute("src", re.compile("^blob:"))
        await expect(dialog.locator("input")).to_have_value(re.compile(r"\?vs=North%20Knight,Second%20Miner#compare$"))
        await dialog.get_by_role("button", name="Zamknij udostępnianie").click()
        # Powrót do wyszukiwarki zdejmuje pojedynek z adresu.
        await p.locator(".back-link").click()
        await expect(p).not_to_have_url(re.compile("vs="))


    async def test_browser_back_restores_players_and_leaves_duel(self):
        p = self.page
        async def lookup(name):
            if not await p.locator("#lookup").is_visible():
                await p.locator("#change-player").click()
            await p.locator("#player-name").fill(name)
            await p.locator("#lookup-submit").click()
        for name in NAMES[:2]:
            await lookup(name)
            await expect(p.locator("#player")).to_have_text(name)
        # Nieznany nick nie zostawia w adresie i tytule poprzedniego gracza.
        await lookup("Missing")
        await expect(p.locator("#search-status")).to_contain_text("Nie znaleziono")
        await expect(p).to_have_title(re.compile("^RS Helper"))
        self.assertIn("nick=Missing", p.url)
        # „Wstecz” wraca do poprzednich graczy bez ponownego pytania serwera.
        calls = len(self.calls)
        for name in reversed(NAMES[:2]):
            await p.go_back()
            await expect(p.locator("#player")).to_have_text(name)
            await expect(p.locator("#profile")).to_be_visible()
            await expect(p).to_have_title(f"{name} · RS Helper")
        self.assertEqual(len(self.calls), calls)
        # „Wstecz” z pojedynku pokazuje profil, z którego się przyszło, a „Dalej” znów pojedynek.
        await p.locator("#profile-compare").click()
        await p.locator("#nick-2").fill(NAMES[1])
        await p.locator("#compare-form button").click()
        await expect(p.locator(".duel")).to_have_count(1)
        await p.go_back()
        await expect(p.locator("#compare")).to_be_hidden()
        await expect(p.locator("#player")).to_be_visible()
        await p.go_forward()
        await expect(p.locator(".duel")).to_be_visible()
        await p.go_back()
        await expect(p.locator("#player")).to_be_visible()
        await p.go_back()
        await expect(p.locator("#lookup")).to_be_visible()
        await expect(p.locator("#profile")).to_be_hidden()

    async def test_section_tabs_follow_reading_and_long_duel_lists(self):
        p = self.page
        await p.goto(self.url + "?demo=1#quests")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        # Link do sekcji działa po wczytaniu danych, a zakładki mieszczą się w jednym rzędzie.
        await expect(p.locator("#quests h2")).to_be_in_viewport()
        for style in ["Styl Old School", "Styl RuneScape 3"]:
            await p.get_by_role("button", name=style).click()
            for width in [900, 1100, 1220, 1280, 1600]:
                await p.set_viewport_size({"width": width, "height": 900})
                rows = await p.locator("#profile-nav a:visible").evaluate_all("a => new Set(a.map(e => e.offsetTop)).size")
                self.assertEqual(rows, 1, (style, width))
                self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"), (style, width))
        await p.set_viewport_size({"width": 390, "height": 844})
        await p.locator("#quests").scroll_into_view_if_needed()
        await p.evaluate("document.getElementById('quests').scrollIntoView()")
        tab = p.locator('#profile-nav a[href="#quests"]')
        await expect(tab).to_have_attribute("aria-current", "location")
        await expect(tab).to_be_in_viewport(ratio=1)
        # Aktywna zakładka staje na środku, a ręcznie przesunięty pasek sam do niej wraca.
        await p.evaluate("document.getElementById('history').scrollIntoView()")
        off_centre = """() => {
            const nav = document.getElementById('profile-nav').getBoundingClientRect();
            const tab = document.querySelector('#profile-nav a[href="#history"]').getBoundingClientRect();
            return Math.abs((tab.left + tab.right - nav.left - nav.right) / 2);
        }"""
        await expect(p.locator('#profile-nav a[href="#history"]')).to_have_attribute("aria-current", "location")
        await p.wait_for_function(f"({off_centre})() < 2")
        await p.wait_for_timeout(600)
        await p.evaluate("document.getElementById('profile-nav').scrollLeft = 0")
        await p.wait_for_timeout(500)
        self.assertGreater(await p.evaluate(off_centre), 40)
        await p.wait_for_function(f"({off_centre})() < 2")
        # Długa lista questów w pojedynku zaczyna się od 15 pozycji.
        for i, name in enumerate(NAMES[:2]):
            self.snapshots[name]["playerData"]["quests"] = {
                str(q): {"title": f"Quest {q}", "status": ["COMPLETED", "NOT_STARTED"][i], "qp": 1} for q in range(40)}
        await p.goto(self.url + "?vs=North%20Knight,Second%20Miner#compare")
        rows = p.locator("#compare-quests tbody tr")
        await expect(rows).to_have_count(15)
        await p.get_by_role("button", name="Pokaż wszystkie (40)").click()
        await expect(rows).to_have_count(40)
        await expect(rows.nth(15).locator("th")).to_be_focused()

    async def test_real_caps_and_max_cape(self):
        p = self.page
        self.assertEqual(await p.evaluate("skillNames.reduce((sum, name) => sum + skillCap(name), 0)"), 3232)
        self.assertEqual(await p.evaluate("skillNames.reduce((sum, name) => sum + capeTarget(name), 0)"), 401_037_579)
        snap = fixture(0)
        for key, skill in snap["playerData"]["skills"].items():
            skill.update(level=99, fine_xp=361_000_000)
        # Thieving 116 idzie dalej do 120, a Agility kończy się na 99 i ma już tylko poziom wirtualny.
        thieving, agility = await p.evaluate("[(standardXP[115] * .2 + standardXP[116] * .8) * 10, standardXP[105] * 10]")
        snap["playerData"]["skills"]["thieving"] = {"level": 116, "fine_xp": thieving}
        snap["playerData"]["skills"]["agility"] = {"level": 99, "fine_xp": agility}
        snap["playerData"]["skills"]["cooking"] = {"level": 98, "fine_xp": 120_000_000}
        snap["playerData"]["name"] = "Capped"
        self.snapshots["Capped"] = snap
        await p.goto(self.url + "?nick=Capped")
        await expect(p.locator("#player")).to_have_text("Capped")
        card = lambda name: p.locator("#skill-list .skill-card").filter(has=p.get_by_text(name, exact=True))
        self.assertIsNone(await card("Thieving").get_attribute("data-maxed"))
        self.assertIsNotNone(await card("Thieving").get_attribute("data-cape"))
        self.assertIn("Poziom 116 z 120", await card("Thieving").get_attribute("data-tip"))
        self.assertIsNotNone(await card("Agility").get_attribute("data-maxed"))
        self.assertIn("Następny poziom wirtualny (107)", await card("Agility").get_attribute("data-tip"))
        await expect(p.locator("#skill-count")).to_have_text("99+: 28 z 29")
        near = p.locator("#insight-grid .insight").filter(has_text="Najbliższe awanse")
        await expect(near.locator("li").first).to_contain_text("116 → 117")
        await expect(near).not_to_contain_text("Agility")
        cape = p.locator("#insight-grid .insight").filter(has_text="Droga do Max Cape")
        await expect(cape.locator("li")).to_have_count(1)
        await expect(cape).to_contain_text("Cooking")

    async def test_quest_cape_ignores_seasonal_quests_and_counts_zero_qp(self):
        p = self.page
        snap = fixture(0)
        quest = lambda title, status, qp, eligible=True: {"title": title, "status": status, "qp": qp, "eligible": eligible, "difficulty": 0, "members": True}
        snap["playerData"].update(qp=10, qp_max=10, quests={
            "534": quest("All Souls' Eve", "NOT_STARTED", 0), "173": quest("Sheep Shearer (miniquest)", "NOT_STARTED", 0),
            "470": quest("The Vault of Shadows", "NOT_STARTED", 0), "81": quest("Tears of Guthix", "COMPLETED", 1),
            "160": quest("While Guthix Sleeps", "NOT_STARTED", 5, False)})
        self.snapshots["Caped"] = snap
        await p.goto(self.url + "?nick=Caped")
        cape = p.locator("#insight-grid .insight").filter(has_text="Szlak do Quest Cape")
        await expect(cape.locator(".insight-headline")).to_have_text("2 questy do celu")
        await expect(cape.locator("li")).to_have_count(1)
        await expect(cape).to_contain_text("The Vault of Shadows")
        await expect(p.locator("#completed")).to_have_text("1")
        await expect(p.locator("#completed-max")).to_have_text(" / 3")
        await expect(p.locator("#guide-tips")).not_to_contain_text("All Souls")
        eve = p.locator("#quest-list tr").filter(has_text="All Souls' Eve")
        await expect(eve.locator("td").nth(2)).to_contain_text("Sezonowy")
        # Ukończony Tears of Guthix nie może wrócić jako brak w While Guthix Sleeps.
        sleeps = p.locator("#quest-list tr").filter(has_text="While Guthix Sleeps")
        await sleeps.locator("summary").first.click()
        await expect(sleeps.locator(".quest-blockers")).to_contain_text("RuneScape Wiki")
        await expect(sleeps.locator(".quest-blockers")).not_to_contain_text("Tears of Guthix")
        snap["playerData"]["quests"] = {"81": quest("Tears of Guthix", "COMPLETED", 1), "534": quest("All Souls' Eve", "NOT_STARTED", 0)}
        await p.reload()
        await expect(cape).to_contain_text("Peleryna jest Twoja")

    async def test_quest_catalog_is_clean(self):
        catalog = json.loads((ROOT / "data/quest-requirements.json").read_text())
        known = set(catalog["quests"])
        self.assertEqual({t for t in [*catalog["ids"].values(), *catalog["titles"].values()] if t not in known}, set())
        for title, entry in catalog["quests"].items():
            for text in entry.get("manual", []):
                self.assertNotRegex(text, r"[{}|]|\[\[|\b(or|for|of)$", title)
            for required in entry.get("requires", []):
                # Druga nazwa tego samego questa ukryłaby jego status w profilu.
                self.assertFalse(required.endswith(" (quest)") and required[:-8] in known, required)
        for quest_id, quest in SAMPLE["playerData"]["quests"].items():
            self.assertIn(quest_id, catalog["ids"], quest["title"])

    async def test_boss_kills_share_one_polish_entry(self):
        p = self.page
        snap = fixture(0)
        texts = ["I killed  Nex.", "I killed 4 Nexes.", "I killed  Kerapac, the bound.", "I killed 3 Kerapacs.",
                 "I killed 2 (Hard mode) Commander Zilyanas.", "I killed 15 Dagannoth Kings.", "I killed many Rakshas.",
                 "I killed  the Ambassador."]
        snap["playerEvents"] = {"name": "North Knight", "events": [
            {"date": f"2026-12-06T{20 - i}:00:00Z", "type": "rs_plog_npc_kill_count", "text": t, "details": t} for i, t in enumerate(texts)]}
        self.snapshots[NAMES[0]] = snap
        await p.goto(self.url + "?nick=North Knight")
        lines = p.locator("#recent-events li > p")
        await expect(lines).to_have_text(["Pokonano: Nex ×5.", "Pokonano: Kerapac ×4.", "Pokonano: Commander Zilyana (hard mode) ×2.",
                                          "Pokonano: Dagannoth Kings ×15.", "Pokonano wiele razy: Raksha.", "Pokonano: Ambassador."])

    async def test_duel_without_history_and_with_archive_gap(self):
        p = self.page
        await p.goto(self.url + "?vs=North%20Knight,Third%20Knight#compare")
        duel = p.locator(".duel")
        await expect(duel.locator(".duel-score")).to_be_visible()
        await p.locator('#period label:has(input[value="7"])').click()
        await expect(duel).to_contain_text("Brakuje historii: Third Knight.")
        await expect(duel.locator(".duel-score, .duel-share")).to_have_count(0)
        # Dwa dni przerwy w archiwum nie kasują porównania z 30 dni.
        self.snapshots[NAMES[1]]["history"][1]["at"] = (END - timedelta(days=32)).isoformat()
        await p.goto(self.url + "?vs=North%20Knight,Second%20Miner#compare")
        await expect(duel.locator(".duel-score")).to_be_visible()
        await p.locator('#period label:has(input[value="30"])').click()
        await expect(duel.locator(".duel-score")).to_be_visible()
        # Ułamki XP z archiwum nie robią z braku postępu straty „−0 XP”.
        for row in self.snapshots[NAMES[0]]["history"]:
            row["skills"]["Magic"] = self.snapshots[NAMES[0]]["playerData"]["skills"]["magic"]["fine_xp"] // 10 + .7
        await p.reload()
        await expect(duel.locator(".duel-score")).to_be_visible()
        await p.locator('#period label:has(input[value="7"])').click()
        await expect(self.row("skills", "Magic").locator("td").first).to_contain_text("0 XP")
        await expect(self.row("skills", "Magic").locator("td").first).not_to_contain_text("−")

    async def test_touch_tip_quest_jump_and_pagination(self):
        context = await self.browser.new_context(viewport={"width": 393, "height": 760}, has_touch=True, is_mobile=True,
                                                 reduced_motion="reduce")
        p = await context.new_page()
        p.on("pageerror", lambda error: self.errors.append(str(error)))
        for style in ["rs3", "classic"]:
            await p.goto(self.url)
            await p.evaluate("style => localStorage.setItem('rs-helper:style', style)", style)
            await p.goto(self.url + "?demo=1#profile")
            await expect(p.locator("#player")).to_have_text("Vicky_y")
            tip = p.locator(".touch-tip")
            tiles = p.locator("#skill-list li")
            await tiles.nth(1).tap()
            await expect(tip).to_contain_text("Constitution")
            await tiles.nth(2).tap()
            await expect(tip).to_contain_text("Mining")
            await tiles.nth(2).tap()
            await expect(tip).to_be_hidden()
            # „Pokaż quest” zatrzymuje się na queście, pod paskiem sekcji, i nie zmienia filtrów.
            await expect(p.locator("#quest-cape")).to_contain_text("odblokowuje")
            await p.locator("#quest-cape button").tap()
            row = p.locator("#quest-list tr").filter(has=p.locator("details.quest-details[open]"))
            await expect(row).to_have_count(1)
            top = await row.evaluate("e => e.getBoundingClientRect().top")
            bar = await p.locator("#profile-nav").evaluate("e => e.getBoundingClientRect().bottom")
            self.assertTrue(bar <= top < 200, (style, bar, top))
            await expect(p.locator("#quest-search")).to_have_value("")
            await p.locator("#next").tap()
            await expect(p.locator("#previous")).to_be_enabled()
            self.assertLess(await p.locator("#quest-list tr").first.evaluate("e => e.getBoundingClientRect().top"), 200)
        await context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)

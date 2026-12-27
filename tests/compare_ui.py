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
        self.statuses = {}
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
        elif name in self.statuses:
            await route.fulfill(status=self.statuses[name], json={"error": "x"})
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
        await self.page.locator("#compare-form button[type=submit]").click()

    def row(self, table, title):
        return self.page.locator(f"#compare-{table} tbody tr").filter(
            has=self.page.locator("th[scope=row]").get_by_text(title, exact=True))

    async def rope(self, name):
        """Rozwinięty wiersz liny: zwraca dokładne liczby lewego i prawego gracza. Remisy siedzą pod główną listą."""
        ties = self.page.locator("#compare-ties")
        if await ties.is_visible() and await ties.get_attribute("open") is None:
            await ties.locator("summary").click()
        row = self.page.locator(f'.rope-row[data-skill="{name}"]')
        pull = row.locator(".rope-pull")
        if await pull.get_attribute("aria-expanded") != "true":
            await pull.click()
        return row.locator(".rope-player")

    async def pair(self, value):
        await self.page.locator(f'#pair label:has(input[value="{value}"])').click()

    async def test_comparison(self):
        p = self.page
        await p.locator(".compare-link").click()
        await self.compare(NAMES[:2])
        await expect(p.locator("#player-states")).to_contain_text("Wczytano profil Second Miner")
        await expect((await self.rope("Mining")).nth(1)).to_contain_text("+10")
        await expect(p.locator("#pair")).to_be_hidden()
        await self.compare(NAMES)
        await expect(p.locator("#player-states")).to_contain_text("Wczytano profil Third Knight")
        calls = len(self.calls)
        # Troje graczy: linę zawsze ciągnie wybrana para.
        await self.pair("1-2")
        await expect(p.locator("#compare-skills .rope-head")).to_have_text("Second MinerThird Knight")
        await expect((await self.rope("Mining")).nth(1)).to_contain_text("+5")
        await expect(p.locator(".duel")).to_have_attribute("aria-label", re.compile("Second Miner .* Third Knight"))
        await p.locator('#level-mode label:has(input[value="virtual"])').click()
        for pair, levels in [("1-2", [150, 150]), ("0-1", [149, 150])]:
            await self.pair(pair)
            for i, level in enumerate(levels):
                await expect((await self.rope("Invention")).nth(i)).to_contain_text(f"{level} poz.")
        await expect(p.locator("#compare-ties summary")).to_contain_text("Defence")
        await expect((await self.rope("Defence")).first).to_contain_text("120 poz.")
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
            await self.pair("0-2")
            mining = await self.rope("Mining")
            await expect(mining.first).to_contain_text(f"+{days} XP")
            await expect(mining.nth(1)).to_contain_text("Brak danych historycznych")
            await expect((await self.rope("Defence")).first).to_contain_text("0 XP")
            await expect(self.row("summary", "Questy i miniquesty")).to_contain_text("Brak danych historycznych")
            await expect(p.locator(".player-state").first).to_contain_text("Od ")
        await p.locator('#level-mode label:has(input[value="actual"])').click()
        await expect((await self.rope("Mining")).first).to_contain_text("poz. · Brak danych historycznych")
        await p.locator('#period label:has(input[value="0"])').click()
        total = self.row("summary", "Total XP")
        for width in [390, 320]:
            await p.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            await self.pair("0-1")
            await expect(total.locator("td:visible")).to_have_count(2)
            await expect(total.locator("td").nth(2)).to_be_hidden()
            await self.pair("0-2")
            await expect(total.locator("td").nth(2)).to_be_visible()
            await expect(total.locator("td").nth(1)).to_be_hidden()
        self.assertEqual(len(self.calls), calls)
        await self.compare(["North Knight", "north_knight"])
        await expect(p.locator("#compare-status")).to_contain_text("różne nicki")
        self.assertEqual(len(self.calls), calls)

    async def test_search_finds_quest_hidden_by_filter(self):
        p = self.page
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#player")).to_have_text(NAMES[0])
        await p.locator("#quest-search").fill("Quest 1")
        await expect(p.locator("#quest-list")).to_contain_text("Nic w filtrze „Do zrobienia”.")
        await p.get_by_role("button", name="Pokaż 1 wynik ze wszystkich questów").click()
        await expect(p.locator("#quest-list .quest-open")).to_have_count(1)
        await expect(p.locator("#quest-list")).to_contain_text("Ukończony")
        await expect(p.locator('#quest-status input[value="all"]')).to_be_checked()
        await p.locator("#quest-search").fill("zxqw")
        await expect(p.locator("#quest-list")).to_contain_text("Brak questów pasujących do filtrów.")
        await expect(p.locator(".quest-elsewhere")).to_have_count(0)

    async def test_chronicle_starts_with_fresh_levels(self):
        p = self.page
        await p.goto(self.url)
        # Dwa zwykłe awanse po queście nie tworzą serii, a mimo to otwierają Kronikę.
        chapters = await p.evaluate("""() => {
            const level = (date, name, value) => ({ date, type: 'rs_plog_levelup_count', text: `Levelled up ${name}.`,
                details: `I levelled my ${name} skill, I am now level ${value}.` });
            const quest = { date: '2026-12-01T10:00:00Z', type: 'rs_plog_quest', text: 'Quest complete: Temple of Ikov', details: '' };
            const titles = events => buildChapters(events).map(chapter => [chapter.title, chapter.text]);
            const [a, b, c] = [level('2026-12-03T10:00:00Z', 'Ranged', 91), level('2026-12-05T10:00:00Z', 'Ranged', 92), level('2026-12-05T11:00:00Z', 'Magic', 91)];
            return [titles([quest, a, b])[0], titles([quest, a, b, c])[0], titles([a, b]).length];
        }""")
        self.assertEqual(chapters, [["Ranged 92", "Ostatnie awanse: 2"], ["Ostatnie awanse", "3 nowe poziomy"], 0])

    async def test_missing_script_reloads_once_then_explains(self):
        p = self.page
        failures = [1]

        async def flaky(route):
            if failures and failures[0] != 0:
                failures[0] -= 1
                await route.abort()
            else:
                await route.continue_()

        await p.route("**/chronicle.js*", flaky)
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p.locator("#skill-list li")).to_have_count(29)
        self.assertIsNone(await p.evaluate("sessionStorage.getItem('rs-helper:reload')"))
        # Gdy skrypt nadal nie dochodzi, strona nie kręci się w kółko, tylko mówi, co zrobić.
        failures[0] = -1
        await p.goto(self.url)
        await expect(p.get_by_role("alert")).to_contain_text("odśwież stronę")
        # Błąd po braku skryptu jest tu zamierzony.
        self.assertTrue(all("closeAway" in str(error) for error in self.errors), self.errors)
        self.errors.clear()

    async def test_quest_blockers_from_vicky_profile(self):
        p = self.page
        await p.set_viewport_size({"width": 320, "height": 844})
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await p.locator("#quest-search").fill("'Phite Club")
        await p.locator("#quest-list .quest-open").click()
        card = p.locator("#quest-sheet")
        # Cała droga jest na mapie, nic się w karcie nie rozwija, a pod mapą stoi wybrany krok.
        route = card.locator(".route-sky")
        pick = card.locator(".route-pick")
        await expect(route.get_by_role("button", name="Our Man in the North")).to_be_visible()
        await expect(route.locator("[data-kind=goal]")).to_have_text("'Phite Club")
        await expect(card.locator("details")).to_have_count(0)
        await expect(pick).to_contain_text("Możesz robić teraz")
        levels = card.locator(".level-rings li")
        await expect(levels.filter(has_text="Hunter")).to_contain_text("→ 73")
        await expect(levels.filter(has_text="Hunter")).to_contain_text("do Crocodile Tears")
        await expect(levels.filter(has_text="Fishing")).to_contain_text("→ 72")
        await expect(levels.filter(has_text="Woodcutting")).to_have_count(0)
        self.assertTrue(await card.locator(".sheet-body").evaluate("e => e.scrollWidth <= e.clientWidth"))
        # Quest z drogi otwiera się w tym samym oknie i ma powrót.
        await route.get_by_role("button", name=re.compile("^Crocodile Tears,")).click()
        await expect(route.locator("[aria-pressed=true]")).to_have_count(1)
        await expect(pick).to_contain_text("Crocodile Tears")
        await expect(pick).to_contain_text("Jeszcze zablokowany")
        await pick.get_by_role("button", name="Otwórz").click()
        await expect(card.locator("h2")).to_have_text("Crocodile Tears")
        await expect(card.locator(".pack-list")).to_contain_text("Rope")
        await card.get_by_role("button", name="← 'Phite Club").click()
        await expect(card.locator("h2")).to_have_text("'Phite Club")
        await expect(card.locator(".quest-back")).to_have_count(0)
        # „Wstecz” zamyka kartę i zostawia listę tak, jak była.
        await p.go_back()
        await expect(card).to_be_hidden()
        await expect(p.locator("#quest-search")).to_have_value("'Phite Club")
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        # Klawiatura: Enter na nazwie otwiera kartę, a po zamknięciu fokus wraca na nazwę.
        name = p.locator("#quest-list .quest-open")
        await name.focus()
        await p.keyboard.press("Enter")
        await expect(card).to_be_visible()
        await p.keyboard.press("Escape")
        await expect(card).to_be_hidden()
        await expect(name).to_be_focused()

    async def test_quest_card_lists_all_requirements(self):
        """Requirements stoją na karcie zawsze: spełnione, brakujące i te, których strona nie zna."""
        p = self.page
        snap = copy.deepcopy(SAMPLE)
        data = snap["playerData"]
        data["name"] = "Needy"
        data["skills"]["mining"].update(level=39, fine_xp=372240)
        for quest in data["quests"].values():
            quest.update(status="NOT_STARTED", eligible=False)
            if quest["title"] in ("Family Crest", "Shield of Arrav", "Cook's Assistant"):
                quest["status"] = {"Family Crest": "STARTED"}.get(quest["title"], "COMPLETED")
        self.snapshots["Needy"] = snap
        await p.goto(self.url + "?nick=Needy")
        await expect(p.locator("#player")).to_have_text("Needy")
        card = p.locator("#quest-sheet")
        rows = card.locator(".need-row")

        async def show(title):
            await p.evaluate("title => openQuestCard([...profilePlayer.quests].find(([, q]) => q.title === title)[0])", title)
            await expect(rows.or_(card.locator(".need-none")).first).to_be_visible()

        async def close():
            await card.locator(".sheet-close").click()
            await expect(card).to_be_hidden()
            # Zamknięcie cofa historię; karta otwarta wcześniej niż to cofnięcie od razu by zniknęła.
            await p.wait_for_function("!history.state?.sheet")

        async def met(text):
            return await rows.filter(has_text=text).get_attribute("data-met")

        await show("Family Crest")
        await expect(rows).to_have_count(4)
        self.assertEqual([await met(name) for name in ["Crafting 40", "Smithing 40", "Mining 40"]], ["true", "true", "false"])
        await expect(rows.filter(has_text="Mining 40")).to_contain_text("masz 39")
        await close()
        await show("The Temple at Senntisten")
        self.assertEqual(await met("125 Kudos"), "unknown")
        await close()
        # Quest z listy otwiera się w tym samym oknie.
        await show("Heroes' Quest")
        self.assertEqual([await met("Shield of Arrav"), await met("Dragon Slayer")], ["true", "false"])
        await expect(rows.filter(has_text="Quest Points 56")).to_have_count(1)
        await rows.filter(has_text="Dragon Slayer").click()
        await expect(card.locator("h2")).to_have_text("Dragon Slayer")
        await close()
        await show("Cook's Assistant")
        await expect(card.locator(".need-none")).to_have_text("Ten quest nie wymaga żadnych poziomów ani innych questów.")

    async def test_quest_card_long_route_done_quest_and_failed_catalog(self):
        p = self.page
        snap = copy.deepcopy(SAMPLE)
        data = snap["playerData"]
        data["name"] = "Fresh"
        snap["history"] = []
        for quest in data["quests"].values():
            quest.update(status="NOT_STARTED", eligible=False)
            if quest["title"] == "Cook's Assistant":
                quest["status"] = "COMPLETED"
        data["qp"] = 1
        self.snapshots["Fresh"] = snap
        broken = [True]
        async def catalog(route):
            await (route.abort() if broken[0] else route.continue_())
        await p.route("**/data/quest-requirements.json", catalog)
        await p.goto(self.url + "?nick=Fresh")
        await expect(p.locator("#player")).to_have_text("Fresh")
        card = p.locator("#quest-sheet")
        await p.locator("#quest-search").fill("While Guthix Sleeps")
        await p.locator("#quest-list .quest-open").first.click()
        await expect(card).to_contain_text("Nie udało się wczytać wymagań.")
        broken[0] = False
        await card.get_by_role("button", name="Spróbuj ponownie").click()
        orbs = card.locator(".route-orb")
        await expect(orbs.first).to_be_visible()
        self.assertGreater(await orbs.count(), 15)
        # Gwiazdy z nazwami nie wychodzą poza mapę ani na siebie nie wchodzą.
        for width in [320, 390, 1280]:
            await p.set_viewport_size({"width": width, "height": 800})
            await card.locator(".sheet-close").click()
            await expect(card).to_be_hidden()
            await p.locator("#quest-list .quest-open").first.click()
            await expect(orbs.first).to_be_visible()
            clash = await card.evaluate("""card => {
                const sky = card.querySelector('.route-sky').getBoundingClientRect();
                const names = [...card.querySelectorAll('.route-orb > span')].map(e => [e.textContent, e.getBoundingClientRect()]);
                const bad = names.filter(([, b]) => b.left < sky.left - 1 || b.right > sky.right + 1).map(([name]) => name);
                names.forEach(([a, x], i) => names.slice(i + 1).forEach(([b, y]) => {
                    if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) bad.push(`${a} / ${b}`);
                }));
                return bad;
            }""")
            self.assertEqual(clash, [], width)
        await card.locator(".sheet-close").click()
        await p.locator('#quest-status label:has(input[value="COMPLETED"])').click()
        await p.locator("#quest-search").fill("Cook's Assistant")
        await p.locator("#quest-list .quest-open").click()
        await expect(card).to_contain_text("Masz ten quest za sobą.")
        await expect(card.locator(".pack-list, .route-sky")).to_have_count(0)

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
        rows = p.locator("#quest-list > li")
        need = lambda row: row.locator(".quest-need")
        await expect(need(rows.first)).to_contain_text("W toku")
        self.assertNotIn("Ukończony", await p.locator("#quest-list .quest-need").all_text_contents())
        await expect(p.locator("#result-count")).to_contain_text(f"z {todo}")
        if started < 12 and ready:
            first_ready = rows.nth(started)
            await expect(need(first_ready)).to_have_text("Możesz zacząć")
        await p.locator('#quest-status label:has(input[value="READY"])').click()
        await expect(p.locator("#result-count")).to_contain_text(f"z {ready}" if ready else "0 wyników")
        # Same gotowe questy układa trudność, bo gotowość mają jednakową; inne filtry wracają do gotowości.
        first_sort = p.locator("#quest-sort label").first
        await expect(first_sort).to_have_text("Najłatwiejsze")
        order = {"Novice": 0, "Intermediate": 1, "Experienced": 2, "Master": 3, "Grandmaster": 4, "Special": 5}
        shown = await p.locator("#quest-list > li").evaluate_all(
            "rows => rows.map(row => row.querySelector('.quest-difficulty')?.textContent ?? '')")
        ranks = [order.get(name, 9) for name in shown]
        self.assertEqual(ranks, sorted(ranks))
        await p.locator('#quest-status label:has(input[value="TODO"])').click()
        await expect(first_sort).to_have_text("Gotowość")
        await expect(need(rows.first)).to_contain_text("W toku")
        await p.locator('#quest-status label:has(input[value="READY"])').click()
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await p.set_viewport_size({"width": 1280, "height": 900})
        await expect(rows.first.locator(".quest-meta")).to_be_visible()

    async def test_near_levels_quest_cape_and_gains(self):
        p = self.page
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p).to_have_title("Vicky_y · RS Helper")
        await expect(p.locator("#expedition .expedition-choices").first.locator("> li")).to_have_count(3)
        data = SAMPLE["playerData"]
        missing_qp = data["qp_max"] - data["qp"]
        cape = p.locator("#quest-cape")
        if missing_qp:
            await expect(cape).to_contain_text(f"{missing_qp} QP")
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
                await expect(cape).to_contain_text(f"odblokowuje {best}")
                await cape.locator("button").click()
                shown = p.locator("#quest-sheet")
                await expect(shown.locator(".quest-unlocks")).to_have_text(f"odblokowuje {best}")
                await shown.locator(".sheet-close").click()
                await expect(shown).to_be_hidden()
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
        near = p.locator("#near-levels .skill-name")
        names = await near.all_text_contents()
        # Invention ma własną krzywą XP i nie ma jej w wyliczeniu testu.
        if "Invention" not in names:
            self.assertEqual(names, expected)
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
        # Początkująca postać dostaje pierwszy quest i nic, co opiera się na historii.
        choices = p.locator("#expedition .expedition-choice")
        await choices.filter(has_text="Quest Cape").click()
        await expect(p.locator(".expedition-now")).to_contain_text("Cook's Assistant")
        await expect(p.locator("#player-card")).to_have_attribute("data-metal", "bronze")
        await expect(p.locator("#cape-count")).to_have_text("pierwsza w drodze")
        await expect(p.locator("#history-ghost")).to_be_hidden()
        await expect(p.locator("#away")).to_be_hidden()

    async def test_chat_log_stats_tab_and_theme(self):
        p = self.page
        await p.add_init_script("localStorage.setItem('rs-helper:theme', 'astral')")
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        # Motyw jest ustawiony w <head>, zanim wczyta się arkusz i skrypty.
        self.assertEqual(await p.evaluate("document.documentElement.dataset.theme"), "astral")
        events = json.loads((ROOT / "vicky_y.json").read_text())["playerEvents"]["events"]
        # Dziennik łączy ostatnie wpisy z Jagex z archiwum śledzonej postaci.
        archive = json.loads((ROOT / "data/events/vicky_y.json").read_text())
        events = list({(e["date"], e["type"], e["text"]): e for e in [*archive, *events]}.values())
        await expect(p.locator("#event-count")).to_contain_text(str(len(events)))
        await p.locator("#chat-log > summary").click()
        quest_types = {"rs_plog_quest", "rs_plog_qp_milestone"}
        await p.locator('[data-event-filter="quests"]').click()
        types = await p.locator("#recent-events li, #past-events li").evaluate_all("items => items.map(i => i.dataset.type)")
        expected = sum(e["type"] in quest_types for e in events)
        self.assertEqual(len(types) if expected else 0, expected)
        self.assertTrue(all(t in ("quest", "qp_milestone") for t in types if t))
        await p.locator('[data-event-filter="all"]').click()
        tiles = p.locator("#skill-list li")
        await expect(tiles).to_have_count(29)
        await tiles.nth(7).locator(".skill-open").focus()
        await expect(p.locator(".touch-tip")).to_contain_text("Herblore")
        await expect(p.locator(".touch-tip")).to_contain_text("XP:")
        # Jest jeden styl; zapisany kiedyś wybór Old School niczego nie zmienia i znika z pamięci.
        await expect(p.locator(".style-picker")).to_have_count(0)
        await p.evaluate("localStorage.setItem('rs-helper:style', 'classic')")
        await p.reload()
        await expect(tiles).to_have_count(29)
        self.assertIsNone(await p.evaluate("localStorage.getItem('rs-helper:style')"))
        await expect(p.locator("html")).to_have_attribute("data-theme", "astral")

    async def test_profile_slow_partial_and_races(self):
        p = self.page
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p.locator("#chapters > li")).to_have_count(3)
        await expect(p.locator("#lookup")).to_be_hidden()
        gielinor = p.get_by_role("button", name="Gielinor")
        astral = p.get_by_role("button", name="Astral")
        await p.locator("#look-open").click()
        await expect(gielinor).to_have_attribute("aria-pressed", "true")
        await astral.focus()
        await astral.press("Space")
        await expect(astral).to_have_attribute("aria-pressed", "true")
        await expect(gielinor).to_have_attribute("aria-pressed", "false")
        await p.locator("#look-sheet .sheet-close").click()
        await p.wait_for_function("!history.state?.sheet")
        await p.reload()
        await expect(p.locator("html")).to_have_attribute("data-theme", "astral")
        await p.locator("#look-open").click()
        await expect(astral).to_have_attribute("aria-pressed", "true")
        await p.locator("#look-sheet .sheet-close").click()
        await p.wait_for_function("!history.state?.sheet")
        await expect(p.locator("#chapters > li")).to_have_count(3)
        await expect(p.locator("#skill-list li").first).to_contain_text("Attack")
        await p.set_viewport_size({"width": 320, "height": 844})
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await p.locator("#quest-list .quest-open").first.click()
        await expect(p.locator("#quest-sheet .quest-chips")).to_contain_text(re.compile("Members|F2P"))
        await p.locator("#quest-sheet .sheet-close").click()
        await expect(p.locator("#quest-sheet")).to_be_hidden()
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
        await expect((await self.rope("Mining")).first).to_contain_text("80 poz.")
        await p.emulate_media(reduced_motion="reduce")
        self.assertEqual(await p.locator(".skeleton:visible").first.evaluate(
            "node => getComputedStyle(node).animationName"), "none")
        del self.snapshots[NAMES[1]]["playerData"]["quests"]
        await self.compare(NAMES[:2])
        # Inny skład korzysta ze świeżych odczytów; ten sam pojedynek wysłany ponownie pobiera dane od nowa.
        await self.compare(NAMES[:2])
        self.delays[NAMES[2]].set()
        await expect(p.locator("#player-states")).to_contain_text("Dane częściowe")
        await expect(p.locator(".player-state")).to_have_count(2)
        await p.locator('#quest-view label:has(input[value="todo"])').click()
        await expect(p.locator("#compare-quests")).to_contain_text("Brak potwierdzonych")
        await p.locator('#quest-view label:has(input[value="all"])').click()
        await expect(self.row("quests", "Quest 0").locator("td").nth(1)).to_contain_text("Brak danych")
        await p.locator('.back-link[href="#lookup"]').click()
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
        await expect(p.locator("#history-summary")).to_contain_text("3 odczyty")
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
        self.assertEqual(await page.evaluate("Object.keys(localStorage)"), ["rs-helper:visit:vicky y"])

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
            for pair in [(0, 1), (0, 2)]:
                await self.pair(f"{pair[0]}-{pair[1]}")
                players = await self.rope(skill)
                for side, index in enumerate(pair):
                    await expect(players.nth(side)).to_contain_text(f"{expected[index]} poz.")
            await expect(p.locator(f'.rope-row[data-skill="{skill}"] img')).to_be_hidden()
        await expect(self.row("summary", "Total level").locator("td").nth(2)).to_contain_text("Brak danych")
        await expect((await self.rope("Magic")).nth(1)).to_contain_text("Brak danych")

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
            await expect((await self.rope("Mining")).first).to_contain_text("79 poz.")
            await expect(p.locator(".skeleton:visible")).to_have_count(0)
        self.snapshots[NAMES[0]] = fixture(0)
        await self.compare(NAMES[:2])
        await expect((await self.rope("Mining")).first).to_contain_text("80 poz.")
        for days in (7, 30):
            await p.locator(f'#period label:has(input[value="{str(days)}"])').click()
            await expect((await self.rope("Mining")).first).to_contain_text("+1 poz.")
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

    async def test_today_gains_need_reading_from_previous_day(self):
        p = self.page
        snap = self.snapshots[NAMES[0]]
        now = {k: v["fine_xp"] / 10 for k, v in snap["playerData"]["skills"].items()}
        today = p.locator("#skill-gains tfoot td").first
        for index, (days, xp) in enumerate([(3, "—"), (1, "+500,0k")]):
            skills = {**now, "attack": now["attack"] - 500_000}
            snap["history"] = [{"at": (END - timedelta(days=days)).isoformat(), "skills": skills, "total": sum(skills.values())}]
            await p.evaluate("localStorage.clear()") if index else None
            await p.goto(self.url + f"?nick=North Knight&again={index}")
            await p.locator('[data-skill-view="gains"]').click()
            await expect(today).to_have_text(xp)
        await expect(p.locator("#skill-gains tfoot td").nth(1)).to_have_text("+500,0k")

    async def test_character_outside_hiscores_has_profile_without_ranks(self):
        p = self.page
        self.snapshots[NAMES[0]]["hiscores"] = None
        self.with_hiscores(self.snapshots[NAMES[1]])
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#hero-badges")).to_contain_text("Rangabrak")
        await expect(p.locator("#minigames")).to_be_hidden()
        await expect(p.locator("#skill-list .skill-card")).to_have_count(29)
        await p.goto(self.url + "?vs=North%20Knight,Second%20Miner#compare")
        await expect(p.locator(".duel")).to_have_count(1)

    async def test_profile_combat_ranks_minigames_and_share(self):
        p = self.page
        self.with_hiscores(self.snapshots[NAMES[0]])
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#player")).to_have_text("North Knight")
        badges = p.locator("#hero-badges")
        await expect(badges).to_contain_text(f"Combat level{self.combat(self.snapshots[NAMES[0]])}")
        await expect(badges).to_contain_text("Ranga#12\u00a0345")
        await expect(p.locator("#minigames")).to_be_visible()
        await expect(p.locator('#profile-nav a[href="#minigames"]')).to_be_visible()
        await expect(p.locator("#minigames .minigame-list")).to_contain_text("Castle Wars")
        await expect(p.locator("#minigames .minigame-list")).not_to_contain_text("Duel Tournament")
        await expect(p.locator("#minigames .clue-row")).to_contain_text("12")
        mining = p.locator("#skill-list .skill-card").filter(has=p.get_by_text("Mining", exact=True))
        self.assertIn("Ranga: #367", await mining.locator(".skill-open").get_attribute("data-tip"))
        await p.locator("#profile-share").click()
        dialog = p.locator("#share-dialog")
        await expect(dialog).to_be_visible()
        await expect(dialog.locator("img")).to_have_attribute("src", re.compile("^blob:"))
        await expect(dialog.locator("input")).to_have_value(re.compile(r"\?nick=North%20Knight$"))
        await dialog.get_by_role("button", name="Zamknij udostępnianie").click()
        # Okno zdejmuje też swój wpis z historii; dopiero potem można iść dalej.
        await p.wait_for_function("!history.state?.sheet")
        # Stara odpowiedź Workera: bez rang i minigier, poziom bojowy liczy się z poziomów.
        await p.goto(self.url + "?nick=Second Miner")
        await expect(p.locator("#player")).to_have_text("Second Miner")
        await expect(badges).to_contain_text(f"Combat level{self.combat(self.snapshots[NAMES[1]])}")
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
        await expect(p.locator("#player-card")).to_have_attribute("data-metal", "primal")
        await expect(p.locator("#near-levels")).to_be_hidden()
        await expect(p.locator("#cape-row")).to_contain_text("Max Cape")
        await expect(p.locator("#expedition")).not_to_contain_text("200m XP")
        await p.locator("#skill-list .skill-open").first.click()
        await expect(p.locator("#skill-sheet")).to_contain_text("200m XP. Wyżej się nie da.")
        # Bez żadnego celu strona nie udaje, że brakuje danych.
        snap["playerData"]["quests"] = {"81": {"title": "Tears of Guthix", "status": "COMPLETED", "eligible": True, "qp": 1, "difficulty": 0, "members": True}}
        snap["playerData"]["qp"] = snap["playerData"]["qp_max"]
        await p.goto(self.url + "?nick=Max Player&again=1")
        await expect(p.locator("#expedition")).to_contain_text("nie ma już dla Ciebie wyprawy")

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
        ropes = p.locator("#compare-skills .rope-row")
        await expect(ropes.first).to_contain_text(gaps[0][1].title())
        await expect(ropes).to_have_count(len(gaps))
        await expect(p.locator("#compare-ties summary")).to_contain_text(f"Remisy: {ties}")
        await expect(p.locator("#compare-ties")).not_to_have_attribute("open", "")
        await expect(self.row("summary", "Ranga ogólna").locator("td").first).to_contain_text("#12")
        await expect(self.row("minigames", "Castle Wars: rozegrane gry").locator("td").nth(1)).to_have_text("—")
        await p.locator('#skill-order label:has(input[value="game"])').click()
        await expect(ropes.first).to_contain_text("Attack")
        # Miara „% drogi do limitu” wyrównuje różne konta; dłuższy pasek ma zawsze wygrywający.
        await p.locator('#rope-measure label:has(input[value="cap"])').click()
        mining = p.locator('.rope-row[data-skill="Mining"]')
        await expect(mining.locator(".rope-value").first).to_contain_text("%")
        await expect(mining.locator('.rope-side[data-side="right"]')).to_have_attribute("data-winner", "")
        # Paski rosną do swojej długości, więc mierzymy je po animacji.
        await mining.locator(".rope-bar > span").evaluate_all("bars => Promise.all(bars.flatMap(b => b.getAnimations()).map(a => a.finished))")
        bars = await mining.locator(".rope-bar > span").evaluate_all("bars => bars.map(b => b.getBoundingClientRect().width)")
        self.assertLess(bars[0], bars[1])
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
        # Okno zdejmuje też swój wpis z historii; dopiero potem można iść dalej.
        await p.wait_for_function("!history.state?.sheet")
        # Powrót do wyszukiwarki zdejmuje pojedynek z adresu.
        await p.locator('.back-link[href="#lookup"]').click()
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
        await p.locator("#compare-form button[type=submit]").click()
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
        for width in [900, 1100, 1220, 1280, 1600]:
            await p.set_viewport_size({"width": width, "height": 900})
            rows = await p.locator("#profile-nav a:visible").evaluate_all("a => new Set(a.map(e => e.offsetTop)).size")
            self.assertEqual(rows, 1, width)
            self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"), width)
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

    async def test_skills_tab_toggles_side_panel_without_scrolling(self):
        p = self.page
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        tab = p.locator('#profile-nav a[href="#skills"]')
        panel = p.locator("#skills")
        # Wiersz listy questów pod paskiem: nad nim zmienia się układ, a on ma zostać w miejscu.
        row_top = "document.querySelectorAll('#quest-list > li')[2].getBoundingClientRect().top"
        await expect(tab).to_have_attribute("aria-expanded", "true")
        await p.evaluate("scrollTo(0, 0)")
        await p.evaluate("document.querySelectorAll('#quest-list > li')[2].scrollIntoView()")
        await p.wait_for_timeout(200)
        before = await p.evaluate(row_top)
        for shown in [False, True]:
            # Kliknięcie Playwrighta samo przewija stronę, więc klikamy z poziomu strony.
            await tab.evaluate("link => link.click()")
            await expect(panel).to_be_visible(visible=shown)
            await expect(tab).to_have_attribute("aria-expanded", str(shown).lower())
            await p.wait_for_timeout(300)
            self.assertAlmostEqual(await p.evaluate(row_top), before, delta=2, msg=shown)
        # Wybór zostaje po przeładowaniu, ale link prosto do skilli pokazuje panel.
        await tab.click()
        await p.reload()
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(panel).to_be_hidden()
        await expect(tab).to_have_attribute("aria-expanded", "false")
        # Na telefonie zakładka dalej prowadzi do sekcji, nawet gdy na komputerze panel był schowany.
        await p.set_viewport_size({"width": 390, "height": 844})
        await expect(panel).to_be_visible()
        self.assertIsNone(await tab.get_attribute("aria-expanded"))
        await tab.click()
        await expect(p.locator("#skills h2")).to_be_in_viewport()
        await expect(tab).to_have_attribute("aria-current", "location")
        await p.set_viewport_size({"width": 1280, "height": 900})
        await p.goto(self.url + "?demo=1&x=1#skills")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(panel).to_be_visible()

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
        self.assertIn("Poziom 116 z 120", await card("Thieving").locator(".skill-open").get_attribute("data-tip"))
        self.assertIsNotNone(await card("Agility").get_attribute("data-maxed"))
        self.assertIn("Następny poziom wirtualny (107)", await card("Agility").locator(".skill-open").get_attribute("data-tip"))
        await expect(p.locator("#skill-count")).to_have_text("99+: 28 z 29")
        near = p.locator("#near-levels")
        await expect(near.locator("li").first).to_contain_text("116 → 117")
        await expect(near).not_to_contain_text("Agility")
        await expect(p.locator("#cape-row > [data-next]")).to_contain_text("Cooking 99")
        await p.locator("#cape-all").click()
        await expect(p.locator("dialog[open]")).to_contain_text("28 z 29 skilli")
        # Każda peleryna ma swój krój: zwykła, master cape i Max Cape.
        art = lambda name: p.locator("dialog[open] .cape-card").filter(has_text=name).locator(".cape-art").first
        await expect(art("Cooking 99")).to_have_attribute("data-shape", "skill")
        await expect(art("Thieving: master cape")).to_have_attribute("data-shape", "master")
        await expect(art("Max Cape")).to_have_attribute("data-shape", "max")
        self.assertEqual(await p.evaluate("skillNames.filter(name => !capeColors[name]).length"), 0)
        # Grafika z gry dla każdej peleryny, a własny rysunek z ikoną skilla, gdy pliku brakuje.
        await expect(art("Max Cape").locator("img")).to_have_js_property("complete", True)
        self.assertEqual(await p.evaluate("""async () => {
          const names = ['max', 'quest', ...skillNames.flatMap(name => [name.toLowerCase(), `${name.toLowerCase()}-master`])];
          const replies = await Promise.all(names.map(name => fetch(`./capes/${name}.webp`)));
          return names.filter((name, index) => !replies[index].ok);
        }"""), [])
        await p.route("**/capes/cooking.webp", lambda route: route.abort())
        await p.evaluate("document.body.append(Object.assign(capeArt({ skill: 'Cooking' }), { id: 'cape-fallback' }))")
        await expect(p.locator("#cape-fallback svg .cape-cloth")).to_have_count(1)

    async def test_quest_cape_ignores_seasonal_quests_and_counts_zero_qp(self):
        p = self.page
        snap = fixture(0)
        quest = lambda title, status, qp, eligible=True: {"title": title, "status": status, "qp": qp, "eligible": eligible, "difficulty": 0, "members": True}
        snap["playerData"].update(qp=1, qp_max=6, quests={
            "534": quest("All Souls' Eve", "NOT_STARTED", 0), "173": quest("Sheep Shearer (miniquest)", "NOT_STARTED", 0),
            "470": quest("The Vault of Shadows", "NOT_STARTED", 0), "81": quest("Tears of Guthix", "COMPLETED", 1),
            "160": quest("While Guthix Sleeps", "NOT_STARTED", 5, False)})
        self.snapshots["Caped"] = snap
        await p.goto(self.url + "?nick=Caped")
        cape = p.locator("#quest-cape")
        await expect(cape).to_contain_text("brakuje 2 questów")
        await expect(cape).to_contain_text("The Vault of Shadows")
        await expect(p.locator("#completed")).to_have_text("1")
        await expect(p.locator("#completed-max")).to_have_text(" / 3")
        await expect(p.locator("#expedition")).not_to_contain_text("All Souls")
        eve = p.locator("#quest-list > li").filter(has_text="All Souls' Eve")
        await expect(eve).to_contain_text("Sezonowy")
        # Ukończony Tears of Guthix nie może wrócić jako brak w While Guthix Sleeps.
        sleeps = p.locator("#quest-list > li").filter(has_text="While Guthix Sleeps")
        await sleeps.locator(".quest-open").click()
        card = p.locator("#quest-sheet")
        await expect(card).to_contain_text("Defender of Varrock")
        await expect(card.locator(".need-row").filter(has_text="Tears of Guthix")).to_have_attribute("data-met", "true")
        await expect(card.locator(".route-sky")).not_to_contain_text("Tears of Guthix")
        snap["playerData"]["qp"] = 6
        snap["playerData"]["quests"] = {"81": quest("Tears of Guthix", "COMPLETED", 1), "534": quest("All Souls' Eve", "NOT_STARTED", 0)}
        await p.reload()
        await expect(p.locator("#cape-row")).to_contain_text("Quest Cape")

    async def test_quest_catalog_is_clean(self):
        catalog = json.loads((ROOT / "data/quest-requirements.json").read_text())
        known = set(catalog["quests"])
        self.assertEqual({t for t in [*catalog["ids"].values(), *catalog["titles"].values()] if t not in known}, set())
        for title, entry in catalog["quests"].items():
            for text in entry.get("manual", []):
                self.assertNotRegex(text, r"[{}|]|\[\[|\b(or|for|of)$|\((or )?to (buy|enter)|\(\)", title)
            for required in entry.get("requires", []):
                # Druga nazwa tego samego questa ukryłaby jego status w profilu.
                self.assertFalse(required.endswith(" (quest)") and required[:-8] in known, required)
        for quest_id, quest in SAMPLE["playerData"]["quests"].items():
            self.assertIn(quest_id, catalog["ids"], quest["title"])

    async def test_replayed_quest_and_settled_conditions(self):
        """Powtarzana Dimension of Disaster zostaje ukończona, a spełnionych warunków nie trzeba sprawdzać w grze."""
        p = self.page
        snap = copy.deepcopy(SAMPLE)
        snap.pop("hiscores", None)
        data = snap["playerData"]
        data["name"] = "Replayer"
        by_title = {quest["title"]: quest for quest in data["quests"].values()}
        for title, quest in by_title.items():
            quest["status"] = "NOT_STARTED" if title.startswith("Dimension of Disaster") else "COMPLETED"
        by_title["Dimension of Disaster"]["status"] = "STARTED"
        # Bez kompletu QP: w nadwyżce widać dziesięć punktów z powtarzanego questa.
        by_title["Swan Song"].update(status="NOT_STARTED", eligible=False)
        data["qp"] = data["qp_max"] - by_title["Swan Song"]["qp"]
        self.snapshots["Replayer"] = snap
        await p.goto(self.url + "?nick=Replayer")
        await expect(p.locator("#quest-cape")).to_contain_text("brakuje 1 questa")
        # Przed pierwszym ukończeniem nadwyżki nie ma, więc quest zostaje na liście.
        data["qp"] -= sum(quest["qp"] for title, quest in by_title.items() if title.startswith("Dimension of Disaster"))
        await p.reload()
        await expect(p.locator("#quest-cape")).to_contain_text("brakuje 2 questów")
        checks = await p.evaluate("""async () => {
          const catalog = await loadQuestCatalog();
          const met = (text, player = profilePlayer) => conditionMet(text, player, catalog);
          const weak = { ...profilePlayer, current: { ...profilePlayer.current, levels: { Attack: 60, Strength: 60, Defence: 1 } } };
          const guild = catalog.quests['While Guthix Sleeps'].manual.find(text => text.includes("Warriors' Guild"));
          return [met('Ability to enter Morytania'), met('Częściowe ukończenie — Swan Song'), met('125 Kudos'), met(guild), met(guild, weak),
            provenByLater('Anachronia base camp tutorial', profilePlayer, catalog), inventionLock({ Crafting: 80, Divination: 79, Smithing: 1 })];
        }""")
        self.assertEqual(checks, [True, False, False, True, False, True, "Invention odblokujesz po wbiciu 80 w Divination i Smithing."])

    async def test_backpack_lists_parts_and_tool_belt(self):
        items = await self.page.evaluate("""() => [
          packItem('Ring of charos (a)\\n- or 5,000 coins'),
          packItem('Knife (tool belt works; can be obtained during quest)'),
          packItem('Secateurs (tool belt will not work, can be obtained during the quest)'),
          packList('X', { manual: ['Przedmioty — Obtained during quest\\n- Cabbage', 'Przedmioty — For the ritual\\n- 4 light sources', '125 Kudos'] })]""")
        self.assertEqual(items[0], {"name": "Ring of charos (a)", "note": "", "parts": ["or 5,000 coins"]})
        self.assertEqual(items[1]["note"], "wystarczy ten z tool belt, można zdobyć w trakcie questa")
        self.assertIn("will not work", items[2]["note"])
        self.assertEqual(items[3], {"items": ["For the ritual\n- 4 light sources"], "checks": [], "conditions": ["125 Kudos"]})

    async def test_boss_kills_share_one_polish_entry(self):
        p = self.page
        snap = fixture(0)
        texts = ["I killed  Nex.", "I killed 4 Nexes.", "I killed  Kerapac, the bound.", "I killed 3 Kerapacs.",
                 "I killed 2 (Hard mode) Commander Zilyanas.", "I killed 15 Dagannoth Kings.", "I killed many Rakshas.",
                 "I killed  the Ambassador.", "I killed  Dagannoth King.",
                 "I killed 4 Telos.", "I killed  Telos."]
        snap["playerEvents"] = {"name": "North Knight", "events": [
            {"date": f"2026-12-06T{20 - i}:00:00Z", "type": "rs_plog_npc_kill_count", "text": t, "details": t} for i, t in enumerate(texts)]}
        self.snapshots[NAMES[0]] = snap
        await p.goto(self.url + "?nick=North Knight")
        lines = p.locator("#recent-events li > p")
        await expect(lines).to_have_text(["Pokonano: Nex ×5.", "Pokonano: Kerapac ×4.", "Pokonano: Commander Zilyana (hard mode) ×2.",
                                          "Pokonano: Dagannoth Kings ×16.", "Pokonano wiele razy: Raksha.", "Pokonano: Ambassador."])
        await expect(p.locator("#past-events li > p")).to_have_text(["Pokonano: Telos ×5."])
        # Ten sam drop też zajmuje jeden wiersz.
        snap["playerEvents"]["events"] = [
            {"date": f"2026-12-06T{20 - i}:00:00Z", "type": "rs_plog_item_found_nowhere", "text": t, "details": t}
            for i, t in enumerate(["I found a crystal triskelion fragment."] * 3 + ["I found a pair of dragon boots."])]
        await p.goto(self.url + "?nick=North Knight&again=1")
        await expect(lines).to_have_text(["Zdobyto: crystal triskelion fragment ×3.", "Zdobyto: dragon boots."])

    async def test_log_of_other_players_is_polish_and_dated(self):
        p = self.page
        snap = fixture(0)
        # Prawdziwe teksty z dzienników innych graczy; każdy ma polską linię.
        lines = [
            ("levelup_all_milestone", "Levelled all skills over 5", "Każdy skill ma już co najmniej poziom 5."),
            ("levelup_total_milestone", "2700 Total levels gained", "Total level 2700."),
            ("music_milestone", "750 songs unlocked", "Masz już 750 utworów z gry."),
            ("special_event", "Solved an archaeological mystery.", "Rozwiązano zagadkę archeologiczną."),
            ("special_event", "Maintained Clan Fealty 3", "Utrzymano Clan Fealty na randze 3."),
            ("finished_trail", "Elite treasure trail completed.", "Ukończono elite clue scroll."),
            ("champions_challenge", "Challenged by the Ghoul Champion.", "Wyzwanie rzuca Ghoul Champion."),
            ("dungeons_spend_token", "Rapid Renewal prayer bought.", "Kupiono za tokeny z Daemonheim: prayer Rapid Renewal."),
            ("dungeons_found_book", "Daemonheim's history uncovered, 21 volumes found.", "Daemonheim: masz już 21 tomów historii."),
            ("item_found", "I found Newton, the Magic pet.", "Zdobyto peta: Newton (Magic)."),
            ("npc_defeat", "I defeated the Queen Black Dragon 8 times.", "Pokonano: Queen Black Dragon ×8."),
            ("wof_drop", "Forsaken Bandos helmet obtained.", "Wygrano w Treasure Hunter: Forsaken Bandos helmet."),
            ("special_event", "Earnt my Intern qualification.", "Archaeology: zdobyto kwalifikację Intern."),
        ]
        events = [{"date": f"2023-08-16T{20 - i:02}:00:00Z", "type": "rs_plog_" + kind, "text": text, "details": text}
                  for i, (kind, text, _) in enumerate(lines)]
        # Próg QP należy do jednego questa, choć drugi skończył się w tej samej godzinie.
        events += [{"date": f"2023-08-10T02:{minute}:00Z", "type": "rs_plog_" + kind, "text": text, "details": text} for minute, kind, text in [
            (45, "quest", "Quest complete: Hermit Permits"), (28, "qp_milestone", "230 Quest Points obtained"),
            (28, "quest", "Quest complete: Hearts of Sanguine")]]
        snap["playerEvents"] = {"name": NAMES[0], "events": events}
        self.snapshots[NAMES[0]] = snap
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#chapters .chapter")).to_have_count(2)
        await expect(p.locator("#chapters .chapter").filter(has_text="230 Quest Points")).to_have_count(1)
        await expect(p.locator("#chapters .chapter").filter(has_text="Hearts of Sanguine")).to_contain_text("10 sierpnia 2023")
        log = p.locator("#chat-log .chat-log > li")
        for i, (_, _, polish) in enumerate(lines):
            await expect(log.nth(i).locator("p")).to_have_text(polish)
        await expect(log.first.locator("time")).to_have_text("16 sie 2023")

    async def test_third_player_stays_out_of_phone_tables_and_nick_follows_game(self):
        p = self.page
        # Pierwsi dwaj mają takie same questy; różnice wnosi tylko trzeci gracz, którego telefon nie pokazuje.
        self.snapshots["north knight"] = self.snapshots[NAMES[0]]
        self.snapshots[NAMES[1]]["playerData"]["quests"] = copy.deepcopy(self.snapshots[NAMES[0]]["playerData"]["quests"])
        await p.goto(self.url + "?vs=north%20knight,Second%20Miner,Third%20Knight#compare")
        await expect(p.locator("#player-states .skeleton:visible")).to_have_count(0)
        await expect(p.locator("#compare-picked-names")).to_have_text(" vs ".join(NAMES))
        await expect(p).to_have_title(" vs ".join(NAMES) + " · RS Helper")
        await self.pair("0-1")
        await expect(p.locator("#compare-quest-count")).not_to_have_text("Liczba wyników: 0")
        await p.set_viewport_size({"width": 390, "height": 844})
        await expect(p.locator("#compare-quest-count")).to_have_text("Liczba wyników: 0")
        await self.pair("0-2")
        await expect(p.locator("#compare-quest-count")).not_to_have_text("Liczba wyników: 0")

    async def test_invalid_nick_clears_previous_help(self):
        p = self.page
        await p.locator("#player-name").fill("Nobody")
        await p.locator("#lookup-submit").click()
        await expect(p.locator("#search-help")).to_be_visible()
        await p.locator("#player-name").fill("żółw")
        await p.locator("#lookup-submit").click()
        await expect(p.locator("#search-status")).to_contain_text("bez polskich znaków")
        await expect(p.locator("#search-help")).to_be_hidden()
        # Nick skopiowany z rankingu ma twardą spację.
        await p.locator("#player-name").fill("North\u00a0Knight")
        await p.locator("#lookup-submit").click()
        await expect(p.locator("#player")).to_have_text(NAMES[0])

    async def test_duel_without_history_and_with_archive_gap(self):
        p = self.page
        await p.goto(self.url + "?vs=North%20Knight,Third%20Knight#compare")
        duel = p.locator(".duel")
        await expect(duel.locator(".duel-score")).to_be_visible()
        await p.locator('#period label:has(input[value="7"])').click()
        await expect(duel).to_contain_text("Brakuje historii: Third Knight.")
        await expect(duel.locator(".duel-score, .duel-share")).to_have_count(0)
        # Zamiast 29 pustych wierszy: skille z przyrostem na górze, reszta pod jedną linijką.
        await expect(p.locator("#compare-skills [data-skill]")).to_have_count(1)
        await expect(p.locator("#compare-skills [data-skill]")).to_have_attribute("data-skill", "Mining")
        await expect(p.locator("#compare-ties summary")).to_contain_text("Bez przyrostu: 28 skilli")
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
        magic = (await self.rope("Magic")).first
        await expect(magic).to_contain_text("0 XP")
        await expect(magic).not_to_contain_text("−")

    async def test_back_walks_through_duels_and_reuses_readings(self):
        p = self.page
        picked = p.locator("#compare-picked-names")
        await p.goto(self.url + "?nick=North%20Knight")
        await expect(p.locator("#player")).to_have_text(NAMES[0])
        await p.locator("#profile-compare").click()
        await p.locator("#nick-2").fill(NAMES[1])
        await p.locator("#compare-form button[type=submit]").click()
        await expect(p.locator(".duel-score")).to_be_visible()
        await self.compare([NAMES[0], NAMES[2]])
        await expect(picked).to_have_text(f"{NAMES[0]} vs {NAMES[2]}")
        await expect(p.locator(".duel-score")).to_be_visible()
        # Świeże odczyty z tej wizyty wystarczą: każdy gracz został pobrany raz.
        self.assertEqual(sorted(self.calls), sorted(NAMES))
        await p.go_back()
        await expect(picked).to_have_text(f"{NAMES[0]} vs {NAMES[1]}")
        await expect(p).to_have_title(f"{NAMES[0]} vs {NAMES[1]} · RS Helper")
        await p.go_back()
        await expect(p.locator("#compare")).to_be_hidden()
        await expect(p.locator("#player")).to_have_text(NAMES[0])
        await p.go_forward()
        await expect(p.locator(".duel-score")).to_be_visible()
        await expect(p).to_have_title(f"{NAMES[0]} vs {NAMES[1]} · RS Helper")
        await p.go_forward()
        await expect(picked).to_have_text(f"{NAMES[0]} vs {NAMES[2]}")
        self.assertEqual(sorted(self.calls), sorted(NAMES))
        # „Porównaj” w nagłówku wraca do ostatniego pojedynku razem z jego adresem.
        await p.locator('.back-link[href="#lookup"]').click()
        await expect(p).not_to_have_url(re.compile("vs="))
        await p.locator(".compare-link").click()
        await expect(p).to_have_url(re.compile(r"\?vs=North%20Knight,Third%20Knight#compare$"))
        # „Porównaj z…” zaczyna od nowa, bez wyników poprzedniego pojedynku.
        await p.locator('.back-link[href="#lookup"]').click()
        await p.locator("#profile-compare").click()
        await expect(p.locator("#compare-results")).to_be_hidden()
        await expect(p.locator("#nick-2")).to_be_focused()
        await expect(p.locator("#nick-2")).to_have_value("")

    async def test_failed_duel_says_why_and_retries(self):
        p = self.page
        duel, cards = p.locator(".duel"), p.locator(".player-state")
        await p.goto(self.url + "?vs=North%20Knight,Offline#compare")
        await expect(duel).to_contain_text("Nie udało się wczytać: Offline.")
        await expect(cards.nth(1)).to_contain_text("Nie udało się połączyć z serwerem.")
        await duel.get_by_role("button", name="Zmień nick").click()
        await expect(p.locator("#nick-2")).to_be_focused()
        await p.goto(self.url + "?vs=North%20Knight,Late%20Player#compare")
        await expect(duel).to_contain_text("Nie udało się wczytać: Late Player.")
        await expect(cards.nth(1).get_by_role("button")).to_have_count(0)
        # Chwilowa awaria: ponowienie wczytuje tylko brakującego gracza.
        self.statuses["Second Miner"] = 502
        await p.goto(self.url + "?vs=North%20Knight,Second%20Miner#compare")
        await cards.nth(1).get_by_role("button", name="Spróbuj ponownie").wait_for()
        del self.statuses["Second Miner"]
        calls = self.calls.count(NAMES[0])
        await cards.nth(1).get_by_role("button", name="Spróbuj ponownie").click()
        await expect(p.locator(".duel-score")).to_be_visible()
        await expect(cards.get_by_role("button")).to_have_count(0)
        self.assertEqual(self.calls.count(NAMES[0]), calls)

    async def test_broken_duel_links_open_form_with_reason(self):
        p = self.page
        status = p.locator("#compare-status")
        for query, message, value in [
            ("Vicky_y,Vicky-y", "Podaj różne nicki graczy.", "Vicky-y"),
            ("Vicky_y,a*b", "Gracz 2: Nick może mieć tylko litery bez polskich znaków", "a*b"),
            ("Vicky_y,abcdefghijklmn", "Nick ma najwyżej 12 znaków, a ten ma 14.", "abcdefghijklmn"),
            ("Vicky_y", "", ""),
        ]:
            await p.goto("about:blank")
            await p.goto(self.url + "?vs=" + query)
            await expect(p.locator("#compare-form")).to_be_visible()
            await expect(status).to_contain_text(message)
            await expect(p.locator("#nick-1")).to_have_value("Vicky_y")
            await expect(p.locator("#nick-2")).to_have_value(value)
            await expect(p.locator("#nick-2")).to_be_focused()

    async def test_search_errors_and_archived_reading(self):
        p = self.page
        status, help_box = p.locator("#search-status"), p.locator("#search-help")
        async def lookup(name):
            await p.locator("#player-name").fill(name)
            await p.locator("#lookup-submit").click()
        # Za długi nick nie jest po cichu ucinany do 12 znaków.
        await lookup("North Knight Two")
        await expect(status).to_have_text("Nick ma najwyżej 12 znaków, a ten ma 16.")
        self.assertEqual(self.calls, [])
        await lookup("Private")
        await expect(status).to_have_text("Profil postaci Private jest prywatny.")
        await expect(help_box.get_by_role("link")).to_have_attribute("href", "https://rs.runescape.com/hiscores/player/Private")
        self.statuses["Busy"] = 429
        await lookup("Busy")
        await expect(status).to_have_text("Za dużo zapytań w krótkim czasie.")
        await p.context.set_offline(True)
        await p.evaluate("Object.defineProperty(navigator, 'onLine', { get: () => false })")
        await lookup("Offline")
        await expect(status).to_have_text("Nie masz połączenia z internetem.")
        await p.context.set_offline(False)
        # Gdy serwer nie działa, zapisany odczyt mówi wprost, że nie jest świeży.
        self.statuses["vicky-y"] = 502
        await lookup("vicky-y")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p.locator("#load-error")).to_contain_text("pokazuję zapisany odczyt")

    async def test_shared_three_way_duel_starts_with_shown_pair(self):
        p = self.page
        await p.goto(self.url + "?vs=" + ",".join(n.replace(" ", "%20") for n in NAMES) + "#compare")
        await expect(p.locator("#player-states .skeleton:visible")).to_have_count(0)
        await self.pair("1-2")
        await p.locator(".duel-share").click()
        await expect(p.locator("#share-dialog input")).to_have_value(
            re.compile(r"\?vs=Second%20Miner,Third%20Knight,North%20Knight#compare$"))

    async def test_back_closes_share_and_leaves_pending_search(self):
        p = self.page
        async def lookup(name):
            await p.locator("#change-player").click()
            await p.locator("#player-name").fill(name)
            await p.locator("#lookup-submit").click()
        await p.goto(self.url + "?nick=North%20Knight")
        await expect(p.locator("#player")).to_have_text(NAMES[0])
        await lookup(NAMES[1])
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        # „Wstecz” zdejmuje okno udostępniania, a gracz pod spodem zostaje ten sam.
        await p.locator("#profile-share").click()
        await expect(p.locator("#share-dialog img")).to_have_attribute("src", re.compile("^blob:"))
        await p.go_back()
        await expect(p.locator("#share-dialog")).to_be_hidden()
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        # „Wstecz” w trakcie pobierania wraca do gracza, od którego się wyszło.
        self.delays[NAMES[2]] = asyncio.Event()
        await lookup(NAMES[2])
        await expect(p.locator("#search-status")).to_contain_text("Pobieram profil")
        await p.go_back()
        await expect(p.locator("#profile")).to_be_visible()
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        await expect(p).to_have_url(re.compile("nick=Second"))
        # Profil, który doszedł już po przejściu do porównania, nie zmienia jego tytułu.
        await lookup(NAMES[2])
        await p.locator(".compare-link").click()
        await self.compare(NAMES[:2])
        self.delays[NAMES[2]].set()
        await expect(p.locator("#player")).to_have_text(NAMES[2])
        await expect(p).to_have_title(f"{NAMES[0]} vs {NAMES[1]} · RS Helper")

    async def test_longest_nicks_fit_narrow_duel(self):
        p = self.page
        wide = ["WWWWWWWWWWWW", "MMMMMMMMMMMM"]
        for name, source in zip(wide, NAMES):
            self.snapshots[name] = copy.deepcopy(self.snapshots[source])
            self.snapshots[name]["playerData"]["name"] = name
        await p.set_viewport_size({"width": 320, "height": 640})
        await p.goto(self.url + "?vs=" + ",".join(wide) + "#compare")
        await expect(p.locator(".duel-score")).to_be_visible()
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        tallest = await p.locator(".verdict-facts dd").evaluate_all("d => Math.max(...d.map(e => e.offsetHeight))")
        self.assertLess(tallest, 70)

    async def test_touch_tip_quest_jump_and_pagination(self):
        context = await self.browser.new_context(viewport={"width": 393, "height": 760}, has_touch=True, is_mobile=True,
                                                 reduced_motion="reduce")
        p = await context.new_page()
        p.on("pageerror", lambda error: self.errors.append(str(error)))
        await p.goto(self.url)
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        # Dotknięcie kafelka otwiera kartę umiejętności, a „Wstecz” telefonu ją zamyka i zostaje na profilu.
        tiles = p.locator("#skill-list .skill-open")
        sheet = p.locator("#skill-sheet")
        await tiles.nth(1).tap()
        await expect(sheet).to_contain_text("Constitution")
        await expect(p.locator(".touch-tip")).to_be_hidden()
        await p.go_back()
        await expect(sheet).to_be_hidden()
        await expect(p.locator("#player")).to_be_visible()
        await tiles.nth(2).tap()
        await expect(sheet).to_contain_text("Mining")
        await sheet.locator(".sheet-close").tap()
        await expect(sheet).to_be_hidden()
        # Quest z podpowiedzi otwiera kartę w miejscu, bez przewijania listy i zmiany filtrów.
        await expect(p.locator("#quest-cape")).to_contain_text("odblokowuje")
        await p.locator("#quest-cape button").tap()
        card = p.locator("#quest-sheet")
        await expect(card.locator(".quest-chips")).to_contain_text("odblokowuje")
        await p.go_back()
        await expect(card).to_be_hidden()
        await expect(p.locator("#quest-search")).to_have_value("")
        await p.locator("#next").tap()
        await expect(p.locator("#previous")).to_be_enabled()
        self.assertLess(await p.locator("#quest-list > li").first.evaluate("e => e.getBoundingClientRect().top"), 200)
        await context.close()

    async def test_expedition_patron_backpack_and_memory(self):
        p = self.page
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        panel = p.locator("#expedition")
        await panel.locator(".expedition-more summary").click()
        prif = panel.locator(".expedition-choice").filter(has_text="Prifddinas")
        if not await prif.count():
            self.skipTest("Vicky_y ma już Prifddinas")
        await prif.click()
        # Postać zleca wyprawę tylko wtedy, gdy gracz ukończył jej questa.
        quests = {q["title"]: q["status"] for q in SAMPLE["playerData"]["quests"].values()}
        self.assertEqual(quests["Mourning's End Part I"], "COMPLETED")
        await expect(panel.locator(".patron")).to_contain_text("Arianwyn")
        step = await panel.locator(".expedition-now strong").text_content()
        # Wybór przetrwa przeładowanie; inny krok też.
        await panel.get_by_role("button", name="Wszystkie kroki").click()
        steps = panel.locator(".expedition-steps button")
        labels = await steps.all_text_contents()
        other = next((label for label in labels if label != step), step)
        await steps.get_by_text(other, exact=True).click()
        await expect(panel.locator(".expedition-now strong")).to_have_text(other)
        await p.reload()
        await expect(panel.locator("h2")).to_contain_text("Prifddinas")
        await expect(panel.locator(".expedition-now strong")).to_have_text(other)
        # Plecak: odhaczone przedmioty zostają po zamknięciu i odświeżeniu.
        await p.evaluate("openQuestCard([...profilePlayer.quests.entries()].find(([, q]) => q.title === 'Catapult Construction')[0])")
        pack = p.locator("#quest-sheet")
        await expect(pack.locator(".pack-list li")).to_have_count(2)
        # Ikona z gry stoi w polu do odhaczania i nie przeszkadza w dotknięciu.
        await expect(pack.locator(".pack-slot img").first).to_have_js_property("complete", True)
        await pack.locator(".pack-slot").first.click()
        await expect(pack).to_contain_text("Spakowane: 1 z 2")
        await expect(pack.get_by_role("link", name="Otwórz poradnik na Wiki")).to_have_attribute(
            "href", re.compile(r"^https://runescape\.wiki/"))
        await p.go_back()
        await expect(pack).to_be_hidden()
        await p.reload()
        await expect(panel.locator("h2")).to_contain_text("Prifddinas")
        await p.evaluate("openQuestCard([...profilePlayer.quests.entries()].find(([, q]) => q.title === 'Catapult Construction')[0])")
        await expect(pack).to_contain_text("Spakowane: 1 z 2")
        await pack.locator(".pack-list label").nth(1).click()
        await expect(pack).to_contain_text("Plecak gotowy")
        await pack.locator(".sheet-close").click()
        await panel.get_by_role("button", name="Porzuć wyprawę").click()
        await expect(panel.locator("h2")).to_have_text("Dokąd teraz?")

    async def test_pack_works_without_item_icons(self):
        p = self.page
        await p.route("**/data/quest-item-icons.json", lambda route: route.abort())
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator(".skill-open")).to_have_count(29)
        await p.evaluate("""() => {
          const [id, quest] = [...profilePlayer.quests].find(([, q]) => q.title === 'Family Crest');
          quest.status = 'NOT_STARTED';
          openQuestCard(id);
        }""")
        pack = p.locator("#quest-sheet")
        await expect(pack.locator(".pack-slot[data-icons='0']").first).to_be_visible()
        await pack.locator(".pack-list label").first.click()
        await expect(pack).to_contain_text("Spakowane: 1 z")

    async def test_dialogs_keep_page_place_and_focus(self):
        p = self.page
        await p.set_viewport_size({"width": 1100, "height": 700})
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator(".skill-open")).to_have_count(29)
        # Panel skilli wyższy niż okno pokazuje swój dół w trakcie czytania.
        await p.evaluate("scrollTo(0, 1500)")
        await expect(p.locator(".skill-open").last).to_be_in_viewport(ratio=1)
        # Okno wyboru skilla otwiera się tam, gdzie czytasz, a nie na początku strony.
        pick = p.locator("#history-pick")
        # Na środek okna: schowany pod przyklejonym paskiem przycisk Playwright sam by przewinął przy kliknięciu.
        await pick.evaluate("button => button.scrollIntoView({ block: 'center' })")
        before = await p.evaluate("scrollY")
        self.assertGreater(before, 100)
        await pick.click()
        self.assertEqual(await p.evaluate("scrollY"), before)
        await expect(p.locator("#history-skills")).to_be_in_viewport()
        await p.mouse.click(5, 5)
        await expect(p.locator("#history-skills")).to_be_hidden()
        # Po zamknięciu karty klawiaturą fokus wraca na kafelek, który ją otworzył.
        tile = p.locator(".skill-open").nth(4)
        await tile.focus()
        await p.keyboard.press("Enter")
        await expect(p.locator("#skill-sheet")).to_be_visible()
        await p.keyboard.press("Escape")
        await expect(p.locator("#skill-sheet")).to_be_hidden()
        await expect(tile).to_be_focused()

    async def test_skill_card_sets_expedition(self):
        p = self.page
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#player")).to_have_text("North Knight")
        await p.locator('.skill-open[data-tip^="Mining"]').click()
        sheet = p.locator("#skill-sheet")
        await expect(sheet.locator("h2")).to_contain_text("Mining80")
        await expect(sheet.locator(".road-mark b")).to_have_text(["99", "110"])
        await sheet.locator(".skill-step").filter(has_text="110").click()
        await expect(sheet.locator(".skill-outcome")).to_contain_text("Mining 110")
        await sheet.get_by_role("button", name="Poziom niżej").click()
        await expect(sheet.locator(".skill-step[aria-pressed=true]")).to_contain_text("109")
        await sheet.get_by_role("button", name="Ustaw 109 jako wyprawę").click()
        await expect(sheet).to_be_hidden()
        await expect(p.locator("#expedition h2")).to_contain_text("Mining 109")
        # Zapamiętany dawny cel gracza zamienia się w wyprawę.
        await p.evaluate("localStorage.clear(); localStorage.setItem('rs-helper:goal:north knight', JSON.stringify({skill: 'Mining', level: 99}))")
        await p.reload()
        await expect(p.locator("#expedition h2")).to_contain_text("Mining 99")

    async def test_visit_summary_metal_and_ghost(self):
        p = self.page
        await p.goto(self.url + "?nick=North Knight")
        await expect(p.locator("#player")).to_have_text("North Knight")
        await expect(p.locator("#away")).to_be_hidden()
        # Po powrocie: trzy dni przerwy i awans w Mining.
        await p.evaluate("""() => {
            const key = 'rs-helper:visit:north knight', row = JSON.parse(localStorage.getItem(key));
            row.seen -= 3 * 864e5; row.last.at = new Date(Date.parse(row.last.at) - 3 * 864e5).toISOString();
            row.last.skills.Mining -= 500000; row.last.levels.Mining = 77;
            localStorage.setItem(key, JSON.stringify(row));
        }""")
        await p.reload()
        away = p.locator("#away")
        await expect(away).to_contain_text("+500,0k XP")
        await expect(away).to_contain_text("77 → 80")
        # Odświeżenie nie kasuje podsumowania, zamknięcie tak.
        await p.reload()
        await expect(away).to_contain_text("77 → 80")
        await away.get_by_role("button", name="Schowaj podsumowanie").click()
        await p.reload()
        await expect(p.locator("#player")).to_have_text("North Knight")
        await expect(away).to_be_hidden()
        # Rama z metalu ma wyłącznik, który przetrwa przeładowanie.
        card = p.locator("#player-card")
        await expect(card).to_have_attribute("data-metal", re.compile("."))
        await p.locator("#metal-info").click()
        look = p.locator("#look-sheet")
        await expect(look).to_contain_text("średniego poziomu skilli")
        await look.get_by_role("button", name="Wyłącz ramę").click()
        await expect(look.get_by_role("button", name="Włącz ramę")).to_be_focused()
        self.assertIsNone(await card.get_attribute("data-metal"))
        await p.reload()
        await expect(p.locator("#player")).to_have_text("North Knight")
        await expect(p.locator("#metal-info")).to_be_hidden()
        self.assertIsNone(await card.get_attribute("data-metal"))
        # Ty kontra Ty: ostatnie 7 dni kontra poprzednie 7 dni tego samego gracza.
        snap = self.snapshots[NAMES[0]]
        xp = {k.title(): v["fine_xp"] / 10 for k, v in snap["playerData"]["skills"].items()}
        snap["history"] = []
        for days in range(15, 0, -1):
            skills = {**xp, "Mining": xp["Mining"] - (days * 1000 if days <= 7 else 7000 + (days - 7) * 3000)}
            snap["history"].append({"at": (END - timedelta(days=days)).isoformat(), "skills": skills, "total": sum(skills.values())})
        await p.reload()
        await p.locator("#history-ghost").click()
        ghost = p.locator("#ghost")
        await expect(ghost).to_contain_text("Teraz 7,0k XP")
        await expect(ghost).to_contain_text("Wcześniej 21,0k XP")
        await expect(p.locator("#history-plot")).to_be_hidden()
        await p.locator("#history-total").click()
        await expect(ghost).to_be_hidden()
        await expect(p.locator("#history-plot")).to_be_visible()

    async def test_menu_order_look_and_way_back_from_duel(self):
        p = self.page
        await p.set_viewport_size({"width": 390, "height": 844})
        await p.goto(self.url + "?nick=North%20Knight")
        await expect(p.locator("#player")).to_have_text("North Knight")
        # Zakładki idą w tej samej kolejności co sekcje na stronie.
        order = await p.evaluate("""() => navLinks.filter(link => !link.hidden && link.hash !== '#profile')
            .map(link => navTarget(link).getBoundingClientRect().top)""")
        self.assertEqual(order, sorted(order))
        self.assertEqual([name.strip() for name in await p.locator("#profile-nav a").all_text_contents()][:4], ["Profil", "Wyprawa", "Questy", "Skille"])
        # Strzałka odsłania dalsze zakładki i znika na końcu paska.
        more = p.locator("#nav-more")
        await expect(more).to_be_visible()
        for _ in range(3):
            if await more.is_visible():
                await more.click()
                await p.wait_for_timeout(700)
        await expect(more).to_be_hidden()
        await expect(p.locator('#profile-nav a[href="#activity"]')).to_be_in_viewport(ratio=1)
        # „Wygląd” zbiera motywy; wybór przetrwa przeładowanie.
        await p.locator("#look-open").click()
        await p.locator("#look-sheet").get_by_role("button", name="Astral").click()
        await p.wait_for_function("document.documentElement.dataset.theme === 'astral'")
        await p.reload()
        await expect(p.locator("#player")).to_have_text("North Knight")
        self.assertEqual(await p.evaluate("document.documentElement.dataset.theme"), "astral")
        # „Porównaj” w nagłówku wpisuje oglądaną postać, a link prowadzi z powrotem do niej.
        await p.locator(".compare-link").click()
        await expect(p.locator("#nick-1")).to_have_value("North Knight")
        await expect(p.locator("#nick-2")).to_be_focused()
        await p.locator("#nick-2").fill("Second Miner")
        await p.locator('#compare-form button[type="submit"]').click()
        await expect(p.locator(".duel-score")).to_be_visible()
        await p.get_by_role("link", name="← Profil North Knight").click()
        await expect(p.locator("#player-card")).to_be_in_viewport()
        await expect(p).to_have_url(re.compile(r"\?nick=North[+ %20]*Knight#profile$"))
        # Peleryna z Gabloty staje się wyprawą.
        await p.locator("#cape-all").click()
        goal = p.locator("#cape-sheet .cape-goal").first
        name = (await goal.get_attribute("aria-label")).split(": ", 1)[1]
        await goal.click()
        await expect(p.locator("#expedition-title")).to_be_in_viewport()
        await expect(p.locator("#expedition")).to_have_attribute("data-state", "active")
        await expect(p.locator("#expedition-title")).to_contain_text(name.split(":")[0])
        await p.wait_for_function("!history.state?.sheet")
        await p.locator("#cape-all").click()
        await expect(p.locator("#cape-sheet .cape-current")).to_have_count(1)

    async def test_new_views_fit_phone(self):
        p = self.page
        await p.set_viewport_size({"width": 320, "height": 700})
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await p.locator(".expedition-choice, .expedition-leave").first.click()
        await p.locator("#chat-log > summary").click()
        self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        for opener in ["#look-open", "#cape-all", "#skill-list li:nth-child(8) .skill-open", "#skill-list li:nth-child(16) .skill-open", "#quest-list > li:nth-child(5) .quest-open"]:
            await p.locator(opener).click()
            sheet = p.locator("dialog[open]")
            self.assertTrue(await sheet.locator(".sheet-body").evaluate("e => e.scrollWidth <= e.clientWidth"), opener)
            await sheet.locator(".sheet-close").click()
            await expect(sheet).to_have_count(0)

    async def test_motion_ends_with_real_values_and_respects_reduced_motion(self):
        leftovers = ".chart-spark"
        for reduced in ["no-preference", "reduce"]:
            context = await self.browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion=reduced)
            p = await context.new_page()
            await p.add_init_script("""window.moved = 0;
              const animate = Element.prototype.animate;
              Element.prototype.animate = function (...rest) { window.moved++; return animate.apply(this, rest); };""")
            await p.goto(self.url + "?demo=1")
            await expect(p.locator("#player")).to_have_text("Vicky_y")
            # Liczniki kończą się dokładną wartością.
            await p.wait_for_function("get('total-xp').textContent === formatXP(profilePlayer.current.total)")
            values = await p.evaluate("""() => [get('total-xp').textContent, formatXP(profilePlayer.current.total),
              get('completed').textContent, get('total-level').textContent]""")
            self.assertEqual(values[0], values[1])
            self.assertGreater(int(values[2]), 0)
            self.assertGreater(int(values[3]), 0)
            await p.locator("#history").scroll_into_view_if_needed()
            await expect(p.locator(leftovers)).to_have_count(0)
            await p.wait_for_function("document.getElementById('history-chart').style.clipPath === ''")
            # Karta skilla otwiera się i zamyka tak samo z ruchem i bez niego.
            await p.locator(".skill-open").first.click()
            await expect(p.locator("#skill-sheet")).to_be_visible()
            await p.locator("#skill-sheet .sheet-close").click()
            await expect(p.locator("#skill-sheet")).to_be_hidden()
            self.assertEqual(await p.evaluate("window.moved > 0"), reduced == "no-preference")
            await context.close()

    async def test_chart_dot_stays_on_chart_and_side_panel_redraws_it(self):
        p = self.page
        await p.goto(self.url + "?demo=1")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        # Kropka gaśnie na końcu linii: nie wychodzi poza wykres i nie poszerza strony.
        past, wider, frames = await p.evaluate("""async () => {
          document.getElementById('history').scrollIntoView({ behavior: 'instant' });
          const chart = document.getElementById('history-chart');
          let [past, wider, frames, fading] = [-Infinity, 0, 0, false];
          const end = performance.now() + 8000;
          while (performance.now() < end) {
            await new Promise(requestAnimationFrame);
            const dot = document.querySelector('.chart-spark');
            if (!dot && fading) break;
            if (!dot) continue;
            frames++;
            fading ||= dot.getAnimations().length > 0;
            const box = dot.getBoundingClientRect();
            past = Math.max(past, box.left + box.width / 2 - chart.getBoundingClientRect().right);
            wider = Math.max(wider, document.documentElement.scrollWidth - innerWidth);
          }
          return [past, wider, fading ? frames : 0];
        }""")
        self.assertGreater(frames, 1)
        self.assertLessEqual(past, 0)
        self.assertLessEqual(wider, 0)
        # Po schowaniu panelu skilli wykres ma nową szerokość i jest narysowany w niej od nowa.
        size = "(() => { const c = document.getElementById('history-chart'); return [c.clientWidth, c.width / devicePixelRatio]; })()"
        before = await p.evaluate(size)
        await p.evaluate("document.querySelector('#profile-nav a[href=\"#skills\"]').click()")
        after = await p.evaluate(size)
        self.assertGreater(after[0], before[0])
        self.assertEqual(after[0], after[1])

    async def test_quest_rows_fit_at_every_width(self):
        p = self.page
        spilled = """[...document.querySelectorAll('#quest-list .quest-open')]
            .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)"""
        await p.goto(self.url + "?demo=1#profile")
        await expect(p.locator("#player")).to_have_text("Vicky_y")
        await expect(p.locator("#quest-list .quest-unlocks").first).to_be_attached()
        for width in [320, 390, 700, 1000, 1280]:
            await p.set_viewport_size({"width": width, "height": 900})
            for status in ["TODO", "COMPLETED", "all"]:
                await p.locator(f"[name=quest-status][value={status}]").evaluate("e => e.click()")
                for sort in ["unlocks", "name"]:
                    await p.locator(f"[name=quest-sort][value={sort}]").evaluate("e => e.click()")
                    self.assertEqual(await p.evaluate(spilled), [], (width, status, sort))
            self.assertTrue(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"), width)

    async def test_account_type_and_free_quests(self):
        p = self.page
        name = NAMES[0]
        snap = self.snapshots[name]
        at = lambda days: (END - timedelta(days=days)).isoformat()
        event = lambda days, skill="Mining": {"date": at(days), "type": "rs_plog_xp_milestone", "text": f"2000000XP in {skill}", "details": ""}
        capped = {**dict.fromkeys(["agility", "herblore", "thieving", "slayer", "farming", "hunter", "summoning", "divination", "invention"], 5),
                  **dict.fromkeys(["construction", "archaeology", "necromancy"], 20)}
        titles = {"members": "Members Quest", "free": "Free Quest"}
        quest = lambda kind, status="NOT_STARTED": {"title": titles[kind], "status": status, "qp": 1, "eligible": True, "members": kind == "members"}
        account = p.locator("#quest-account")
        rows = p.locator("#quest-list .quest-words b")

        async def show(events, member_status="NOT_STARTED", trained=()):
            for skill, cap in capped.items():
                snap["playerData"]["skills"][skill] = {"level": 40 if skill in trained else cap, "fine_xp": 400_000 if skill in trained else 40_000}
            snap["playerEvents"] = {"name": name, "events": events}
            snap["history"] = []
            snap["playerData"]["quests"] = {"1": quest("members", member_status), "2": quest("free")}
            await p.goto(self.url)
            await p.evaluate("Object.keys(localStorage).filter(k => k.includes('observations')).forEach(k => localStorage.removeItem(k))")
            await p.goto(self.url + "?nick=North%20Knight")
            await expect(p.locator("#player")).to_have_text(name)

        # Okres próbny z grudnia 2026 przesuwamy daleko wstecz, żeby daty z testu go nie dotykały.
        await p.add_init_script("addEventListener('DOMContentLoaded', () => { freeTrial[0] = freeTrial[1] = 0; })")
        # Postęp ponad darmowy limit albo ukończony quest dla Members jest dowodem.
        await show([event(2, "Slayer")], trained=["slayer"])
        await expect(account).to_contain_text("Konto: Members.")
        await expect(p.locator("#hero-badges")).to_contain_text("KontoMembers")
        await expect(rows).to_have_count(2)
        await show([{"date": at(3), "type": "rs_plog_quest", "text": "Quest complete: Members Quest", "details": ""}], "COMPLETED")
        await expect(account).to_contain_text("Konto: Members.")
        # Skille dla Members i świeży wpis, ale nic tylko dla Members: domysł. Stary wpis nie mówi nic.
        await show([event(2)], trained=["slayer"])
        await expect(account).to_contain_text("raczej Members")
        await show([event(31, "Slayer")], trained=["slayer"])
        await expect(account).to_contain_text("nie wiadomo")
        await expect(rows).to_have_count(2)
        await show([], "COMPLETED")
        await expect(account).to_contain_text("nie wiadomo")
        # Darmowe konto też miewa świeże wpisy; poznajemy je po skillach w darmowym limicie.
        await show([event(2)], "STARTED")
        await expect(account).to_contain_text("raczej F2P")
        await expect(rows).to_have_text(["Free Quest"])
        await show([])
        await expect(account).to_contain_text("raczej F2P")
        await expect(p.locator("#quest-cape")).to_contain_text("Free Quest")
        # Szukany quest dla Members jest o jedno kliknięcie, a wybór gracza zostaje na następną wizytę.
        await p.locator("#quest-search").fill("members")
        await expect(p.locator("#quest-list")).to_contain_text("i „Tylko F2P”")
        await p.locator(".quest-elsewhere").click()
        await expect(rows).to_have_text(["Members Quest"])
        await p.locator("#quest-search").fill("")
        await p.get_by_text("Tylko F2P", exact=True).click()
        await expect(rows).to_have_text(["Free Quest"])
        await p.get_by_text("Members i F2P", exact=True).click()
        await expect(rows).to_have_count(2)
        await p.reload()
        await expect(account).to_contain_text("raczej F2P")
        await expect(rows).to_have_count(2)

    async def test_recent_players(self):
        p = self.page
        recent = p.locator("#recent-list a")
        await expect(p.locator("a[href*='demo=1']")).to_have_count(0)
        await expect(p.locator("#recent-players")).to_be_hidden()
        for name in [NAMES[0], "Nobody", NAMES[1]]:
            await p.goto(self.url)
            await p.locator("#player-name").fill(name)
            await p.locator("#lookup-submit").click()
            if name == "Nobody":
                await expect(p.locator("#search-status")).to_have_attribute("data-state", "error")
            else:
                await expect(p.locator("#player")).to_have_text(name)
        # Lista przeżywa nową wizytę, a nieznaleziony nick na nią nie trafia.
        await p.goto(self.url)
        await expect(recent).to_have_text([NAMES[1], NAMES[0]])
        await recent.nth(1).click()
        await expect(p.locator("#player")).to_have_text(NAMES[0])
        self.assertIn("nick=North+Knight", p.url)
        # Przełączanie między postaciami z tej samej wizyty nie pyta serwera drugi raz.
        await p.locator("#change-player").click()
        await recent.filter(has_text=NAMES[1]).click()
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        calls = len(self.calls)
        await p.locator("#change-player").click()
        await recent.filter(has_text=NAMES[0]).click()
        await expect(p.locator("#player")).to_have_text(NAMES[0])
        self.assertEqual(len(self.calls), calls)
        await p.go_back()
        await expect(p.locator("#player")).to_have_text(NAMES[1])
        # W pojedynku postać z listy wypełnia pierwsze wolne pole, a drugi raz je zwalnia.
        await p.locator("#profile-compare").click()
        picks = p.locator("#duel-recent-list button")
        rival = picks.filter(has_text=NAMES[0])
        await expect(picks.filter(has_text=NAMES[1])).to_have_attribute("aria-pressed", "true")
        await rival.click()
        await expect(p.locator("#nick-2")).to_have_value(NAMES[0])
        await rival.click()
        await expect(p.locator("#nick-2")).to_have_value("")
        await rival.click()
        await p.locator("#compare-form button[type=submit]").click()
        await expect(p.locator("#player-states")).to_contain_text(f"Wczytano profil {NAMES[0]}")
        # Usuwanie po jednej i całej listy; uszkodzony zapis nie psuje strony.
        await p.goto(self.url)
        await p.get_by_role("button", name=f"Usuń z listy: {NAMES[0]}").click()
        await expect(recent).to_have_text([NAMES[1]])
        await p.locator("#recent-clear").click()
        await expect(p.locator("#recent-players")).to_be_hidden()
        for broken in ["{", "{}", '[1, "<b>", null]']:
            await p.evaluate("value => localStorage.setItem('rs-helper:recent', value)", broken)
            await p.goto(self.url)
            await expect(p.locator("#recent-players")).to_be_hidden()


if __name__ == "__main__":
    unittest.main(verbosity=2)

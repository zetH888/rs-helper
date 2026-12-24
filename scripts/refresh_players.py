"""Refresh the snapshots and history of the RuneScape players tracked in Git."""

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import quote
from urllib.request import Request, urlopen

API = "https://secure.runescape.com/m=adventurers-log/api/v1"
HISCORES = "https://secure.runescape.com/m=hiscore/index_lite.json?player="
SKILL_KEYS = {"hitpoints": "constitution", "runecraft": "runecrafting"}
# Jagex returns only the newest 20 log entries, so older ones are kept here, for these players only.
EVENT_ARCHIVE = {"vicky_y", "xdeadmou5"}
NICK = re.compile(r"[a-z0-9 _-]{1,12}", re.I | re.ASCII)


def player_key(name):
    if not NICK.fullmatch(name) or not re.search(r"[a-z0-9]", name, re.I):
        raise ValueError(f"Invalid RuneScape name: {name!r}")
    return re.sub(r"[ _-]+", "_", name.lower().strip(" _-"))


def fetch_json(url):
    request = Request(url, headers={"Accept": "application/json", "User-Agent": "RSHelper/1.0"})
    with urlopen(request, timeout=20) as response:
        return json.load(response)


def fetch_player(name):
    encoded = quote(player_key(name).replace("_", " "), safe="")
    data_url = f"{API}/playerData/{encoded}?includeSkills=true&includeQuests=true"
    events_url = f"{API}/playerEvents/{encoded}"
    player = fetch_json(data_url)
    events = fetch_json(events_url)
    if (player.get("error") or events.get("error")
        or player_key(player.get("name", "")) != player_key(name)
        or player_key(events.get("name", "")) != player_key(name)
        or not isinstance(player.get("skills"), dict) or not player["skills"]
        or not isinstance(player.get("quests"), (dict, list))
        or not isinstance(events.get("events"), list)):
        raise ValueError("Jagex returned an incomplete or mismatched profile")
    snapshot = {
        "updatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "source": {"playerData": data_url, "playerEvents": events_url},
        "playerData": player,
        "playerEvents": events,
    }
    try:
        add_hiscores(snapshot, fetch_json(HISCORES + encoded))
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
        # Ranks are extra: the profile is still worth archiving without them.
        print(f"No HiScores ranks for {name}: {error}", flush=True)
    return snapshot


def ranked(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


def add_hiscores(snapshot, data):
    """Copy skill ranks, the overall rank and minigame scores in the Worker's response format."""
    skills = snapshot["playerData"]["skills"]
    overall = None
    for entry in data.get("skills") or []:
        if entry.get("id") == 0:
            overall = {"rank": ranked(entry.get("rank")), "level": entry["level"], "xp": entry["xp"]}
            continue
        name = str(entry.get("name", "")).lower()
        canonical = SKILL_KEYS.get(name, name)
        # RuneMetrics names keys "hitpoints" and "runecraft"; the Worker uses the HiScores names.
        key = next((k for k in skills if SKILL_KEYS.get(k.lower(), k.lower()) == canonical), None)
        if key and ranked(entry.get("rank")):
            skills[key]["rank"] = entry["rank"]
    activities = [
        {"id": item["id"], "name": item["name"], "rank": ranked(item.get("rank")), "score": item["score"]}
        for item in data.get("activities") or []
        if isinstance(item.get("id"), int) and isinstance(item.get("name"), str)
        and isinstance(item.get("score"), int) and item["score"] >= 0
    ]
    snapshot["hiscores"] = {"overall": overall, "activities": activities}


def reading(snapshot):
    player = snapshot["playerData"]
    quests = player["quests"]
    if isinstance(quests, dict):
        quests = quests.values()
    return {
        "at": snapshot["updatedAtUtc"],
        "skills": {name: skill["fine_xp"] / 10 for name, skill in player["skills"].items()},
        "levels": {name: skill["level"] for name, skill in player["skills"].items()},
        "completed": sum(quest["status"] == "COMPLETED" for quest in quests),
    }


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def write_text(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            file.write(body)
            file.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def merge_events(*sources):
    """Union of adventurer's log entries, newest first; the log has no ids, so equal entries are one."""
    unique = {}
    for event in (event for source in sources for event in source):
        if not isinstance(event, dict) or not isinstance(event.get("date"), str):
            continue
        entry = {field: event.get(field) for field in ("date", "type", "text", "details")}
        unique.setdefault(tuple(entry.values()), entry)
    return sorted(unique.values(), key=lambda event: timestamp(event["date"]), reverse=True)


def save_events(root, key, events):
    path = root / "data/events" / f"{key}.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    merged = merge_events(old, events)
    if merged != old:
        body = ",\n".join(json.dumps(event, ensure_ascii=False, separators=(",", ":")) for event in merged)
        write_text(path, "[\n" + body + "\n]\n")


def save_player(root, key, snapshot):
    history_path = root / "data/history" / f"{key}.json"
    profile_path = root / "data/profiles" / f"{key}.json"
    if key == "vicky_y":
        profile_path = root / "vicky_y.json"
    old = json.loads(history_path.read_text(encoding="utf-8")) if history_path.exists() else []
    rows = {timestamp(row["at"]): row for row in old}
    row = reading(snapshot)
    rows.setdefault(timestamp(row["at"]), row)
    body = ",\n".join(json.dumps(rows[at], separators=(",", ":"), allow_nan=False)
                      for at in sorted(rows))
    profile = json.dumps(snapshot, ensure_ascii=False, indent=2, allow_nan=False)
    write_text(history_path, "[\n" + body + "\n]\n")
    write_text(profile_path, profile + "\n")
    if key in EVENT_ARCHIVE:
        save_events(root, key, snapshot["playerEvents"]["events"])


def register(root, name):
    key = player_key(name)
    manifest = root / "data/tracked-players.json"
    names = json.loads(manifest.read_text(encoding="utf-8"))
    if any(player_key(existing) == key for existing in names):
        print(f"Already tracking {name}", flush=True)
        return
    snapshot = fetch_player(name)
    save_player(root, key, snapshot)
    names.append(snapshot["playerData"]["name"])
    write_text(manifest, json.dumps(names, ensure_ascii=False, indent=2) + "\n")


def refresh(root):
    names = json.loads((root / "data/tracked-players.json").read_text(encoding="utf-8"))
    if not isinstance(names, list) or not names:
        raise ValueError("Expected a non-empty list of tracked players")
    players = {player_key(name): name for name in names}
    successful = 0
    for key, name in players.items():
        try:
            snapshot = fetch_player(name)
            save_player(root, key, snapshot)
        except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
            print(f"Skipped {name}: {error}", flush=True)
            continue
        successful += 1
        print(f"Archived {name} at {snapshot['updatedAtUtc']}", flush=True)
    return successful


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--register", help="Validate and add one public profile")
    args = parser.parse_args()
    if args.register:
        register(args.root, args.register)
    elif not refresh(args.root):
        raise SystemExit("No successful player readings")

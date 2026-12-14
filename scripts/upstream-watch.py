#!/usr/bin/env python3
"""Stop a firmware build when upstream moved past what this tree has accepted.

Feed packages (AdGuard Home, usteer, mesh11sd) are compiled from the OpenWrt
packages feed. Recording a new version here is how that version is taken, and
it has to land in a commit whose Check MilkFlint run passed. mt76, hostapd,
ubus, uci, and netifd are not rewritten by this script.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WATCH = ROOT / "milkflint" / "upstream-watch.txt"
ACCEPTED = ROOT / "milkflint" / "upstream-accepted.txt"


def fail(message: str) -> None:
    print(f"upstream-watch: {message}", file=sys.stderr)


def load_watch() -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for lineno, raw in enumerate(WATCH.read_text().splitlines(), 1):
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        parts = line.split()
        if parts[0] == "security":
            if len(parts) != 3:
                raise SystemExit(f"{WATCH.name}:{lineno}: expected `security name repo`")
            rows.append({"policy": "security", "name": parts[1], "repo": parts[2]})
            continue
        if len(parts) != 6 or parts[0] not in {"hold", "take"}:
            raise SystemExit(
                f"{WATCH.name}:{lineno}: expected `hold|take name repo ref path KEY`"
            )
        rows.append(
            {
                "policy": parts[0],
                "name": parts[1],
                "repo": parts[2],
                "ref": parts[3],
                "path": parts[4],
                "key": parts[5],
            }
        )
    return rows


def load_accepted() -> dict[str, tuple[str, str]]:
    found: dict[str, tuple[str, str]] = {}
    for lineno, raw in enumerate(ACCEPTED.read_text().splitlines(), 1):
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) != 3 or parts[2] not in {"taken", "hold", "take", "seen"}:
            raise SystemExit(
                f"{ACCEPTED.name}:{lineno}: expected `name id taken|hold|take|seen`"
            )
        found[parts[0]] = (parts[1], parts[2])
    return found


def ids(text: str) -> set[str]:
    if text.strip() in {"", "-"}:
        return set()
    return {part for part in text.split(",") if part and part != "-"}


def judge(
    policy: str,
    live: str,
    recorded: str | None,
    decision: str | None,
    tree: str | None,
) -> str | None:
    """Return a problem, or None when this row may be built."""
    if recorded is None or decision is None:
        return "no decision in milkflint/upstream-accepted.txt"
    if policy == "security":
        extra = sorted(ids(live) - ids(recorded))
        if extra:
            return "new advisory " + ",".join(extra)
        if decision != "seen":
            return "security decision must be seen"
        return None
    if live != recorded:
        return f"upstream {live} is not the recorded {recorded}"
    if policy == "hold":
        if decision not in {"taken", "hold"}:
            return "decision must be taken or hold"
        if decision == "taken" and tree != live:
            return f"marked taken but this tree has {tree or 'nothing'}"
        return None
    if policy == "take":
        if decision != "take":
            return "decision must be take"
        return None
    return f"unknown policy {policy}"


def api(url: str, token: str) -> tuple[int, object]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "milkflint-upstream-watch",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode()
            return response.status, json.loads(raw) if raw else []
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode(errors="replace")
        try:
            body: object = json.loads(raw)
        except json.JSONDecodeError:
            body = raw[:300]
        return exc.code, body


def field(text: str, key: str, label: str) -> str:
    match = re.search(rf"^{re.escape(key)}:=(\S+)", text, re.M)
    if match is None:
        raise RuntimeError(f"{label} has no {key}")
    return match.group(1)


def fetch_text(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "milkflint-upstream-watch"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read().decode()


def live_version(row: dict[str, str]) -> str:
    url = f"https://raw.githubusercontent.com/{row['repo']}/{row['ref']}/{row['path']}"
    return field(fetch_text(url), row["key"], url)


def live_advisories(repo: str, token: str) -> str:
    status, body = api(
        f"https://api.github.com/repos/{repo}/security-advisories?state=published&per_page=100",
        token,
    )
    if status != 200 or not isinstance(body, list):
        message = body.get("message") if isinstance(body, dict) else body
        raise RuntimeError(f"{repo} advisories returned HTTP {status}: {message}")
    found = sorted(str(item.get("ghsa_id")) for item in body if isinstance(item, dict) and item.get("ghsa_id"))
    if len(body) >= 100:
        raise RuntimeError(f"{repo} has at least 100 advisories; the check would miss the rest")
    return ",".join(found) if found else "-"


def tree_version(row: dict[str, str]) -> str | None:
    if row["policy"] != "hold":
        return None
    path = ROOT / row["path"]
    if not path.is_file():
        return None
    return field(path.read_text(errors="replace"), row["key"], str(path.relative_to(ROOT)))


def report(rows: list[dict[str, str]], accepted: dict[str, tuple[str, str]], token: str) -> list[str]:
    problems: list[str] = []
    for row in rows:
        name = row["name"]
        try:
            live = live_advisories(row["repo"], token) if row["policy"] == "security" else live_version(row)
            tree = tree_version(row)
        except (urllib.error.URLError, RuntimeError, TimeoutError, OSError) as exc:
            problems.append(f"{name}: {exc}")
            print(f"{name} lookup-failed")
            continue
        recorded, decision = accepted.get(name, (None, None))
        problem = judge(row["policy"], live, recorded, decision, tree)
        tree_note = f" tree={tree}" if tree else ""
        print(f"{name} upstream={live}{tree_note} recorded={recorded or '-'} {decision or '-'}")
        if problem:
            problems.append(f"{name}: {problem}")
            print(f"  write `{name} {live} {suggest(row['policy'], tree, live)}` in milkflint/upstream-accepted.txt")
    return problems


def suggest(policy: str, tree: str | None, live: str) -> str:
    if policy == "security":
        return "seen"
    if policy == "take":
        return "take"
    return "taken" if tree == live else "hold"


def self_test() -> int:
    cases = [
        ("take", "1.0.2", "1.0.2", "take", None, None),
        ("take", "1.0.3", "1.0.2", "take", None, "upstream"),
        ("hold", "abc", "abc", "taken", "abc", None),
        ("hold", "abc", "abc", "hold", "old", None),
        ("hold", "abc", "abc", "taken", "old", "marked taken"),
        ("hold", "new", "abc", "hold", "old", "upstream"),
        ("security", "-", "-", "seen", None, None),
        ("security", "GHSA-1", "GHSA-1", "seen", None, None),
        ("security", "GHSA-1,GHSA-2", "GHSA-1", "seen", None, "new advisory"),
        ("hold", "abc", None, None, "abc", "no decision"),
    ]
    ok = True
    for policy, live, recorded, decision, tree, needle in cases:
        problem = judge(policy, live, recorded, decision, tree)
        if needle is None and problem is not None:
            ok = False
            print("self-test unexpected", policy, problem)
        if needle is not None and (problem is None or needle not in problem):
            ok = False
            print("self-test missed", policy, problem)
    if not ok:
        print("upstream-watch: self-test failed")
        return 1
    print("upstream-watch: self-test ok")
    return 0


def main() -> int:
    if len(sys.argv) > 1 and sys.argv[1] == "--self-test":
        return self_test()
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
    problems = report(load_watch(), load_accepted(), token)
    if problems:
        print(f"upstream-watch: {len(problems)} problem(s)")
        for message in problems:
            print(message)
        print(
            "A feed package recorded as take is what the next image compiles. "
            "A hold line leaves this tree's driver or core package as it is. "
            "Push the updated milkflint/upstream-accepted.txt and let Check MilkFlint pass before starting a firmware build."
        )
        return 1
    print("upstream-watch: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())

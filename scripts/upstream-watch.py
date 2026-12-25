#!/usr/bin/env python3
"""Report what moved upstream, and stop a firmware build only for a real problem.

A newer upstream version is news, not a problem: this tree and the pinned feeds
still build what they built yesterday. It is printed as a notice and the build
goes on. Do not update a package because of a notice.

The build stops for a new security advisory or security fix nobody has read, for
a missing decision, and for a record that does not match what this tree builds.
"""

from __future__ import annotations

import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WATCH = ROOT / "milkflint" / "upstream-watch.txt"
ACCEPTED = ROOT / "milkflint" / "upstream-accepted.txt"


# Seconds between tries when an upstream server is busy.
RETRY_WAITS = (5, 15, 45)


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
        if parts[0] == "fixes":
            if len(parts) != 4:
                raise SystemExit(f"{WATCH.name}:{lineno}: expected `fixes name repo path`")
            rows.append({"policy": "fixes", "name": parts[1], "repo": parts[2], "path": parts[3]})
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
    """Return a problem that stops the build, or None. For news, see moved()."""
    if recorded is None or decision is None:
        return "no decision in milkflint/upstream-accepted.txt"
    if policy == "security":
        extra = sorted(ids(live) - ids(recorded))
        if extra:
            return "new advisory " + ",".join(extra)
        if decision != "seen":
            return "security decision must be seen"
        return None
    if policy == "fixes":
        if live != recorded:
            return f"security fix {live} is newer than {recorded}, the last one read"
        if decision != "seen":
            return "a security fix must be recorded as seen"
        return None
    if policy == "hold":
        if decision not in {"taken", "hold"}:
            return "decision must be taken or hold"
        if decision == "taken" and tree != recorded:
            return f"marked taken but this tree has {tree or 'nothing'}"
        return None
    if policy == "take":
        if decision != "take":
            return "decision must be take"
        return None
    return f"unknown policy {policy}"


def moved(policy: str, live: str, recorded: str | None) -> bool:
    """Upstream has another version than the one last looked at. Never a reason to stop."""
    return policy not in {"security", "fixes"} and recorded is not None and live != recorded


def read_url(request: urllib.request.Request, waits: tuple[int, ...] = RETRY_WAITS) -> tuple[int, str]:
    """Read a URL, and try again when the server is busy. Any other HTTP error is raised at once."""
    for wait in (*waits, None):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.status, response.read().decode()
        except urllib.error.HTTPError as exc:
            if wait is None or (exc.code != 429 and exc.code < 500):
                raise
            reason: object = f"HTTP {exc.code}"
        except OSError as exc:
            if wait is None:
                raise
            reason = exc
        print(f"{request.full_url}: {reason}, trying again in {wait} s", file=sys.stderr)
        time.sleep(wait)
    raise AssertionError("unreachable")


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
        status, raw = read_url(request)
        return status, json.loads(raw) if raw else []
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
    return read_url(request)[1]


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


SECURITY_FIX = re.compile(r"\bCVE-\d|\bCVEs?\b|\bvulns?\b|vulnerabilit", re.I)


def newest_fix(commits: list[dict]) -> str:
    """The newest commit, by its first 10 digits, whose message names a security fix."""
    for item in commits:
        if SECURITY_FIX.search(item["commit"]["message"]):
            return item["sha"][:10]
    return "-"


def live_fix(repo: str, path: str, token: str) -> str:
    """Many fixes never get an advisory: OpenWrt only names the CVE in the commit of the package."""
    status, body = api(f"https://api.github.com/repos/{repo}/commits?path={path}&per_page=100", token)
    if status != 200 or not isinstance(body, list) or not body:
        raise RuntimeError(f"{repo} {path}: no commit list (HTTP {status})")
    return newest_fix(body)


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
            if row["policy"] == "security":
                live = live_advisories(row["repo"], token)
            elif row["policy"] == "fixes":
                live = live_fix(row["repo"], row["path"], token)
            else:
                live = live_version(row)
            tree = tree_version(row)
        except (urllib.error.URLError, RuntimeError, TimeoutError, OSError) as exc:
            print(f"{name} lookup-failed")
            if row["policy"] in {"security", "fixes"}:
                problems.append(f"{name}: {exc}")
            else:
                notice(f"{name}: could not look up the upstream version ({exc})")
            continue
        recorded, decision = accepted.get(name, (None, None))
        problem = judge(row["policy"], live, recorded, decision, tree)
        tree_note = f" tree={tree}" if tree else ""
        print(f"{name} upstream={live}{tree_note} recorded={recorded or '-'} {decision or '-'}")
        if moved(row["policy"], live, recorded):
            notice(f"{name}: upstream has {live}. This build does not use it.")
        if problem:
            problems.append(f"{name}: {problem}")
            print(f"  write `{name} {live} {suggest(row['policy'], tree, live)}` in milkflint/upstream-accepted.txt")
    return problems


def notice(message: str) -> None:
    print(f"::notice title=Upstream moved::{message}" if os.environ.get("GITHUB_ACTIONS") else f"  notice: {message}")


def suggest(policy: str, tree: str | None, live: str) -> str:
    if policy in {"security", "fixes"}:
        return "seen"
    if policy == "take":
        return "take"
    return "taken" if tree == live else "hold"


def retry_self_test() -> bool:
    """A busy server is tried again, a missing page is not, and a server that stays busy fails."""
    real = urllib.request.urlopen
    request = urllib.request.Request("https://example.invalid/")
    try:
        for codes, want, want_calls in (([503, 200], 200, 2), ([404], 404, 1), ([503] * 3, 503, 3)):
            left = list(codes)

            def fake(_request: object, timeout: int = 0) -> object:
                code = left.pop(0)
                if code != 200:
                    raise urllib.error.HTTPError("https://example.invalid/", code, "", None, io.BytesIO(b""))
                reply = io.BytesIO(b"ok")
                reply.status = code
                return reply

            urllib.request.urlopen = fake
            try:
                got = read_url(request, (0, 0))[0]
            except urllib.error.HTTPError as exc:
                got = exc.code
            if got != want or len(codes) - len(left) != want_calls:
                print("self-test retry", codes, got)
                return False
    finally:
        urllib.request.urlopen = real
    return True


def self_test() -> int:
    cases = [
        ("take", "1.0.2", "1.0.2", "take", None, None),
        ("take", "1.0.3", "1.0.2", "take", None, None),
        ("hold", "abc", "abc", "taken", "abc", None),
        ("hold", "abc", "abc", "hold", "old", None),
        ("hold", "abc", "abc", "taken", "old", "marked taken"),
        ("hold", "new", "abc", "hold", "old", None),
        ("hold", "new", "abc", "taken", "abc", None),
        ("security", "-", "-", "seen", None, None),
        ("security", "GHSA-1", "GHSA-1", "seen", None, None),
        ("security", "GHSA-1,GHSA-2", "GHSA-1", "seen", None, "new advisory"),
        ("hold", "abc", None, None, "abc", "no decision"),
        ("fixes", "abc", "abc", "seen", None, None),
        ("fixes", "new", "abc", "seen", None, "security fix new"),
    ]
    ok = retry_self_test()
    log = [
        {"sha": "1" * 40, "commit": {"message": "dnsmasq: update the init script"}},
        {"sha": "2" * 40, "commit": {"message": "dnsmasq: cherrypick upstream to fix CVEs/vulns (3)"}},
    ]
    if newest_fix(log) != "2" * 10 or newest_fix(log[:1]) != "-":
        ok = False
        print("self-test newest_fix")
    if not moved("take", "2", "1") or moved("hold", "1", "1") or moved("security", "GHSA-2", "GHSA-1"):
        ok = False
        print("self-test moved")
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
            "Read each new advisory or fix first. If it does not affect this image, record it as seen in "
            "milkflint/upstream-accepted.txt. If it does, take that fix alone. "
            "Do not move mt76, hostapd, netifd, or a feed pin to get past this check: see AGENTS.md, Upgrading the core."
        )
        return 1
    print("upstream-watch: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())

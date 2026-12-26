#!/usr/bin/env python3
"""Refuse to publish a release unless Check MilkFlint succeeded on this commit.

A failed or cancelled run is rerun once. No run at all is a failure: deleting
the run is not a pass. The firmware build does not wait on this. The publish
step does.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request

FAILURES = {"failure", "cancelled", "timed_out", "startup_failure", "action_required", "stale"}
POLL_SECONDS = 30
POLL_LIMIT = 80


def latest(runs: list[dict[str, object]]) -> dict[str, object] | None:
    if not runs:
        return None
    # A push and its pull request can start a run in the same second. The id
    # settles it, so each look at the list finds the same run.
    return max(runs, key=lambda run: (str(run.get("created_at") or ""), int(str(run.get("id") or 0))))


def decide(runs: list[dict[str, object]], rerun_used: bool) -> tuple[str, str]:
    """Return (pass|wait|rerun|fail, detail) for the newest Check MilkFlint run."""
    run = latest(runs)
    if run is None:
        return "fail", "No Check MilkFlint run for this commit. Deleting the run is not a pass."
    status = str(run.get("status") or "")
    conclusion = str(run.get("conclusion") or "")
    url = str(run.get("html_url") or run.get("id") or "")
    if status != "completed":
        return "wait", f"Check MilkFlint is {status or 'pending'} {url}"
    if conclusion == "success":
        return "pass", url
    if conclusion in FAILURES and not rerun_used:
        return "rerun", url
    return "fail", f"Check MilkFlint {conclusion or status} {url}"


def api(method: str, url: str, token: str) -> tuple[int, dict[str, object]]:
    request = urllib.request.Request(
        url,
        data=b"{}" if method == "POST" else None,
        method=method,
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "User-Agent": "milkflint-release-gate",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode()
            body = json.loads(raw) if raw else {}
            return response.status, body if isinstance(body, dict) else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode(errors="replace")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = {"message": raw[:300]}
        if not isinstance(body, dict):
            body = {"message": raw[:300]}
        return exc.code, body


def runs_for(repo: str, sha: str, token: str) -> tuple[int, list[dict[str, object]], str]:
    status, body = api(
        "GET",
        f"https://api.github.com/repos/{repo}/actions/workflows/check.yml/runs?head_sha={sha}&per_page=20",
        token,
    )
    message = str(body.get("message") or "")
    listed = body.get("workflow_runs")
    runs = [item for item in listed if isinstance(item, dict)] if isinstance(listed, list) else []
    return status, runs, message


def rerun(repo: str, run_id: object, token: str) -> int:
    status, _body = api("POST", f"https://api.github.com/repos/{repo}/actions/runs/{run_id}/rerun", token)
    return status


def gate(repo: str, sha: str, token: str) -> int:
    rerun_used = False
    reran_attempt = 0
    for _ in range(POLL_LIMIT):
        status, runs, message = runs_for(repo, sha, token)
        if status == 404:
            print(
                "Check MilkFlint is not registered for this repository. "
                "check.yml is in the tree; deleting the workflow is not a pass. "
                f"{message}"
            )
            return 1
        if status != 200:
            print(f"Check MilkFlint lookup returned HTTP {status}. {message}")
            return 1
        run = latest(runs)
        # The rerun request returns before the attempt number moves. The old
        # failed conclusion has to be ignored until that happens.
        if rerun_used and run is not None:
            attempt = int(run.get("run_attempt") or 1)
            if attempt <= reran_attempt and str(run.get("status") or "") == "completed":
                print("wait", "Check MilkFlint rerun has not started yet")
                time.sleep(POLL_SECONDS)
                continue
        action, detail = decide(runs, rerun_used)
        print(action, detail)
        if action == "pass":
            return 0
        if action == "fail":
            return 1
        if action == "rerun":
            code = rerun(repo, (run or {}).get("id"), token)
            if code not in {201, 204}:
                print(f"Could not rerun Check MilkFlint (HTTP {code}). {detail}")
                return 1
            rerun_used = True
            reran_attempt = int((run or {}).get("run_attempt") or 1)
        time.sleep(POLL_SECONDS)
    print("Check MilkFlint did not finish before the release gate gave up.")
    return 1


def self_test() -> int:
    ok = decide([], False)[0] == "fail"
    ok = ok and decide([{"status": "completed", "conclusion": "success", "created_at": "a"}], False)[0] == "pass"
    ok = ok and decide([{"status": "in_progress", "conclusion": "", "created_at": "a"}], False)[0] == "wait"
    failed = {"status": "completed", "conclusion": "failure", "created_at": "b", "id": 1}
    ok = ok and decide([failed], False)[0] == "rerun"
    ok = ok and decide([failed], True)[0] == "fail"
    older = {"status": "completed", "conclusion": "failure", "created_at": "a"}
    newer = {"status": "completed", "conclusion": "success", "created_at": "c"}
    ok = ok and decide([older, newer], False)[0] == "pass"
    first = {"status": "completed", "conclusion": "cancelled", "created_at": "d", "id": 1}
    second = {"status": "completed", "conclusion": "success", "created_at": "d", "id": 2}
    ok = ok and decide([first, second], False)[0] == "pass"
    ok = ok and decide([second, first], False)[0] == "pass"
    if not ok:
        print("require-green-check: self-test failed")
        return 1
    print("require-green-check: self-test ok")
    return 0


def main() -> int:
    if len(sys.argv) > 1 and sys.argv[1] == "--self-test":
        return self_test()
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    sha = os.environ.get("GITHUB_SHA", "")
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
    if not repo or not sha or not token:
        print("require-green-check needs GITHUB_REPOSITORY, GITHUB_SHA, and GITHUB_TOKEN")
        return 1
    return gate(repo, sha, token)


if __name__ == "__main__":
    sys.exit(main())

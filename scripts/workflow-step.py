#!/usr/bin/env python3
"""Print the shell script of one step of a workflow.

    python3 scripts/workflow-step.py build-firmware.yml "Configure (GL-BE14000)"

build-openwrt.yml runs the feed, configure, build, and image check steps of
build-firmware.yml this way, so both workflows build and check the same image.
"""

import re
import sys
from pathlib import Path

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"


def step(text: str, name: str) -> str:
    lines = iter(text.splitlines())
    for line in lines:
        if line.strip() == f"- name: {name}":
            indent = len(line) - len(line.lstrip())
            break
    else:
        raise SystemExit(f"workflow-step: no step named {name!r}")
    script: list[str] | None = None
    for line in lines:
        depth = len(line) - len(line.lstrip())
        if line.strip() and depth <= (indent if script is None else indent + 2):
            break
        if script is not None:
            script.append(line[indent + 4 :])
        elif line.strip() == "run: |":
            script = []
    if not script:
        raise SystemExit(f"workflow-step: {name!r} has no `run: |`")
    found = "\n".join(script)
    if re.search(r"\$\{\{", found):
        raise SystemExit(f"workflow-step: {name!r} uses a workflow expression, which a shell cannot read")
    return found


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    print(step((WORKFLOWS / sys.argv[1]).read_text(), sys.argv[2]))

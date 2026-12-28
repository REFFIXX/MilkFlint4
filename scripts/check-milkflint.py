#!/usr/bin/env python3
"""Static gate for MilkFlint wiring. No firmware build.

Catches the misses that compiled and still shipped:

- a feed that is not pinned to a commit, so the same tag could build other packages
- a ucode module function that is called but not exported (null at runtime)
- a NUL in a ucode regular expression (throws on every call)
- an rpcd method that reads an argument it does not declare (rpcd refuses the call)
- a UI ubus call with no rpcd method, or a method the admin ACL does not grant
- an fs.* call with no import (ucode compiles that and throws when the line runs)
- a literal mkdir/writefile whose parent OpenWrt does not ship, and this file
  never creates
- a page that writes an sqm queue without syncSmartQueue (the init stays
  disabled, so the queue never runs)
- CONFIG_VERSION_NUMBER with no matching release notes, or notes that skip
  the on-router checks
- a selected package whose kernel-module dependency is not selected in
  diffconfig, or an init script that is not marked on or off
- an init script installed by the GL-BE14000 device profile, which diffconfig
  does not name
- an init script marked off that prepare_rootfs still enables
- an AP start that calls iface.prepare() before the interface knows its phy,
  so a BSSID the radio cannot answer is still beaconed
- a truncated mt76 or hostapd Makefile, a held Wi-Fi or network pin that
  moved without mac80211, or a firmware diffconfig that drops
  CONFIG_DEVEL / CONFIG_CCACHE / CONFIG_AUTOREMOVE

The known 2.1.x fixes are locked as source contracts at the bottom.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PKG = ROOT / "package" / "milkflint"
UI = ROOT / "milkflint" / "ui" / "src"

# ucode fs functions that are not also core builtins. clock(), error(), and
# file-handle .close() are not these.
FS_FUNCS = {
    "access",
    "chmod",
    "chown",
    "glob",
    "lsdir",
    "lstat",
    "mkdir",
    "mkdtemp",
    "open",
    "opendir",
    "popen",
    "readfile",
    "readlink",
    "realpath",
    "rename",
    "rmdir",
    "stat",
    "unlink",
    "writefile",
}

# Parents that exist on a booted OpenWrt. mkdir() does not create a missing parent.
STOCK_DIRS = {
    "/",
    "/bin",
    "/dev",
    "/etc",
    "/etc/config",
    "/etc/hotplug.d",
    "/etc/init.d",
    "/etc/rc.d",
    "/lib",
    "/mnt",
    "/overlay",
    "/proc",
    "/rom",
    "/root",
    "/sbin",
    "/sys",
    "/tmp",
    "/usr",
    "/usr/bin",
    "/usr/lib",
    "/usr/libexec",
    "/usr/sbin",
    "/usr/share",
    "/var",
    "/var/run",
    "/www",
}

SKIP_UBUS = {
    "burrow",
    "cgi-io",
    "file",
    "iwinfo",
    "luci",
    "luci-rpc",
    "network.device",
    "network.interface",
    "session",
    "system",
    "uci",
}

errors: list[str] = []


def fail(message: str) -> None:
    errors.append(message)


def strip_comments(text: str) -> str:
    out = []
    i = 0
    n = len(text)
    while i < n:
        if text[i] == "'" or text[i] == '"':
            quote = text[i]
            out.append(quote)
            i += 1
            while i < n:
                out.append(text[i])
                if text[i] == "\\":
                    i += 1
                    if i < n:
                        out.append(text[i])
                        i += 1
                    continue
                if text[i] == quote:
                    i += 1
                    break
                i += 1
            continue
        if text.startswith("//", i):
            i = text.find("\n", i)
            if i < 0:
                break
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = n if end < 0 else end + 2
            out.append(" ")
            continue
        out.append(text[i])
        i += 1
    return "".join(out)


def skip_ws(text: str, i: int) -> int:
    while i < len(text) and text[i] in " \t\r\n":
        i += 1
    return i


def read_string(text: str, i: int) -> tuple[str, int] | None:
    if i >= len(text) or text[i] not in "'\"":
        return None
    quote = text[i]
    i += 1
    chars = []
    while i < len(text):
        if text[i] == "\\":
            i += 2
            chars.append("?")
            continue
        if text[i] == quote:
            return "".join(chars), i + 1
        chars.append(text[i])
        i += 1
    return "".join(chars), i


def skip_balanced(text: str, i: int, open_ch: str, close_ch: str) -> int:
    depth = 0
    while i < len(text):
        if text[i] in "'\"":
            parsed = read_string(text, i)
            if parsed is None:
                i += 1
                continue
            _, i = parsed
            continue
        if text[i] == open_ch:
            depth += 1
        elif text[i] == close_ch:
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return i


def parse_object(text: str, i: int) -> tuple[dict[str, object], int]:
    """Parse a `{ ... }` starting at i. Values are nested dicts, idents, or None."""
    if i >= len(text) or text[i] != "{":
        return {}, i
    i += 1
    obj: dict[str, object] = {}
    while i < len(text):
        i = skip_ws(text, i)
        if i >= len(text):
            break
        if text[i] == "}":
            return obj, i + 1
        if text[i] == ",":
            i += 1
            continue
        key = None
        if text[i] in "'\"":
            parsed = read_string(text, i)
            if parsed is None:
                break
            key, i = parsed
        else:
            match = re.match(r"[A-Za-z_][A-Za-z0-9_]*", text[i:])
            if match is None:
                i += 1
                continue
            key = match.group(0)
            i += len(key)
        i = skip_ws(text, i)
        if i >= len(text) or text[i] != ":":
            continue
        i = skip_ws(text, i + 1)
        if i < len(text) and text[i] == "{":
            value, i = parse_object(text, i)
        elif i < len(text) and text[i] == "[":
            i = skip_balanced(text, i, "[", "]")
            value = None
        elif i < len(text) and text[i] in "'\"":
            parsed = read_string(text, i)
            value = None
            if parsed is not None:
                _, i = parsed
        else:
            match = re.match(r"[A-Za-z_][A-Za-z0-9_]*", text[i:])
            if match is None:
                value = None
                i += 1
            else:
                value = match.group(0)
                i += len(value)
                j = skip_ws(text, i)
                if value == "function":
                    if j < len(text) and text[j] == "(":
                        j = skip_balanced(text, j, "(", ")")
                    j = skip_ws(text, j)
                    if j < len(text) and text[j] == "{":
                        j = skip_balanced(text, j, "{", "}")
                    i = j
                    value = None
                elif j < len(text) and text[j] == "(":
                    i = skip_balanced(text, j, "(", ")")
                    value = None
        if key is not None:
            obj[key] = value
    return obj, i


def bindings(text: str) -> dict[str, dict[str, object]]:
    found: dict[str, dict[str, object]] = {}
    for match in re.finditer(r"(?:^|\n)\s*(?:const|let)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\{", text):
        obj, _ = parse_object(text, match.end() - 1)
        found[match.group(1)] = obj
    return found


def methods_of(value: object, bound: dict[str, dict[str, object]]) -> set[str]:
    if isinstance(value, str):
        value = bound.get(value)
    if not isinstance(value, dict):
        return set()
    names = set()
    for key, child in value.items():
        if isinstance(child, dict) and "call" in child:
            names.add(key)
        elif isinstance(child, str) and child in bound:
            names |= methods_of(bound[child], bound)
    return names


def rpcd_methods() -> dict[str, set[str]]:
    objects: dict[str, set[str]] = {}
    owners: dict[str, Path] = {}
    # a service has methods too, and no .uc at the end of its name
    for path in sorted(ucode_files()):
        text = strip_comments(path.read_text(errors="replace"))
        bound = bindings(text)
        matches = list(re.finditer(r"\breturn\s*\{", text))
        if path.name == "rpcd.uc" and matches:
            top, _ = parse_object(text, matches[-1].end() - 1)
            for key in top:
                if key != "milkflint" and not key.startswith("milkflint."):
                    continue
                if key in owners and owners[key] != path:
                    fail(
                        f"duplicate ubus object '{key}' exported by both "
                        f"{owners[key].relative_to(ROOT)} and {path.relative_to(ROOT)}"
                    )
                owners[key] = path
        for match in matches:
            obj, _ = parse_object(text, match.end() - 1)
            for key, value in obj.items():
                if key != "milkflint" and not key.startswith("milkflint."):
                    continue
                objects.setdefault(key, set()).update(methods_of(value, bound))
    return objects


def methods_passed_as(text: str, ident: str) -> set[str]:
    """String literals passed to functions whose first argument is named `ident`."""
    wrappers = re.findall(rf"\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*{re.escape(ident)}\b", text)
    found: set[str] = set()
    for name in wrappers:
        found.update(re.findall(rf"\b{name}\(\s*['\"]([A-Za-z0-9_]+)['\"]", text))
    return found


def ui_calls() -> dict[str, set[str]]:
    calls: dict[str, set[str]] = {}
    start = re.compile(r"""(?:call|callAnonymous|exec)\(\s*['"]([^'"]+)['"]\s*,""", re.S)
    for path in UI.rglob("*"):
        if path.suffix not in {".ts", ".tsx"}:
            continue
        text = path.read_text(errors="replace")
        for match in start.finditer(text):
            obj = match.group(1)
            if obj in SKIP_UBUS or not (obj == "milkflint" or obj.startswith("milkflint.")):
                continue
            rest = text[match.end() : match.end() + 160]
            literal = re.match(r"""\s*['"]([A-Za-z0-9_]+)['"]""", rest)
            ternary = re.match(
                r"""\s*[A-Za-z_][A-Za-z0-9_]*\s*\?\s*['"]([A-Za-z0-9_]+)['"]\s*:\s*['"]([A-Za-z0-9_]+)['"]""",
                rest,
            )
            ident = re.match(r"""\s*([A-Za-z_][A-Za-z0-9_]*)""", rest)
            if literal:
                calls.setdefault(obj, set()).add(literal.group(1))
            elif ternary:
                calls.setdefault(obj, set()).update(ternary.groups())
            elif ident:
                resolved = methods_passed_as(text, ident.group(1))
                if not resolved:
                    fail(f"{path.relative_to(ROOT)}: dynamic ubus method on {obj} via {ident.group(1)}")
                calls.setdefault(obj, set()).update(resolved)
            else:
                fail(f"{path.relative_to(ROOT)}: unreadable ubus call to {obj}")
    return calls


def acl_methods() -> dict[str, set[str]]:
    granted: dict[str, set[str]] = {}

    def walk(node: object) -> None:
        if isinstance(node, dict):
            ubus = node.get("ubus")
            if isinstance(ubus, dict):
                for obj, methods in ubus.items():
                    if isinstance(methods, list):
                        granted.setdefault(obj, set()).update(m for m in methods if isinstance(m, str))
            for child in node.values():
                walk(child)
        elif isinstance(node, list):
            for child in node:
                walk(child)

    for path in PKG.rglob("acl.json"):
        walk(json.loads(path.read_text()))
    return granted


def local_functions(text: str) -> set[str]:
    return set(re.findall(r"(?:^|\n)\s*function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(", text))


def check_fs_imports() -> None:
    call_re = re.compile(r"(?<![\w.?])(" + "|".join(sorted(FS_FUNCS, key=len, reverse=True)) + r")\s*\(")
    import_re = re.compile(r"import\s*\{([^}]+)\}\s*from\s*'fs'")
    for path in PKG.rglob("*.uc"):
        raw = path.read_text(errors="replace")
        text = strip_comments(raw)
        imported: set[str] = set()
        for match in import_re.finditer(text):
            imported.update(part.strip() for part in match.group(1).split(",") if part.strip())
        defined = local_functions(text)
        missing = sorted(set(call_re.findall(text)) - imported - defined)
        if missing:
            fail(f"{path.relative_to(ROOT)}: fs call without import: {', '.join(missing)}")


def module_exports(text: str) -> set[str]:
    names = set(re.findall(r"\bexport\s+(?:function|const|let)\s+([A-Za-z_]\w*)", text))
    for block in re.findall(r"\bexport\s*\{([^}]*)\}", text):
        names.update(part.split(" as ")[-1].strip() for part in block.split(",") if part.strip())
    return names


def import_problems(text: str, exports: dict[str, set[str]]) -> list[str]:
    """Names a script takes from a MilkFlint module that the module does not export."""
    found: list[str] = []
    for clause, target in re.findall(
        r"\bimport\s+(\*\s*as\s+\w+|\{[^}]*\})\s*from\s*'/usr/libexec/milkflint/([^']+)'", text
    ):
        if target not in exports:
            found.append(f"{target} is not in this tree")
            continue
        if clause.startswith("*"):
            alias = clause.split()[-1]
            used = set(re.findall(rf"(?<![\w./]){re.escape(alias)}\.([A-Za-z_]\w*)", text))
        else:
            used = {part.split(" as ")[0].strip() for part in clause.strip("{}").split(",") if part.strip()}
        found += [f"{target} does not export {name}" for name in sorted(used - exports[target])]
    return found


def ucode_files() -> list[Path]:
    """Every ucode script, also the ones in bin/ and cgi without the .uc ending."""
    found = []
    for path in sorted((ROOT / "package/milkflint").rglob("*")):
        if "htdocs" in path.parts or not path.is_file():
            continue
        if path.suffix == ".uc" or path.read_bytes()[:64].startswith((b"#!/usr/bin/ucode", b"#!/usr/bin/env ucode")):
            found.append(path)
    return found


def has_nul_regex(line: str) -> bool:
    bare = re.sub(r"'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"", "''", line)
    return re.search(r"/[^/]*\\(?:0|x00)[^/]*/", bare) is not None


def matches_a_line(line: str) -> bool:
    """In ucode ^ and $ are the ends of a line, so /^[a-z]+$/ accepts "good\n; reboot". With the s flag
    they are the ends of the whole text. (An awk script inside ucode compares with ~.)"""
    found = re.finditer(r"[(,:=] ?/\^(?:\\.|\[\]?(?:\[:\w+:\]|\\.|[^\]])*\]|[^/\\\[])*\$/([a-z]*)(?=[\s,);\]}]|$)", line)
    return any("s" not in m[1] for m in found)


def waits_for_log(text: str) -> bool:
    """logread waits 11 s when the log service is off, and rpcd with it: it has to ask for the service first."""
    commands = re.findall(r"""[`'"][^`'"\n]*\blogread\b(?! waits)""", text)
    return any("ubus list log" not in command for command in commands)


def careless_replace(text: str) -> bool:
    """A file put in place without a look at whether it was written: a full disk leaves an empty one."""
    closed = re.search(r"^\s*\w+\.close\(\);\s*(?:chmod\([^;]*\);\s*)?(?:return |const \w+ = )?rename\((?:tmp|[^,;]*\.tmp)", text, re.M)
    written = re.search(r"^\s*writefile\((?:SAVED_\w+|[`'\"]/etc/)[^;]*;\s*rename\(", text, re.M)
    direct = re.search(r"writefile\([`'\"]/etc/config/\$\{(?!SAVED\})", text)
    return bool(closed or written or direct)


def undeclared_args(text: str) -> list[str]:
    """Arguments an rpcd method reads and its `args` does not name."""
    functions = {
        match.group(1): match.group(0) for match in re.finditer(r"^function\s+(\w+)\s*\(.*?^\}", text, re.M | re.S)
    }
    methods = list(
        re.finditer(r"\b(\w+):\s*\{\s*(?:args:\s*(\{.*?\}|\w+)\s*,\s*)?call:\s*(function\b|\w+)", text, re.S)
    )
    found: list[str] = []
    for index, match in enumerate(methods):
        name, args, call = match.groups()
        after = re.match(r"\s*,\s*args:\s*(\{.*?\}|\w+)", text[match.end() :], re.S)
        if args is None and call != "function" and after:
            args = after.group(1)
        if args is not None and not args.startswith("{"):
            continue  # a shared table
        if call == "function":
            end = methods[index + 1].start() if index + 1 < len(methods) else len(text)
            body = text[match.end() : end]
        else:
            body = functions.get(call, "")
        declared = set(re.findall(r"(\w+)\s*:", args or ""))
        read = set(re.findall(r"\breq\.args\??\.(\w+)", body))
        for alias in re.findall(r"\b(?:const|let)\s+(\w+)\s*=\s*req\.args\s*(?:\?\?\s*\{\s*\})?\s*;", body):
            read |= set(re.findall(rf"(?<![\w.]){alias}\??\.(\w+)", body))
        missing = sorted(read - declared - {"ubus_rpc_session"})
        if missing:
            found.append(f"method {name} reads {', '.join(missing)}, which its args do not name")
    return found


def check_ucode_runtime() -> None:
    """Mistakes that compile, and throw or are refused only when a page calls the method."""
    files = {path: strip_comments(path.read_text(errors="replace")) for path in ucode_files()}
    exports = {path.name: module_exports(text) for path, text in files.items() if path.parent.name == "bin"}
    for path, text in files.items():
        rel = path.relative_to(ROOT)
        for problem in import_problems(text, exports):
            fail(f"{rel}: {problem}, so it is null when the line runs")
        for line in text.splitlines():
            if has_nul_regex(line):
                fail(f"{rel}: a regular expression with \\0 throws in ucode, use [[:cntrl:]]: {line.strip()}")
            if matches_a_line(line):
                fail(f"{rel}: /^...$/ without the s flag accepts a second line with anything in it: {line.strip()}")
        if careless_replace(text):
            fail(f"{rel}: replaces a saved file without checking that the new one was written (a full disk empties it)")
        if path.name == "rpcd.uc":
            if waits_for_log(text):
                fail(f"{rel}: logread without `ubus list log >/dev/null 2>&1 && ` holds up every page while the log service is off")
            for problem in undeclared_args(text):
                fail(f"{rel}: {problem}, so rpcd refuses the call")


def feed_problems(text: str) -> list[str]:
    found = []
    for raw in text.splitlines():
        parts = raw.split("#", 1)[0].split()
        if parts and re.search(r"\^[0-9a-f]{40}$", parts[-1]) is None:
            found.append(f"feeds.conf.default: {' '.join(parts[:2])} is not pinned to a commit (url^40-digit-id)")
    if not found and not text.strip():
        found.append("feeds.conf.default is empty")
    return found


def check_feed_pins() -> None:
    for problem in feed_problems((ROOT / "feeds.conf.default").read_text()):
        fail(problem)


def self_test() -> int:
    """Each guard has to catch the bug it was written for."""
    exports = {"m.uc": module_exports("function a() {}\nexport function b() {};\nexport { c };")}
    use = "import * as m from '/usr/libexec/milkflint/m.uc';\n"
    pin = "src-git x https://example.invalid/x.git"
    method = "return { 'milkflint.x': { go: { %s call: function(req) { const a = req.args ?? {}; return a.n; } } } };"
    named = "function go(req) {\n\treturn req.args.n;\n}\nreturn { o: { go: { %s call: go } } };"
    cases = {
        "export missing": len(import_problems(use + "m.a(); m.b(); m.c();", exports)) == 1,
        "export present": not import_problems(use + "m.b();", exports),
        "named import": len(import_problems("import { a, b } from '/usr/libexec/milkflint/m.uc';", exports)) == 1,
        "nul regex": has_nul_regex(r"if (match(s, /[\r\n\0]/)) return;"),
        "plain regex": not has_nul_regex(r"split(s, '\0'); match(s, /[[:cntrl:]]/);"),
        "second line": matches_a_line("if (!match(name, /^[a-z]+$/))") and matches_a_line("const M = /^[a-z]+$/i;") and matches_a_line("replace(s, /^[a-z]+$/, '')") and matches_a_line("clean(x, /^[^/]+$/)"),
        "whole text": not matches_a_line("if (!match(name, /^[a-z]+$/s))") and not matches_a_line("if (match(line, /^[a-z]+/) && f(x, 1))"),
        "args missing": len(undeclared_args(method % "")) == 1 and len(undeclared_args(named % "args: { o: 0 },")) == 1,
        "args after call": not undeclared_args((named % "").replace("call: go", "call: go, args: { n: 0 }")),
        "args declared": not undeclared_args(method % "args: { n: 0 },") and not undeclared_args(named % "args: { n: 0 },"),
        "full disk": careless_replace("\tf.write(data);\n\tf.close();\n\treturn rename(tmp, path);")
        and careless_replace("\twritefile(SAVED_STATE + '.tmp', x);\n\trename(SAVED_STATE + '.tmp', SAVED_STATE);"),
        "full disk checked": not careless_replace("\tif (f.close() != true || !all) {\n\t\tunlink(tmp);\n\t}\n\treturn rename(tmp, path);"),
        "logread waits": waits_for_log("run(`logread -l 5`)") and waits_for_log("const L = 'logread';"),
        "logread asks": not waits_for_log("run(`ubus list log >/dev/null 2>&1 && logread -l 5`)"),
        "feed unpinned": len(feed_problems(pin)) == 1 and len(feed_problems(pin + ";main")) == 1,
        "feed pinned": not feed_problems(f"# note\n{pin}^{'a' * 40}"),
    }
    cases |= {
        "restored": restores("mwan3", '[ -z "$x" ] || restore mwan3') and restores("banip", "system('/etc/init.d/banip enable');"),
        "not restored": not restores("mwan3", "/etc/init.d/mwan3 disable\n/etc/init.d/mwan3 enabled\nrestore mwan3x"),
    }
    test = "check() {\n}\n"
    gate = "jobs:\n" + "".join(f"  {t}:\n    name: x\n    uses: ./.github/workflows/{t}.yml\n" for t in RELEASE_TESTS) + "  release:\n    needs: %s\n    runs-on: x\n"
    all_tests = "[build, vm-test, router-tests, network-tests]"
    cases |= {
        "page without a VM test": len(vm_test_problems(["a", "b"], {"a": test}, "# note\n")) == 1,
        "page with a VM test": not vm_test_problems(["a", "b", "c"], {"a": "# Pages: b\n" + test}, "c  to do\n"),
        "stale untested line": len(vm_test_problems(["a"], {"a": test}, "a  to do\nz  to do\n")) == 2,
        "untested without a reason": len(vm_test_problems(["a"], {}, "a\n")) == 1,
        "VM test that checks nothing": len(vm_test_problems(["a"], {"a": "on() {\n}\n"}, "")) == 1,
        "save without undo": applies_directly("await applyUnchecked();") and applies_directly("exec('uci', 'apply', {})"),
        "save with undo": not applies_directly("void apply(changes); exec('uci', 'set', x)"),
        "release without tests": len(release_without(gate % "build")) == 3 and len(release_without("jobs:\n")) == 3,
        "release with only the VM test": release_without(gate % "[build, vm-test]") == ["router-tests", "network-tests"],
        "release with a test that does not run": release_without((gate % all_tests).replace("router-tests.yml", "x.yml")) == ["router-tests"],
        "release with all tests": not release_without(gate % all_tests),
        "action by its tag": len(movable_actions("      - uses: a/b@v4\n        uses: a/b/c@main # v4\n")) == 2,
        "action by its commit": not movable_actions(f"        uses: a/b@{'a' * 40} # v4.1.0\n    uses: ./.github/workflows/x.yml\n"),
    }
    bad = [name for name, ok in cases.items() if not ok]
    print(f"check-milkflint: self-test {'missed ' + ', '.join(bad) if bad else 'ok'}")
    return 1 if bad else 0


def created_dirs(text: str) -> set[str]:
    created = set(STOCK_DIRS)
    for match in re.finditer(r"mkdir(?:\s+-p)?\s+((?:/\S+)+)", text):
        for part in match.group(1).split():
            created.add(part.rstrip("'\"`"))
    for match in re.finditer(r"""mkdir\(\s*['"](/[^'"]+)['"]""", text):
        created.add(match.group(1))
    return created


def check_mkdir_parents() -> None:
    path_re = re.compile(r"""(?:mkdir|writefile)\(\s*['"](/[^'"]+)['"]""")
    for path in PKG.rglob("*.uc"):
        text = strip_comments(path.read_text(errors="replace"))
        created = created_dirs(text)
        for fn_path in path_re.findall(text):
            parent = fn_path.rsplit("/", 1)[0] or "/"
            if parent not in created and fn_path not in created:
                fail(f"{path.relative_to(ROOT)}: {fn_path} needs its parent created first ({parent} is not on OpenWrt)")


def check_ubus() -> None:
    have = rpcd_methods()
    want = ui_calls()
    granted = acl_methods()
    for obj, methods in sorted(want.items()):
        if obj not in have:
            fail(f"UI calls {obj} ({', '.join(sorted(methods))}) and no rpcd script exports it")
            continue
        missing = sorted(methods - have[obj])
        if missing:
            fail(f"UI calls {obj} methods with no rpcd handler: {', '.join(missing)}")
        ungated = sorted(methods - granted.get(obj, set()))
        if ungated:
            fail(f"UI calls {obj} methods missing from every ACL: {', '.join(ungated)}")


def check_sqm_sync() -> None:
    features = UI / "features"
    for directory in sorted(p for p in features.iterdir() if p.is_dir()):
        texts = [path.read_text(errors="replace") for path in directory.rglob("*") if path.suffix in {".ts", ".tsx"}]
        if not any(re.search(r"""config:\s*['"]sqm['"]""", text) for text in texts):
            continue
        if not any("syncSmartQueue" in text or "withSqmSync" in text for text in texts):
            fail(f"{directory.relative_to(ROOT)}: writes an sqm queue and never syncs it afterwards")


# Release notes have to name the checks no runner can do. The wording is
# fixed so a future notes file cannot drop them by accident.
ROUTER_CHECKS = (
    "A wired device and a phone both show online.",
    "The WAN link is up.",
    "Settings from the previous version are still there.",
)

SKIP_SCAN = {
    ".git",
    "node_modules",
    "dist",
    "htdocs",
    "build_dir",
    "staging_dir",
    "tmp",
    "feeds",
    "bin",
}


def continued(text: str) -> str:
    out: list[str] = []
    buf = ""
    for line in text.splitlines():
        if line.rstrip().endswith("\\"):
            buf += line.rstrip()[:-1] + " "
        else:
            out.append(buf + line)
            buf = ""
    if buf:
        out.append(buf)
    return "\n".join(out)


def define_blocks(text: str) -> dict[str, str]:
    """Map `Package/name` and `KernelPackage/name` define bodies, through endef."""
    lines = text.splitlines()
    blocks: dict[str, str] = {}
    i = 0
    while i < len(lines):
        match = re.match(r"^define (Package|KernelPackage)/([A-Za-z0-9_+./-]+)\s*$", lines[i])
        if match is None:
            i += 1
            continue
        kind, name = match.group(1), match.group(2)
        i += 1
        body: list[str] = []
        while i < len(lines) and lines[i] != "endef":
            body.append(lines[i])
            i += 1
        key = name if kind == "Package" else f"kmod-{name}"
        blocks[key] = "\n".join(body)
        i += 1
    return blocks


def unconditional_kmods(body: str) -> set[str]:
    found: set[str] = set()
    for line in continued(body).splitlines():
        if "DEPENDS" not in line and not line.lstrip().startswith("+"):
            continue
        for match in re.finditer(r"(?<![:\w])\+kmod-[a-z0-9-]+", line):
            found.add(match.group(0)[1:])
    return found


def init_names(body: str) -> set[str]:
    names: set[str] = set()
    for match in re.finditer(r"init\.d/([A-Za-z0-9_-]+)", body):
        if match.end() < len(body) and body[match.end()] == "$":
            continue
        name = match.group(1).strip("-")
        if name and "$" not in name:
            names.add(name)
    return names


def follow(key: str, blocks: dict[str, str], seen: set[str], want_inits: bool) -> set[str]:
    if key in seen or key not in blocks:
        return set()
    seen.add(key)
    body = blocks[key]
    found = init_names(body) if want_inits else unconditional_kmods(body)
    for ref in re.findall(r"\$\(call Package/([A-Za-z0-9_+./-]+)", body):
        found |= follow(ref, blocks, seen, want_inits)
    return found


def source_files() -> list[Path]:
    files: list[Path] = []
    for pattern in ("**/Makefile", "**/*.mk"):
        for path in ROOT.glob(pattern):
            if any(part in SKIP_SCAN for part in path.parts):
                continue
            if path.name == "feed-packages.mk":
                continue
            files.append(path)
    extra = ROOT / "milkflint" / "feed-packages.mk"
    if extra.is_file():
        files.append(extra)
    return files


def package_records() -> dict[str, dict[str, set[str]]]:
    blocks: dict[str, str] = {}
    for path in source_files():
        text = path.read_text(errors="replace")
        blocks.update(define_blocks(text))
        for name in re.findall(r"^Package/([A-Za-z0-9_+-]+) =", text, re.M):
            blocks.setdefault(name, "")
    records: dict[str, dict[str, set[str]]] = {}
    for key in blocks:
        if "/" in key:
            continue
        records[key] = {
            "kmods": follow(key, blocks, set(), False),
            "inits": follow(f"{key}/install", blocks, set(), True),
        }
    features = ROOT / "package" / "milkflint" / "milkflint-ui" / "files" / "features"
    if features.is_dir():
        record = records.setdefault("milkflint-ui", {"kmods": set(), "inits": set()})
        for init in features.glob("*/init"):
            record["inits"].add(f"milkflint-{init.parent.name}")
    return records


def device_profile_packages() -> set[str]:
    """Packages the GL-BE14000 profile installs even when diffconfig does not name them."""
    text = (ROOT / "target/linux/mediatek/image/filogic.mk").read_text()
    match = re.search(r"define Device/glinet_gl-be14000\n(.*)\nendef\n", text, re.S)
    if match is None:
        fail("target/linux/mediatek/image/filogic.mk has no Device/glinet_gl-be14000")
        return set()
    body = continued(match.group(1))
    names: set[str] = set()
    for key in ("DEVICE_PACKAGES", "FEED_DEVICE_PACKAGES"):
        found = re.search(rf"^\s*{key}\s*:?=\s*(.+)$", body, re.M)
        if found is None:
            continue
        for token in found.group(1).split():
            if token.startswith("-"):
                continue
            names.add(token)
    return names


def enabled_packages() -> set[str]:
    names: set[str] = set()
    for line in (ROOT / "milkflint" / "diffconfig").read_text().splitlines():
        match = re.match(r"^CONFIG_PACKAGE_([A-Za-z0-9+-]+)=y\s*$", line)
        if match and "_" not in match.group(1):
            names.add(match.group(1))
    return names


def boot_disabled() -> set[str]:
    """Names left disabled by every prepare_rootfs call that builds an image.

    include/image.mk runs for a per-device rootfs. package/Makefile runs for
    the shared rootfs this firmware actually packs. A call that omits the
    exclusion list enables every init script, so it counts as disabling none.
    """
    disabled: set[str] | None = None
    call = re.compile(r"\$\(call prepare_rootfs,([^,\n]*),([^,\n]*)(?:,([^)\n]*))?\)")
    for path in (ROOT / "include" / "image.mk", ROOT / "package" / "Makefile"):
        for match in call.finditer(path.read_text()):
            names = set(match.group(3).split()) if match.group(3) else set()
            disabled = names if disabled is None else disabled & names
    return disabled or set()


def boot_policy() -> dict[str, str]:
    policy: dict[str, str] = {}
    path = ROOT / "milkflint" / "boot-policy.txt"
    if not path.is_file():
        fail("milkflint/boot-policy.txt is missing")
        return policy
    for lineno, raw in enumerate(path.read_text().splitlines(), 1):
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) != 2 or parts[1] not in {"on", "off"}:
            fail(f"milkflint/boot-policy.txt:{lineno}: expected `name on` or `name off`")
            continue
        policy[parts[0]] = parts[1]
    return policy


def check_image_packages() -> None:
    records = package_records()
    enabled = enabled_packages()
    disabled = boot_disabled()
    policy = boot_policy()
    for name in sorted(enabled):
        if name.startswith("kmod-"):
            continue
        record = records.get(name)
        if record is None:
            fail(
                f"milkflint/diffconfig selects {name} with no makefile in this tree "
                "or milkflint/feed-packages.mk"
            )
            continue
        for kmod in sorted(record["kmods"]):
            if kmod not in enabled:
                fail(
                    f"{name} depends on {kmod}, which is not CONFIG_PACKAGE_{kmod}=y "
                    "in milkflint/diffconfig"
                )
        for init in sorted(record["inits"]):
            mode = policy.get(init)
            if mode is None:
                fail(
                    f"{name} installs init script {init}; add `{init} on` or `{init} off` "
                    "to milkflint/boot-policy.txt"
                )
            elif mode == "off" and init not in disabled:
                fail(
                    f"{init} is off in milkflint/boot-policy.txt, and a prepare_rootfs "
                    "call in include/image.mk or package/Makefile does not disable it"
                )
    for name in sorted(device_profile_packages() - enabled):
        if name.startswith("kmod-"):
            continue
        record = records.get(name)
        if record is None:
            continue
        for init in sorted(record["inits"]):
            if policy.get(init) is None:
                fail(
                    f"{name} is in the GL-BE14000 device profile and installs init script "
                    f"{init}; add `{init} on` or `{init} off` to milkflint/boot-policy.txt"
                )
    for init, mode in sorted(policy.items()):
        if mode == "off" and init not in disabled:
            fail(
                f"{init} is off in milkflint/boot-policy.txt, and a prepare_rootfs "
                "call in include/image.mk or package/Makefile does not disable it"
            )


def check_version() -> None:
    diff = (ROOT / "milkflint" / "diffconfig").read_text()
    match = re.search(r'^CONFIG_VERSION_NUMBER="([^"]+)"', diff, re.M)
    if match is None:
        fail("milkflint/diffconfig has no CONFIG_VERSION_NUMBER")
        return
    notes = ROOT / "docs" / f"RELEASE-{match.group(1)}.md"
    if not notes.is_file():
        fail(f"version {match.group(1)} has no {notes.relative_to(ROOT)}")
        return
    text = notes.read_text()
    missing = [line for line in ROUTER_CHECKS if line not in text]
    if missing:
        fail(f"{notes.relative_to(ROOT)} is missing the on-router checks: {'; '.join(missing)}")


def restores(name: str, text: str) -> bool:
    """Whether a boot script turns on a service that the image leaves disabled."""
    service = re.escape(name)
    return re.search(
        rf"init\.d/{service} (?:enable|start)\b(?!d)|^\s*(?:.*\|\|\s*)?restore {service}\b|^\s*for name in [^\n;]*\b{service}\b",
        text,
        re.M,
    ) is not None


def check_restored_after_upgrade() -> None:
    """A keep-settings upgrade drops /etc/rc.d, so a page's choice needs a boot script to bring it back."""
    features = PKG / "milkflint-ui" / "files" / "features"
    scripts = [*features.glob("*/init"), *features.glob("*/uci-defaults*"), *features.glob("*/bin/*")]
    text = "\n".join(strip_hash_comments(path.read_text(errors="replace")) for path in scripts if path.is_file())
    for name, mode in sorted(boot_policy().items()):
        if mode == "off" and not restores(name, text):
            fail(
                f"{name} is off in the image, and no init, uci-defaults or bin script of milkflint-ui turns it "
                "on again after a keep-settings upgrade (see features/startup/uci-defaults-upgrade)"
            )


def check_burrow_http_body() -> None:
    """Burrow's ctx.http takes the body as an object. It refuses text, and the page only says "connection failed"."""
    for path in sorted((PKG / "burrow-ivpn").rglob("*.uc")):
        if re.search(r"\bbody:\s*(?:sprintf\(|['\"`])", strip_comments(path.read_text())):
            fail(f"{path.relative_to(ROOT)}: ctx.http needs the body as an object, not as text")


def check_busybox_flock() -> None:
    """BusyBox flock has no -w: the call fails at once, so a script never gets its lock."""
    for path in sorted(PKG.rglob("*")):
        if not path.is_file() or "htdocs" in path.parts or path.suffix in {".patch", ".md"}:
            continue
        for line in strip_hash_comments(path.read_text(errors="replace")).splitlines():
            if re.search(r"\bflock\s+(?:-\w+\s+)*(?:-\w*w|--timeout|--wait)\b", line):
                fail(f"{path.relative_to(ROOT)}: BusyBox flock has no -w: {line.strip()[:80]}")


def strip_hash_comments(text: str) -> str:
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith(("#", "//")))


def check_secure_context() -> None:
    """Browser functions that do not exist on http://192.168.8.1, where most people open the UI."""
    ui_root = ROOT / "milkflint/ui/src"
    for path in sorted(ui_root.rglob("*.ts*")):
        for number, line in enumerate(path.read_text(errors="replace").splitlines(), 1):
            if re.search(r"crypto\s*\.\s*(subtle\s*\.|randomUUID)", line):
                fail(f"{path.relative_to(ROOT)}:{number}: crypto.subtle and randomUUID exist only over HTTPS; use lib/sha256 or getRandomValues")


def vm_test_problems(pages: list[str], tests: dict[str, str], untested: str) -> list[str]:
    """Every page of the UI needs a test in the VM, or a line that says why it has none."""
    tested = set(tests)
    for text in tests.values():
        for line in re.findall(r"^# Pages: (.+)$", text, re.M):
            tested |= set(line.split())
    listed: dict[str, str] = {}
    for line in strip_hash_comments(untested).splitlines():
        if line.strip():
            name, _, why = line.strip().partition(" ")
            listed[name] = why.strip()
    problems = []
    for page in pages:
        if page not in tested and page not in listed:
            problems.append(f"the page {page} has no test in vm/features/ and no line in untested.txt")
        if page in tested and page in listed:
            problems.append(f"the page {page} has a test now: delete its line in untested.txt")
    problems += [f"untested.txt does not say why {name} has no test" for name, why in listed.items() if not why]
    problems += [f"untested.txt has {name}, which is not a page" for name in sorted(set(listed) - set(pages))]
    problems += [f"vm/features/{name}.sh has no check()" for name, text in sorted(tests.items()) if not re.search(r"^check\(\)", text, re.M)]
    return problems


def check_vm_tests() -> None:
    folder = ROOT / "milkflint" / "vm-tests"
    pages = re.findall(r"^  '([a-z0-9-]+)',", (ROOT / "milkflint/ui/src/features/ids.ts").read_text(), re.M)
    if len(pages) < 40:
        fail("milkflint/ui/src/features/ids.ts: the list of pages has a new form")
        return
    tests = {path.stem: path.read_text() for path in (folder / "vm" / "features").glob("*.sh")}
    for problem in vm_test_problems(pages, tests, (folder / "untested.txt").read_text()):
        fail(f"milkflint/vm-tests: {problem}")


def check_release_gate() -> None:
    """A release has to wait for the test in the VM, the router tests, and the packet tests."""
    for name, job in {"build-openwrt.yml": "release", "build-firmware.yml": "publish"}.items():
        for test in release_without(strip_hash_comments((ROOT / ".github/workflows" / name).read_text()), job):
            fail(f".github/workflows/{name}: the {job} job must need {test}, which uses {test}.yml")


RELEASE_TESTS = ("vm-test", "router-tests", "network-tests")


def release_without(text: str, job: str = "release") -> list[str]:
    """The tests that this job does not wait for."""
    release = re.search(rf"^  {job}:\n((?:    .*\n|\n)+)", text, re.M)
    needs = re.search(r"^    needs: (.+)$", release[1], re.M) if release else None
    waits = re.findall(r"[\w-]+", needs[1]) if needs else []
    return [test for test in RELEASE_TESTS if test not in waits or not re.search(rf"^  {test}:\n(?:    .*\n)*?    uses: \./\.github/workflows/{test}\.yml$", text, re.M)]


def applies_directly(text: str) -> bool:
    return re.search(r"\b(applyUnchecked|applyWithRollback)\b|'uci',\s*'apply'", text) is not None


def check_undo() -> None:
    """A save that goes around use-apply.ts has no automatic undo, and can lock a person out."""
    ui = ROOT / "milkflint/ui/src"
    # its firewall save is inside withUndo, and the other writes only /etc/config/milkflint
    allowed = {"lib/api/uci.ts", "hooks/use-apply.ts", "features/content-filtering/api.ts"}
    for path in sorted(ui.rglob("*.ts*")):
        name = path.relative_to(ui).as_posix()
        if name not in allowed and applies_directly(path.read_text(errors="replace")):
            fail(f"milkflint/ui/src/{name}: save through useApply, which undoes a change that locks a person out")
    if "armUndo" not in (ui / "hooks/use-apply.ts").read_text():
        fail("milkflint/ui/src/hooks/use-apply.ts: a save has no automatic undo")


def check_milkui() -> None:
    """MilkUI, the package for someone's own OpenWrt, is made from this source (milkflint/milkui).

    What it does otherwise hangs on two files that only its package has. In a firmware they would
    turn off the fan's own temperatures and the start page.
    """
    folder = ROOT / "milkflint/milkui"
    if not folder.exists():
        return
    run = subprocess.run([sys.executable, str(folder / "build.py"), "--check"], capture_output=True, text=True)
    if run.returncode:
        fail(run.stderr.strip() or run.stdout.strip())
    package = ROOT / "package/milkflint/milkflint-ui"
    for name in ("addon", "start-page"):
        if any(path.name == name for path in package.rglob(name)) or f"milkflint/{name}" in (package / "Makefile").read_text():
            fail(f"package/milkflint/milkflint-ui: {name} is only for the package of MilkUI, never for a firmware")
    if "VITE_ADDON" in "".join(p.read_text() for p in (ROOT / "milkflint/ui").glob("*.*") if p.is_file() and p.suffix in {".ts", ".json"}):
        fail("milkflint/ui: only milkflint/milkui/build.py sets VITE_ADDON")


def movable_actions(text: str) -> list[str]:
    """Actions of others by a tag or branch: whoever takes over their repository changes our firmware."""
    used = re.findall(r"^\s*(?:-\s*)?uses:\s*[\"']?([^\s\"'#]+)[\"']?[ \t]*(#[^\n]*)?$", text, re.M)
    return [name for name, note in used if not name.startswith("./") and not (re.search(r"@[0-9a-f]{40}$", name) and re.match(r"# v\d", note))]


def check_self_hosted_runner() -> None:
    """The repository is public: a pull request must not run code on the owner's PC."""
    for path in sorted((ROOT / ".github" / "workflows").glob("*.y*ml")):
        text = strip_hash_comments(path.read_text())
        if "self-hosted" in text and re.search(r"\bpull_request(_target)?\b", text):
            fail(f"{path.relative_to(ROOT)}: a pull request must not start a self-hosted runner")
        for action in movable_actions(path.read_text()):
            fail(f"{path.relative_to(ROOT)}: write {action} as its full commit, with the version behind it (# v1.2.3)")


def check_boot_policy_rcd() -> None:
    text = (ROOT / ".github/workflows/build-firmware.yml").read_text()
    if "rc.d/*${name}" in text:
        fail(
            "the firmware boot-policy check matches rc.d/*${name}, which also "
            "matches milkflint-adguardhome and milkflint-banip"
        )
    if '"$(readlink "$link")" = "../init.d/${name}"' not in text:
        fail("the firmware boot-policy check must follow S* links to ../init.d/${name}")


def check_apk_feeds_and_footstrap() -> None:
    diff = (ROOT / "milkflint" / "diffconfig").read_text()
    if 'CONFIG_FEED_burrow=m' not in diff:
        fail("milkflint/diffconfig must set CONFIG_FEED_burrow=m so apk does not fetch a missing OpenWrt burrow index")
    if 'CONFIG_FEED_logviewer=m' not in diff:
        fail("milkflint/diffconfig must set CONFIG_FEED_logviewer=m so apk does not fetch a missing firewall-log index")
    if 'CONFIG_PACKAGE_openwrt-keyring=y' not in diff:
        fail("milkflint/diffconfig must install openwrt-keyring so snapshot apk indexes are trusted")
    postinst = (ROOT / "package/milkflint/milkflint-ui/Makefile").read_text()
    if "fs-axes.js" in postinst:
        fail("milkflint-ui still installs fs-axes.js, which calls prefs.listAxis and breaks the LuCI Footstrap page")
    if "appearance.js" not in postinst or "luci-theme-footstrap.json" not in postinst:
        fail("milkflint-ui postinst must replace the Footstrap appearance page and drop its menu entry")
    feeds = (ROOT / "feeds.conf.default").read_text()
    if "Aladex/burrow.git^01156582" in feeds:
        fail("Burrow feed must be pinned at 9a76828 (v0.4.0 + linux-vpn-gui@7.0.0) or newer")
    proton_patch = ROOT / "package/milkflint/patches/feeds-burrow/110-proton-error-details.patch"
    if not proton_patch.is_file() or "LoginFailedReason" not in proton_patch.read_text():
        fail("Burrow Proton patch must surface Details.LoginFailedReason on login failures")
    geoip_patch = ROOT / "package/milkflint/patches/feeds-logviewer/100-geoip-download.patch"
    geoip_text = geoip_patch.read_text() if geoip_patch.is_file() else ""
    if "raw.githubusercontent.com/P3TERX/GeoLite.mmdb/download" not in geoip_text or "wc -c" not in geoip_text:
        fail("logviewer GeoIP patch must fetch raw.githubusercontent.com and measure files with wc -c")
    workflow = (ROOT / ".github/workflows/build-firmware.yml").read_text()
    for folder in sorted((ROOT / "package/milkflint/patches/feeds-packages").iterdir()):
        if folder.is_dir() and f"patches/feeds-packages/{folder.name}/" not in workflow:
            fail(f"the firmware build does not copy the patches of {folder.name}, so they are not in the image")
    if "patches/feeds-logviewer/*.patch" not in workflow:
        fail("firmware workflow must apply feeds-logviewer patches before rearranging the logviewer feed")
    firewall = (ROOT / "package/milkflint/milkflint-ui/files/features/firewall-log/rpcd.uc").read_text()
    if "args: { verdict:" not in firewall or "args: { key:" not in firewall:
        fail("firewall-log events and set_key must declare ubus args or rpcd rejects the UI call")


def check_ap_bssid_phy() -> None:
    """prepare() drops a BSSID the radio cannot answer only when data.phy is set.

    mac80211.sh is the call that still has the chosen address. ap.uc assigns
    phy later, on a copy, and does not call prepare() again.
    """
    rel = "package/network/config/wifi-scripts/files-ucode/lib/netifd/wireless/mac80211.sh"
    text = (ROOT / rel).read_text()
    if not re.search(
        r"if \(mode == 'ap'\) \{\s*"
        r"v\.config\.phy = data\.phy;\s*"
        r"if \(data\.config\.radio != null\)\s*"
        r"v\.config\.answer_radio = data\.config\.radio;\s*"
        r"\}\s*"
        r"iface\.prepare\(v\.config\);",
        text,
    ):
        fail(
            f"{rel}: set v.config.phy and v.config.answer_radio for an AP before "
            "iface.prepare(), or a custom or random BSSID is beaconed on an address "
            "the radio never answers"
        )
    iface = (
        ROOT
        / "package/network/config/wifi-scripts/files-ucode/usr/share/ucode/wifi/iface.uc"
    ).read_text()
    if "radio_answers(data.phy, data.macaddr, data.answer_radio)" not in iface:
        fail(
            "wifi/iface.uc: prepare() must ask radio_answers about this radio, "
            "not every address on the phy"
        )


def check_contracts() -> None:
    contracts = {
        "package/milkflint/milkflint-ui/files/features/upnp/rpcd.uc": [
            "/etc/init.d/miniupnpd enable",
            "/etc/init.d/miniupnpd disable",
        ],
        "package/milkflint/milkflint-ui/files/features/sqm/rpcd.uc": [
            "/etc/init.d/sqm enable",
            "/etc/init.d/sqm disable",
        ],
        "package/milkflint/milkflint-ui/files/features/adguardhome/rpcd.uc": [
            "mkdir -p /srv",
        ],
        "milkflint/ui/src/features/upnp/page.tsx": ["milkflint.upnp", "sync"],
        "milkflint/ui/src/features/usb-share/page.tsx": ["milkflint.usb", "share_save"],
    }
    for rel, needles in contracts.items():
        text = (ROOT / rel).read_text(errors="replace")
        missing = [needle for needle in needles if needle not in text]
        if missing:
            fail(f"{rel}: missing {', '.join(missing)}")


def check_multi_radio_hostapd() -> None:
    """MT7996 shares phy0 across all three bands; never hardcode hostapd-${phy}.conf."""
    base = ROOT / "package/milkflint/milkflint-ui/files/features"
    for path in sorted(base.rglob("*.uc")):
        rel = path.relative_to(ROOT).as_posix()
        text = path.read_text(errors="replace")
        for m in re.finditer(r"/var/run/hostapd-\$\{phy\}\.conf", text):
            # Only wifi/rpcd.uc's hostapd_state() fallback may read single-radio path.
            if rel != "package/milkflint/milkflint-ui/files/features/wifi/rpcd.uc":
                fail(f"{rel}: direct /var/run/hostapd-${{phy}}.conf breaks multi-radio phys; use hostapd_state()")
                break
        if rel != "package/milkflint/milkflint-ui/files/features/wifi/rpcd.uc" and "index(s, `${phy}-`)" in text:
            fail(f"{rel}: direct `${{phy}}-` socket match breaks multi-radio phys; use hostapd_state()")


def check_no_stale_milkflint_feed() -> None:
    """While PACKAGE_FEED_READY is false, uci-defaults must not add the 1.x pages.dev feed."""
    apk_ver = (ROOT / "milkflint/ui/src/lib/apk-version.ts").read_text(errors="replace")
    if "PACKAGE_FEED_READY = false" not in apk_ver:
        return
    uci_defaults = ROOT / "package/milkflint/milkflint-ui/files/features/adguardhome/uci-defaults"
    text = uci_defaults.read_text(errors="replace")
    if "site=https://milkflint-packages.pages.dev" in text or "s/^adguardhome\\(><.*\\)\\{0,1\\}$/adguardhome@milkflint/" in text:
        fail(
            "features/adguardhome/uci-defaults must not configure milkflint-packages.pages.dev "
            "or tag adguardhome@milkflint while PACKAGE_FEED_READY is false"
        )


def check_security_hygiene() -> None:
    """Catch shell-pipe file writes and missing secret file modes in rpcd plugins."""
    base = ROOT / "package/milkflint/milkflint-ui/files/features"
    for path in sorted(base.rglob("rpcd.uc")):
        rel = path.relative_to(ROOT).as_posix()
        text = path.read_text(errors="replace")
        if re.search(r"popen\(\s*['\"]cat\s*>", text):
            fail(f"{rel}: use writefile() instead of popen('cat > ...')")
    vpn = (base / "vpn/rpcd.uc").read_text(errors="replace")
    if "0o700" not in vpn or "0o600" not in vpn:
        fail("features/vpn/rpcd.uc must enforce 0o700 on /etc/milkflint and 0o600 on vpn-profiles.json")
    files_root = ROOT / "package/milkflint/milkflint-ui/files"
    for path in sorted(files_root.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT).as_posix()
        text = path.read_text(errors="replace")
        if re.search(r"""mkdir\(\s*['"]/etc/milkflint['"]\s*\)""", text):
            fail(f"{rel}: mkdir('/etc/milkflint') must use mode 0o700")
        for name in re.findall(r"const\s+(\w+)\s*=\s*'/etc/milkflint'", text):
            if re.search(rf"mkdir\(\s*{name}\s*\)", text):
                fail(f"{rel}: mkdir({name}) makes /etc/milkflint and must use mode 0o700")
        if re.search(r"mkdir\s+-p\s+/etc/milkflint\b", text) and "-m 700" not in text and "chmod 700 /etc/milkflint" not in text:
            fail(f"{rel}: mkdir -p /etc/milkflint must set mode 700")


def check_persistence_keepd() -> None:
    """Critical history stores must remain listed in keep.d/milkflint across sysupgrades."""
    keepd = (ROOT / "package/milkflint/milkflint-ui/files/keep.d/milkflint").read_text(errors="replace")
    for entry in (
        "/srv/adguardhome",
        "/etc/nlbwmon",
        "/etc/milkflint/usage-history.json",
        "/root/milkflint-netquality",
        "/etc/milkflint/netquality.json",
        "/root/milkflint-logs",
        "/root/milkflint-banip",
        "/srv/log-viewer",
        "/root/milkflint-wifi",
        "/etc/milkflint/device-control-usage.json",
        "/etc/milkflint/cloudflared.token",
    ):
        if entry not in keepd:
            fail(f"keep.d/milkflint is missing persistence entry: {entry}")


def check_luci_exits() -> None:
    """Only luci-access may ship user-facing /cgi-bin/luci links."""
    ui_root = ROOT / "milkflint/ui/src"
    for path in sorted(ui_root.rglob("*.ts*")):
        rel = path.relative_to(ROOT).as_posix()
        if "/features/luci-access/" in rel:
            continue
        text = path.read_text(errors="replace")
        if "/cgi-bin/luci" in text:
            fail(f"{rel}: only features/luci-access may contain /cgi-bin/luci links")


def check_flash_wear() -> None:
    """Prevent accidental aggressive flash checkpointing in background daemons."""
    for rel in (
        "package/milkflint/milkflint-ui/files/features/data-statistics/bin/usage-history",
        "package/milkflint/milkflint-ui/files/features/network-quality/bin/netquality",
    ):
        text = (ROOT / rel).read_text(errors="replace")
        m = re.search(r"const\s+SAVE_EVERY\s*=\s*(\d+)", text)
        if m is None or int(m.group(1)) < 300:
            fail(f"{rel}: SAVE_EVERY must be defined and >= 300 seconds to protect flash wear")


def makefile_field(path: Path, key: str) -> str | None:
    match = re.search(rf"^{re.escape(key)}:?=(.*)$", path.read_text(errors="replace"), re.M)
    if match is None:
        return None
    return match.group(1).strip()


# The revisions of 3.2.3, the last image that was built and flashed.
HELD_PINS = {
    "mt76": ("package/kernel/mt76/Makefile", "8ff5a5a13ace9dc7156bd53644243b30d9ef7df9"),
    "hostapd": ("package/network/services/hostapd/Makefile", "96e58eab7e597c0e4ba5cc5a931df9b4b20057e6"),
    "netifd": ("package/network/config/netifd/Makefile", "58202c3dcd34f5dab9e9ecc60ef82adcbae29d36"),
    "uci": ("package/system/uci/Makefile", "74f6277aabffc943d026f406df57c22595134c42"),
    "firewall4": ("package/network/config/firewall4/Makefile", "59a9db83258a532563e12eb61baac54f839d6634"),
}
# The three fixes of 3.2.5 are in this mt76. A local patch that must not get lost goes here.
MT76_LOCAL_PATCHES: tuple[str, ...] = (
    "100-wifi-mt76-mt7996-disable-pp-when-unpunctured.patch",
)


def check_wifi_makefiles_and_pins() -> None:
    """Catch a truncated mt76/hostapd refresh before defconfig drops the radio packages."""
    mt76 = ROOT / "package/kernel/mt76/Makefile"
    hostapd = ROOT / "package/network/services/hostapd/Makefile"
    mt76_text = mt76.read_text(errors="replace")
    hostapd_text = hostapd.read_text(errors="replace")
    for needle in (
        "define KernelPackage/mt7996e",
        "define KernelPackage/mt7996-firmware",
        "define KernelPackage/mt7996-233-firmware",
        "define KernelPackage/mt7996-firmware-common",
        "mt7996_wm_233.bin",
        "PKG_MIRROR_HASH:=",
    ):
        if needle not in mt76_text:
            fail(f"package/kernel/mt76/Makefile is missing {needle}")
    for needle in (
        "define Package/hostapd-common",
        "PKG_MIRROR_HASH:=",
        "$(eval $(call BuildPackage,hostapd-common))",
    ):
        if needle not in hostapd_text:
            fail(f"package/network/services/hostapd/Makefile is missing {needle}")

    for patch in MT76_LOCAL_PATCHES:
        if not (ROOT / "package/kernel/mt76/patches" / patch).is_file():
            fail(f"package/kernel/mt76/patches/{patch} is missing; the held mt76 needs it")

    accepted: dict[str, tuple[str, str]] = {}
    for raw in (ROOT / "milkflint" / "upstream-accepted.txt").read_text().splitlines():
        parts = raw.split("#", 1)[0].split()
        if len(parts) == 3:
            accepted[parts[0]] = (parts[1], parts[2])
    for name, (rel, held) in HELD_PINS.items():
        version = makefile_field(ROOT / rel, "PKG_SOURCE_VERSION")
        if version != held:
            fail(
                f"{rel} PKG_SOURCE_VERSION={version} but {name} is held at {held}. mt76, hostapd, "
                "netifd, uci, and firewall4 move only together with mac80211 and wifi-scripts"
            )
        if name in accepted and accepted[name][1] != "hold":
            fail(f"milkflint/upstream-accepted.txt must record {name} as hold")
    if not (ROOT / "package/system/uci/patches/100-commit-full-disk.patch").is_file():
        fail("package/system/uci/patches/100-commit-full-disk.patch is missing: a save on a full disk empties /etc/config files")
    ubus = makefile_field(ROOT / "package/system/ubus/Makefile", "PKG_SOURCE_VERSION")
    recorded, decision = accepted.get("ubus", ("", ""))
    if decision == "taken" and recorded != ubus:
        fail(f"package/system/ubus/Makefile PKG_SOURCE_VERSION={ubus} does not match the recorded {recorded}")


def check_firmware_build_config() -> None:
    diff = (ROOT / "milkflint" / "diffconfig").read_text()
    for opt in (
        "CONFIG_DEVEL=y",
        "CONFIG_AUTOREMOVE=y",
        "CONFIG_CCACHE=y",
        "CONFIG_DRIVER_11AX_SUPPORT=y",
        "CONFIG_DRIVER_11BE_SUPPORT=y",
        "CONFIG_PACKAGE_kmod-mt7996e=y",
        "CONFIG_PACKAGE_kmod-mt7996-firmware=y",
        "CONFIG_PACKAGE_kmod-mt7996-233-firmware=y",
        "CONFIG_PACKAGE_kmod-mt7996-firmware-common=y",
        "CONFIG_PACKAGE_wpad-mbedtls=y",
    ):
        if opt not in diff.splitlines():
            fail(f"milkflint/diffconfig must set {opt}")
    workflow = (ROOT / ".github/workflows/build-firmware.yml").read_text()
    if "path: .ccache" not in workflow:
        fail(".github/workflows/build-firmware.yml must cache OpenWrt's .ccache directory")
    if "actions/cache/save@" not in workflow:
        fail(".github/workflows/build-firmware.yml must save the ccache and download caches after the build")
    if "~/.cache/ccache" in workflow:
        fail(".github/workflows/build-firmware.yml still caches ~/.cache/ccache, which OpenWrt does not use")
    if "for opt in DEVEL AUTOREMOVE CCACHE" not in workflow:
        fail(".github/workflows/build-firmware.yml must fail if CONFIG_CCACHE did not survive defconfig")
    if "does not match CONFIG_VERSION_NUMBER" not in workflow:
        fail(".github/workflows/build-firmware.yml must refuse a tag that does not match CONFIG_VERSION_NUMBER")
    agh = (ROOT / "package/milkflint/adguardhome/Makefile").read_text()
    if "PKG_VERSION:=1.0.3" in agh and "$(PKG_BUILD_DIR)/client_v2" not in agh:
        fail("package/milkflint/adguardhome/Makefile must build AdGuard Home 1.0.3 from client_v2/")
    golang = ROOT / "package/milkflint/golang1.27/Makefile"
    patch = makefile_field(golang, "GO_VERSION_PATCH") or "0"
    if "PKG_VERSION:=1.0.3" in agh and int(patch) < 5:
        fail(f"package/milkflint/golang1.27 is Go 1.27.{patch}, but AdGuard Home 1.0.3 needs 1.27.5 or later")
    if "$(PKG_BUILD_DIR)/client &&" in agh:
        fail("package/milkflint/adguardhome/Makefile still builds from client/, which AdGuard Home 1.0.3 no longer ships")


def check_rpcd_no_self_call() -> None:
    """rpcd is single-threaded: calling rpcd-owned ubus objects from rpcd.uc deadlocks the UI."""
    rpcd_owned = {"iwinfo", "file", "uci", "session", "luci", "luci-rpc", "rc", "milkflint"}
    call_re = re.compile(r"\b(?:ubus_call|call)\(\s*['\"`]([^'\"`]+)")
    shell_re = re.compile(r"\bubus\s+call\s+['\"]?([A-Za-z0-9._-]+)")
    for path in sorted(PKG.rglob("*.uc")):
        if path.name != "rpcd.uc" and "/bin/" not in path.as_posix():
            continue
        rel = path.relative_to(ROOT).as_posix()
        text = strip_comments(path.read_text(errors="replace"))
        for obj in sorted(set(call_re.findall(text)) | set(shell_re.findall(text))):
            if obj in rpcd_owned or obj.startswith("milkflint."):
                fail(
                    f"{rel}: synchronous ubus call to rpcd-owned object '{obj}' deadlocks "
                    "single-threaded rpcd; read kernel/nl80211/uci/fs directly instead"
                )


def main() -> int:
    if sys.argv[1:] == ["--self-test"]:
        return self_test()
    check_version()
    check_feed_pins()
    check_ucode_runtime()
    check_fs_imports()
    check_mkdir_parents()
    check_ubus()
    check_rpcd_no_self_call()
    check_sqm_sync()
    check_contracts()
    check_boot_policy_rcd()
    check_milkui()
    check_self_hosted_runner()
    check_undo()
    check_vm_tests()
    check_release_gate()
    check_secure_context()
    check_restored_after_upgrade()
    check_busybox_flock()
    check_burrow_http_body()
    check_apk_feeds_and_footstrap()
    check_ap_bssid_phy()
    check_multi_radio_hostapd()
    check_no_stale_milkflint_feed()
    check_security_hygiene()
    check_persistence_keepd()
    check_luci_exits()
    check_flash_wear()
    check_wifi_makefiles_and_pins()
    check_firmware_build_config()
    check_image_packages()
    if errors:
        print(f"check-milkflint: {len(errors)} problem(s)")
        for message in errors:
            print(f"  {message}")
        return 1
    print("check-milkflint: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Permission engine of the agents plugin (Aftertime 1.16.0): Aftertime decides a tool call before a person is asked.

A call the runner does not settle itself goes to ``decide``: it returns ``allow``, ``deny`` or ``ask`` with the steps
that led there (the layer, the rule, the reason), so a person sees why they are asked and can turn the answer into a rule.

Kinds of rules (a rule applies to a contour: ``*``, a contour id, ``@write`` or ``@read``):
- ``tool``    - a regex on the tool name (``^mcp__edt__get_``);
- ``command`` - prefixes of a simple shell command, one per line (``git status``, ``cat``; ``*`` is any one word);
- ``script``  - a regex on the text of a PowerShell script the agent runs (here-strings and comments stripped);
- ``path``    - globs of the file a call writes (``Edit``/``Write``, a redirect, ``mkdir``);
- ``regex``   - a regex on the tool name and its input as JSON (for shell calls only ``deny``/``ask``);
- ``url``     - (1.63.0) a resource read over HTTP, one per line: ``GET host[:port]/path-glob`` (``GET skihireapi.example/PROD_SKI_HIRE/**``);
  it decides ``curl``/``Invoke-WebRequest``/``Invoke-RestMethod`` reads (no data, no other method) in Bash and PowerShell.
Among the rules that match, the highest priority wins, ``deny`` before ``ask`` before ``allow`` at the same priority.

Shell commands are split conservatively, as Codex does: only plain commands joined by ``;``, ``&&``, ``||``, ``|``,
``&`` and new lines; heredocs, redirects, ``cd`` and ``VAR=value`` are followed; ``$(cygpath ...)`` and other
substitutions are decided as commands of their own. Anything else (backticks, ``eval``, ``bash -c``, loops,
subshells) is opaque and a person decides. Rules are a convenience, not a security boundary (Claude Code says the
same of its own rules): the hard denials of the contour still come first.
"""

from __future__ import annotations

import fnmatch
import json
import ntpath
import re
import shlex
from typing import Any, Iterable

DECISIONS = ("allow", "ask", "deny")
# 1.45.0: «hook» - the request of the agent to run a hook of a task (pattern - ids of hooks, * - any); it only answers a
# plugin that asks a person (the plugin has checked the call: own session, one command), for every task and session
KINDS = ("tool", "command", "script", "path", "regex", "hook", "url")
WEIGHT = {"deny": 2, "ask": 1, "allow": 0}
SHELL_TOOLS = ("Bash",)
POWERSHELL_TOOLS = ("PowerShell",)
FILE_TOOLS = {"Edit": "file_path", "Write": "file_path", "MultiEdit": "file_path", "NotebookEdit": "notebook_path"}
PERSON_ONLY = ("AskUserQuestion", "ExitPlanMode")
WRAPPERS = {"timeout", "nice", "env", "command", "stdbuf", "time"}
OPAQUE_PROGRAMS = {"eval", "source", ".", "exec", "xargs", "sudo", "su", "bash", "sh", "zsh", "cmd", "node", "perl", "ruby"}
FLOW_KEYWORDS = {"do", "then", "else", "if", "elif", "while", "until", "!", "done", "fi"}
CONTROL = {"for", "while", "until", "if", "then", "else", "elif", "fi", "do", "done", "case", "esac", "function", "{", "}", "select"}
POWERSHELL = {"powershell", "pwsh"}
MULTI_WORD = {"git", "npm", "npx", "docker", "dotnet", "pip", "python", "py", "kubectl", "gh", "glab", "winget", "choco"}
MAX_SCRIPT = 300_000


# ------------------------------------------------------------------ rules


def rule_view(rule: Any) -> dict[str, Any]:
    """A rule as a plain dict (a row of ``agent_rules`` or a dict already)."""
    if isinstance(rule, dict):
        return rule
    return {key: getattr(rule, key) for key in ("id", "title", "contour", "tool", "kind", "pattern", "decision", "priority",
                                                 "enabled", "note", "tests", "source", "seed_key")}


def applies(rule: dict[str, Any], contour: str, access: str) -> bool:
    scope = str(rule.get("contour") or "*").strip()
    return rule.get("enabled", True) and (scope in ("*", "", contour) or scope == f"@{access}")


def tool_matches(rule: dict[str, Any], tool: str) -> bool:
    pattern = str(rule.get("tool") or "").strip()
    if not pattern:
        return True
    try:
        return re.search(pattern, tool) is not None
    except re.error:
        return False


def lines(text: Any) -> list[str]:
    return [line.strip() for line in str(text or "").splitlines() if line.strip() and not line.strip().startswith("#")]


def best(matches: Iterable[dict[str, Any]]) -> dict[str, Any] | None:
    """The rule that decides: the highest priority, the strictest decision at the same priority."""
    ranked = sorted(matches, key=lambda rule: (int(rule.get("priority") or 0), WEIGHT.get(rule.get("decision"), 0)), reverse=True)
    return ranked[0] if ranked else None


def prefix_matches(pattern: str, words: list[str]) -> bool:
    want = pattern.split()
    if not want or len(words) < len(want):
        return False
    return all(item == "*" or fnmatch.fnmatchcase(word.lower(), item.lower()) for item, word in zip(want, words))


def regex_matches(pattern: str, text: str) -> bool:
    try:
        return re.search(pattern, text, re.IGNORECASE | re.MULTILINE) is not None
    except re.error:
        return False


def path_matches(pattern: str, path: str) -> bool:
    return fnmatch.fnmatchcase(norm_path(path), norm_path(pattern))


def validate_rule(rule: dict[str, Any]) -> list[str]:
    """Problems of a rule a person saves; its own examples (``tests.match``/``tests.not_match``) are checked too."""
    problems: list[str] = []
    if rule.get("kind") not in KINDS:
        problems.append(f"Вид правила: {', '.join(KINDS)}")
    if rule.get("decision") not in DECISIONS:
        problems.append("Рішення: allow, ask або deny")
    patterns = lines(rule.get("pattern"))
    if not patterns and rule.get("kind") != "tool":
        problems.append("Порожній шаблон")
    for pattern in ([rule.get("tool")] if rule.get("tool") else []) + (patterns if rule.get("kind") in ("tool", "script", "regex") else []):
        try:
            re.compile(pattern)
        except re.error as error:
            problems.append(f"Не регулярний вираз «{pattern}»: {error}")
    if rule.get("kind") == "url":
        for pattern in patterns:
            if not URL_RULE.match(pattern):
                problems.append(f"Ресурс «{pattern}»: формат «GET хост[:порт]/шлях» (шлях - glob, ** - будь-що)")
    if rule.get("kind") == "regex" and rule.get("decision") == "allow" and regex_matches(str(rule.get("tool") or ""), "Bash"):
        problems.append("Правило regex не може дозволяти команди оболонки: дозвіл - правилом command або script")
    tests = rule.get("tests") or {}
    for sample in tests.get("match") or []:
        if not sample_matches(rule, sample):
            problems.append(f"Приклад має збігатися, але не збігається: {sample}")
    for sample in tests.get("not_match") or []:
        if sample_matches(rule, sample):
            problems.append(f"Приклад не має збігатися, але збігається: {sample}")
    return problems


def hook_matches(rule: dict[str, Any], hook_id: str) -> bool:
    return bool(hook_id) and any(pattern == "*" or pattern.lower() == hook_id.lower() for pattern in lines(rule.get("pattern")))


def sample_matches(rule: dict[str, Any], sample: str) -> bool:
    kind, patterns = rule.get("kind"), lines(rule.get("pattern"))
    if kind == "command":
        try:
            words = shlex.split(sample)
        except ValueError:
            return False
        words = [program_name(words[0])] + words[1:] if words else words
        return any(prefix_matches(pattern, words) for pattern in patterns)
    if kind == "path":
        return any(path_matches(pattern, sample) for pattern in patterns)
    if kind == "hook":
        return hook_matches(rule, sample.strip())
    if kind == "url":
        parts = sample.split()
        method, url = (parts[0].upper(), parts[1]) if len(parts) > 1 else ("GET", sample.strip())
        return url_rule_matches(rule, method, url)
    if kind == "script":
        body = strip_script(sample)
        return any(regex_matches(pattern, body) for pattern in patterns)
    return any(regex_matches(pattern, sample) for pattern in patterns) if patterns else tool_matches(rule, sample)


# ------------------------------------------------------------------ paths


def norm_path(path: str) -> str:
    """One spelling for Windows paths: ``/c/Users`` and ``C:\\Users`` are the same, case does not matter."""
    text = str(path or "").strip().strip('"').strip("'")
    found = re.match(r"^/([a-zA-Z])(/|$)(.*)", text)
    if found:
        text = f"{found.group(1)}:/{found.group(3)}"
    text = text.replace("\\", "/")
    text = re.sub(r"/+", "/", text)
    if len(text) > 1 and text.endswith("/") and not text.endswith(":/"):
        text = text[:-1]
    return text.lower()


def join_path(base: str | None, path: str) -> str | None:
    text = str(path or "").strip()
    if not text or "$" in text or "`" in text:
        return None
    if re.match(r"^([a-zA-Z]:[\\/]|/[a-zA-Z]/|/[a-zA-Z]$|\\\\)", text):
        return norm_path(ntpath.normpath(norm_path(text)))
    if text.startswith("~") or not base:
        return None
    return norm_path(ntpath.normpath(norm_path(base) + "/" + text))


def under(path: str | None, roots: Iterable[str]) -> bool:
    if not path:
        return False
    target = norm_path(path)
    for root in roots:
        base = norm_path(root)
        if base and (target == base or target.startswith(base.rstrip("/") + "/")):
            return True
    return False


# ------------------------------------------------------------------ shell analysis


class Analysis:
    """What a shell command does: its simple commands, the files it writes, the scripts it runs."""

    def __init__(self) -> None:
        self.segments: list[dict[str, Any]] = []  # {"words", "cwd", "text"}
        self.writes: list[dict[str, Any]] = []  # {"path", "raw", "by"}
        self.scripts: list[dict[str, Any]] = []  # {"path", "body", "by"}
        self.opaque: list[str] = []
        self.inline: list[str] = []  # Python text (-c or a heredoc) that only reads: allowed by the engine itself

    def view(self) -> dict[str, Any]:
        return {"segments": [" ".join(item["words"]) for item in self.segments], "writes": [item["path"] or item["raw"] for item in self.writes],
                "scripts": [item["path"] or "(текст)" for item in self.scripts], "opaque": self.opaque, "python": self.inline}


def program_name(word: str) -> str:
    name = re.split(r"[\\/]", str(word))[-1].lower()
    return name[:-4] if name.endswith(".exe") else name


HEREDOC = re.compile(r"<<(-?)\s*(['\"]?)([A-Za-z_][\w-]*)\2")


def split_heredocs(command: str) -> tuple[str, dict[str, str]]:
    """Heredoc bodies taken out of the text: the operator stays as ``<< @HEREDOCn@``."""
    out: list[str] = []
    bodies: dict[str, str] = {}
    pending: list[tuple[str, str, bool]] = []
    collecting: list[str] = []
    for line in command.split("\n"):
        if pending:
            key, end, strip = pending[0]
            if (line.strip() if strip else line.rstrip("\r")) == end:
                bodies[key] = "\n".join(collecting) + ("\n" if collecting else "")
                collecting = []
                pending.pop(0)
            else:
                collecting.append(line.lstrip("\t") if strip else line)
            continue

        def replace(found: re.Match) -> str:
            key = f"@HEREDOC{len(bodies) + len(pending)}@"
            pending.append((key, found.group(3), found.group(1) == "-"))
            return f"<< {key}"

        out.append(HEREDOC.sub(replace, line))
    if pending:  # a heredoc without its end: Bash would read to the end, so does this
        key = pending[0][0]
        bodies[key] = "\n".join(collecting)
    return "\n".join(out), bodies


SHIELD_MAP = {"<": "\ue000", ">": "\ue001", "(": "\ue002", ")": "\ue003", "\n": "\ue004"}
SHIELD = str.maketrans(SHIELD_MAP)
UNSHIELD = {ord(value): key for key, value in SHIELD_MAP.items()}


def shield_quoted(text: str) -> str:
    """``< > ( )`` and new lines inside quotes are text, not redirects, subshells or command breaks: hidden from the
    lexer (restored per token)."""
    out: list[str] = []
    quote = ""
    index = 0
    while index < len(text):
        char = text[index]
        if not quote and char == "\\" and index + 1 < len(text):
            out.append(text[index:index + 2])
            index += 2
            continue
        if quote:
            if char == quote:
                quote = ""
            elif quote == '"' and char == "\\" and index + 1 < len(text):
                out.append(text[index:index + 2])
                index += 2
                continue
            else:
                char = char.translate(SHIELD)
        elif char in "'\"":
            quote = char
        out.append(char)
        index += 1
    return "".join(out)


def take_substitutions(text: str) -> tuple[str, list[str]] | None:
    """``$(...)`` taken out (balanced, quotes respected); None when the text has backticks (outside single quotes)
    or process substitution ``<(...)``/``>(...)`` (outside any quotes: ``grep "<name>(A|B)"`` is a plain pattern)."""
    out: list[str] = []
    found: list[str] = []
    index = 0
    quote = ""
    while index < len(text):
        char = text[index]
        if quote == "'":
            out.append(char)
            if char == "'":
                quote = ""
            index += 1
            continue
        if char == "'" and quote != '"':
            quote = "'"
            out.append(char)
            index += 1
            continue
        if char == '"':
            quote = "" if quote == '"' else '"'
            out.append(char)
            index += 1
            continue
        if char == "\\" and index + 1 < len(text):
            out.append(text[index:index + 2])
            index += 2
            continue
        if char == "`" or (not quote and char in "<>" and text.startswith("(", index + 1)):
            return None
        if text.startswith("$((", index):
            # 1.28.0: arithmetic of numbers and variables ($((n+40))) only makes a number; anything else - a person
            close = text.find("))", index + 3)
            if close < 0 or not re.fullmatch(r"[\w\s+\-*/%$]*", text[index + 3:close]):
                return None
            out.append("0")
            index = close + 2
            continue
        if text.startswith("$(", index):
            depth, cursor, inner_quote = 1, index + 2, ""
            while cursor < len(text) and depth:
                inner = text[cursor]
                if inner_quote:
                    if inner == inner_quote:
                        inner_quote = ""
                elif inner in "'\"":
                    inner_quote = inner
                elif inner == "(":
                    depth += 1
                elif inner == ")":
                    depth -= 1
                cursor += 1
            if depth:
                return None
            found.append(text[index + 2:cursor - 1])
            out.append(f"@SUBST{len(found) - 1}@")
            index = cursor
            continue
        out.append(char)
        index += 1
    return "".join(out), found


def expand(word: str, variables: dict[str, str], substs: dict[str, str | None]) -> str:
    def subst(found: re.Match) -> str:
        value = substs.get(found.group(0))
        return value if value is not None else found.group(0)

    word = re.sub(r"@SUBST\d+@", subst, word)
    return re.sub(r"\$\{?([A-Za-z_]\w*)\}?", lambda found: variables.get(found.group(1), found.group(0)), word)


def analyze(command: str, cwd: str | None = None, files: dict[str, str] | None = None, depth: int = 0) -> Analysis:
    """Splits a Bash command into simple commands; follows cd, variables, heredocs, redirects and scripts it runs."""
    result = Analysis()
    if depth > 3:
        result.opaque.append("вкладеність підстановок")
        return result
    known = {norm_path(path): body for path, body in (files or {}).items()}
    text, heredocs = split_heredocs(str(command or ""))
    taken = take_substitutions(text)
    if taken is None:
        result.opaque.append("зворотні лапки, $((...)) або <(...)")
        return result
    text, inner = taken
    substs: dict[str, str | None] = {}
    for number, sub in enumerate(inner):
        nested = analyze(sub, cwd, files, depth + 1)
        result.segments += nested.segments
        result.writes += nested.writes
        result.scripts += nested.scripts
        result.opaque += nested.opaque
        result.inline += nested.inline
        words = nested.segments[-1]["words"] if len(nested.segments) == 1 else []
        # the value of $(cygpath -w x) is the path x: the script it names can still be read
        substs[f"@SUBST{number}@"] = words[-1] if words and words[0] == "cygpath" and len(words) > 1 else None
    text = re.sub(r"\d?>&\d", " ", text)
    text = re.sub(r"(&>|\d?>>?)\s*/dev/null", " ", text)
    text = re.sub(r"\b\d(>>?)", r" \1", text)
    try:
        lexer = shlex.shlex(shield_quoted(text).replace("\n", " ; "), posix=True, punctuation_chars=";&|<>()")
        lexer.whitespace_split = True
        lexer.commenters = ""
        raw = list(lexer)
    except ValueError as error:
        result.opaque.append(f"не розібрано: {error}")
        return result
    variables: dict[str, str] = {}
    state = {"cwd": norm_path(cwd) if cwd else None}
    segment: list[str] = []

    def close() -> None:
        if segment:
            one_command(list(segment), result, state, variables, substs, heredocs, known)
            segment.clear()

    for token in raw:
        if token in (";", "&&", "||", "|", "&", "|&", ";;"):
            close()
        elif token in ("(", ")") or token.startswith("(") or token.startswith(")"):
            result.opaque.append("підоболонка ( ... )")
            close()
        else:
            segment.append(token)
    close()
    return result


def one_command(tokens: list[str], result: Analysis, state: dict[str, Any], variables: dict[str, str],
                substs: dict[str, str | None], heredocs: dict[str, str], known: dict[str, str]) -> None:
    # 1.19.0: «for/if/while ... do X; done» - X is decided like any command; the keywords themselves change nothing
    if tokens and tokens[0] in FLOW_KEYWORDS:
        if len(tokens) > 1:
            one_command(tokens[1:], result, state, variables, substs, heredocs, known)
        return
    if tokens and tokens[0] == "for":
        if len(tokens) > 1:
            variables.pop(tokens[1], None)  # the loop variable is not known: a path through it is decided by a person
        return
    words: list[str] = []
    stdin: str | None = None
    targets: list[tuple[str, str]] = []
    index = 0
    while index < len(tokens):
        token = tokens[index]
        if token in (">", ">>", ">|"):
            if index + 1 < len(tokens):
                targets.append((token, expand(tokens[index + 1].translate(UNSHIELD), variables, substs)))
            index += 2
            continue
        if token == "<":
            index += 2
            continue
        if token in ("<<", "<<-"):
            stdin = heredocs.get(tokens[index + 1], "") if index + 1 < len(tokens) else ""
            index += 2
            continue
        if token == "<<<":
            stdin = tokens[index + 1].translate(UNSHIELD) if index + 1 < len(tokens) else ""
            index += 2
            continue
        if re.match(r"^[<>]", token):
            result.opaque.append(f"перенаправлення {token}")
            index += 1
            continue
        words.append(expand(token.translate(UNSHIELD), variables, substs))
        index += 1
    while words and re.match(r"^[A-Za-z_]\w*=", words[0]):
        name, value = words[0].split("=", 1)
        variables[name] = value
        words.pop(0)
    while words and program_name(words[0]) in WRAPPERS:
        first = program_name(words.pop(0))
        if first == "timeout" and words and re.match(r"^\d", words[0]):
            words.pop(0)
        while words and words[0].startswith("-"):
            words.pop(0)
        while words and re.match(r"^[A-Za-z_]\w*=", words[0]):
            words.pop(0)
    if not words and not targets:
        return
    if words:
        words[0] = program_name(words[0])
        if words[0] in ("[", "[["):
            words[0] = "test"
        if words[0] in CONTROL:
            result.opaque.append(f"керування потоком ({words[0]})")
            return
        if words[0] in ("python", "python3", "py") and python_inline(words, stdin) is not None:
            code = python_inline(words, stdin) or ""
            opened: list[str] = []
            problem = python_read_only(code, opened)
            label = f"{words[0]} " + ("-c" if "-c" in words else "-") + " " + " ".join(code.split())[:120]
            if problem:
                result.opaque.append(f"виконання тексту ({words[0]}): {problem}")
            else:
                result.inline.append(label)
                for raw in opened:  # decided as writes: the temp folder - allowed, elsewhere - a person
                    result.writes.append({"path": join_path(state["cwd"], raw), "raw": raw, "by": f"{words[0]} open"})
            return
        if words[0] in OPAQUE_PROGRAMS:
            result.opaque.append(f"виконання тексту ({words[0]})")
            return
        result.segments.append({"words": words, "cwd": state["cwd"]})
        if words[0] == "cd":
            target = words[1] if len(words) > 1 else None
            state["cwd"] = join_path(state["cwd"], target) if target and target != "-" else None
        if words[0] in ("mkdir", "touch"):
            for arg in words[1:]:
                if not arg.startswith("-"):
                    result.writes.append({"path": join_path(state["cwd"], arg), "raw": arg, "by": words[0]})
        if words[0] in POWERSHELL:
            powershell_script(words, result, state, known)
    content: str | None = None
    if words and words[0] == "cat":
        parts: list[str] = []
        for arg in words[1:] or ["-"]:
            if arg == "-":
                parts.append(stdin or "")
            elif not arg.startswith("-"):
                path = join_path(state["cwd"], arg)
                if path is None or path not in known:
                    parts = []
                    content = None
                    break
                parts.append(known[path])
        else:
            content = "".join(parts)
    for _, raw in targets:
        path = join_path(state["cwd"], raw)
        result.writes.append({"path": path, "raw": raw, "by": words[0] if words else ">"})
        if path:
            if content is not None:
                known[path] = content
            else:
                known.pop(path, None)


PY_MODULES = {"json", "sys", "re", "os", "os.path", "collections", "itertools", "functools", "math", "statistics", "datetime",
              "time", "textwrap", "pprint", "csv", "glob", "fnmatch", "pathlib", "difflib", "hashlib", "base64", "unicodedata",
              "string", "decimal", "html", "io", "codecs", "operator", "typing", "copy", "heapq", "bisect", "enum", "zlib",
              "xml", "xml.etree", "xml.etree.ElementTree", "xml.dom", "xml.dom.minidom", "struct", "uuid", "locale", "shlex", "ast",
              "tomllib", "configparser", "dataclasses", "random"}
PY_DENY_NAMES = {"exec", "eval", "compile", "__import__", "getattr", "setattr", "delattr", "globals", "locals", "vars",
                 "breakpoint", "input", "__builtins__", "importlib"}
PY_DENY_ATTRS = {"system", "popen", "unlink", "rmdir", "removedirs", "rename", "renames", "makedirs", "mkdir", "chmod", "chown",
                 "link", "symlink", "truncate", "putenv", "unsetenv", "startfile", "kill", "killpg", "fork", "write_text",
                 "write_bytes", "touch", "symlink_to", "hardlink_to", "spawnl", "spawnv", "execv", "execl", "execvp", "execlp",
                 "utime", "chdir", "rmtree", "setlocale"}
PY_OS_NAMES = {"path", "listdir", "walk", "scandir", "getcwd", "environ", "getenv", "sep", "linesep", "stat", "fspath"}


def python_inline(words: list[str], stdin: str | None) -> str | None:
    """The text Python runs from the command itself: ``-c <code>`` or ``-``/nothing with a heredoc; None - a script file."""
    args = words[1:]
    index = 0
    while index < len(args) and args[index].startswith("-") and args[index] not in ("-c", "-", "-m"):
        index += 1
    if index < len(args) and args[index] == "-c":
        return args[index + 1] if index + 1 < len(args) else ""
    if (index >= len(args) or args[index] == "-") and stdin is not None:
        return stdin
    return None


def python_read_only(code: str, writes: list[str] | None = None) -> str:
    """'' when the Python text only reads and prints; otherwise what makes it not so (it then goes to a person).
    ``writes`` (1.28.0): a list to collect the files ``open(<literal>, 'w')`` writes - such a write is then decided by the
    paths (the temp folder - allowed); without the list, or with a path that is not a literal, ``open`` for writing asks."""
    import ast

    try:
        tree = ast.parse(code)
    except SyntaxError as error:
        return f"не розібрано ({error.msg})"
    # 1.45.0 (вимога користувача 30.11): ``p = 'file.ps1'`` ... ``open(p, 'w')`` - the path is known when the name is given
    # one string literal and nothing else anywhere (no other assignment, loop, with, del, global): asked before
    literals: dict[str, str] = {}
    stores: dict[str, int] = {}
    bound: set[str] = set()  # global/nonlocal, parameters of functions and lambdas: not a plain literal
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) \
                and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            literals[node.targets[0].id] = node.value.value
        elif isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            stores[node.id] = stores.get(node.id, 0) + 1
        elif isinstance(node, (ast.Global, ast.Nonlocal)):
            bound.update(node.names)
        elif isinstance(node, ast.arg):
            bound.add(node.arg)
    known = {name: value for name, value in literals.items() if stores.get(name) == 1 and name not in bound}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name not in PY_MODULES:
                    return f"модуль {alias.name}"
        elif isinstance(node, ast.ImportFrom):
            if (node.module or "") not in PY_MODULES or node.level:
                return f"модуль {node.module}"
            if node.module == "os" and any(alias.name not in PY_OS_NAMES for alias in node.names):
                return "from os import " + ", ".join(alias.name for alias in node.names)
        elif isinstance(node, ast.Name) and node.id in PY_DENY_NAMES:
            return node.id
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__"):
                return node.attr
            if node.attr in PY_DENY_ATTRS:
                return f".{node.attr}"
        elif isinstance(node, ast.Call):
            name = ast.unparse(node.func)
            receiver = ast.unparse(node.func.value) if isinstance(node.func, ast.Attribute) else ""
            method = name.split(".")[-1]
            if receiver == "os" and method in ("remove", "replace", "write", "open", "dup2"):
                return name
            if method == "replace" and len(node.args) == 1 and not node.keywords:
                return f"{name} (переміщення файла)"  # str.replace takes two arguments, Path.replace one
            if method == "open":
                own = name in ("open", "io.open", "codecs.open")
                position = 1 if own else 0
                mode = node.args[position] if len(node.args) > position else next((kw.value for kw in node.keywords if kw.arg == "mode"), None)
                if mode is not None and not (isinstance(mode, ast.Constant) and isinstance(mode.value, str) and not set(mode.value) & set("wax+")):
                    target = node.args[0] if own and node.args else None
                    if writes is not None and isinstance(target, ast.Constant) and isinstance(target.value, str) and target.value.strip():
                        writes.append(target.value)
                        continue
                    if writes is not None and isinstance(target, ast.Name) and known.get(target.id, "").strip():
                        writes.append(known[target.id])  # 1.45.0: a name given one literal
                        continue
                    return "open для запису"
    return ""


def powershell_script(words: list[str], result: Analysis, state: dict[str, Any], known: dict[str, str]) -> None:
    lowered = [word.lower() for word in words]
    for flag in ("-encodedcommand", "-enc", "-e", "-ec"):
        if flag in lowered:
            result.opaque.append("PowerShell -EncodedCommand")
            return
    for flag in ("-file", "-f"):
        if flag in lowered:
            position = lowered.index(flag) + 1
            raw = words[position] if position < len(words) else ""
            path = join_path(state["cwd"], raw)
            body = known.get(path) if path else None
            result.scripts.append({"path": path or raw, "body": body, "by": "powershell -File"})
            return
    for flag in ("-command", "-c"):
        if flag in lowered:
            position = lowered.index(flag) + 1
            result.scripts.append({"path": None, "body": " ".join(words[position:]), "by": "powershell -Command"})
            return
    result.opaque.append("PowerShell без -File чи -Command")


HERESTRING = re.compile(r"@([\"'])\s*\r?\n.*?\r?\n\1@", re.DOTALL)


def strip_script(body: str) -> str:
    """The PowerShell text the rules look at: here-strings (query texts) and comments removed."""
    text = str(body or "")[:MAX_SCRIPT].lstrip("\ufeff")
    text = HERESTRING.sub("@''@", text)
    text = re.sub(r"<#.*?#>", " ", text, flags=re.DOTALL)
    return "\n".join(re.sub(r"(^|\s)#.*$", r"\1", line) for line in text.splitlines())


# ------------------------------------------------------------------ the decision


def step(layer: str, subject: str, decision: str, reason: str, rule: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"layer": layer, "subject": subject[:400], "decision": decision, "reason": reason,
            "rule_id": (rule or {}).get("id"), "rule": (rule or {}).get("title")}


def decide(tool: str, tool_input: Any, contour: str, access: str, rules: Iterable[Any], *, profile: dict[str, Any] | None = None,
           scratch: Iterable[str] = (), cwd: str | None = None, files: dict[str, str] | None = None) -> dict[str, Any]:
    """The decision of Aftertime on one tool call: ``{decision, layer, reason, rule_id, steps, suggest}``."""
    data = tool_input if isinstance(tool_input, dict) else {}
    active = [rule for rule in map(rule_view, rules) if applies(rule, contour, access) and tool_matches(rule, tool)]
    steps: list[dict[str, Any]] = []
    roots = [root for root in scratch if root]
    text = f"{tool}\n{json.dumps(data, ensure_ascii=False, default=str)}"

    if tool in PERSON_ONLY:
        steps.append(step("людина", tool, "ask", "питання й план вирішує лише людина"))
        return finish(steps, tool, data)
    hard = hard_denial(profile or {}, tool, text)
    if hard:
        steps.append(step("заборона контуру", tool, "deny", hard))
        return finish(steps, tool, data)

    regex_rule = best(rule for rule in active if rule.get("kind") == "regex" and any(regex_matches(p, text) for p in lines(rule.get("pattern"))))
    shell = tool in SHELL_TOOLS or tool in POWERSHELL_TOOLS
    if regex_rule and (not shell or regex_rule.get("decision") != "allow"):
        steps.append(step("правило", tool, regex_rule["decision"], "збіг з виразом", regex_rule))
        if regex_rule["decision"] != "allow" or not shell:
            return finish(steps, tool, data)

    if tool in SHELL_TOOLS:
        analysis = analyze(str(data.get("command") or ""), cwd, files)
        shell_steps(analysis, active, roots, steps)
        return finish(steps, tool, data, analysis)
    if tool in POWERSHELL_TOOLS:
        command = str(data.get("command") or "")
        script_step({"path": None, "body": command, "by": "PowerShell"}, active, steps, roots)
        # 1.47.1: a script the command runs (``powershell.exe -File $p``) is decided by its text too, when the runner sent
        # it (``files``: it reads the .ps1 a call names); the text of the command itself was checked above
        known = {norm_path(path): body for path, body in (files or {}).items()}
        variables = ps_variables(command)
        for found in re.finditer(r"(?i)\s-file\s+('(?:[^']|'')*'|\"(?:[^\"`]|`.)*\"|[^\s;|}]+)", command):
            path = ps_path(found.group(1), variables)
            body = known.get(norm_path(path)) if path else None
            if body is not None:
                script_step({"path": norm_path(path), "body": body, "by": "powershell -File"}, active, steps, roots)
        return finish(steps, tool, data)
    if tool in FILE_TOOLS:
        path = data.get(FILE_TOOLS[tool]) or ""
        path_step(path, norm_path(path) if path else None, active, roots, steps, tool)
        return finish(steps, tool, data)
    rule = best(rule for rule in active if rule.get("kind") == "tool")
    if rule:
        # 1.66.0: «Чому питаю: інструмент» said nothing - the rule is named
        steps.append(step("правило", tool, rule["decision"], f"інструмент: правило «{rule.get('title') or rule.get('id')}»", rule))
    else:
        steps.append(step("немає правила", tool, "ask", "для інструмента немає правила"))
    return finish(steps, tool, data)


def hard_denial(profile: dict[str, Any], tool: str, text: str) -> str | None:
    for pattern in profile.get("deny") or []:
        if regex_matches(pattern, tool) or regex_matches(pattern, text):
            return f"заборонено правилом контуру ({pattern})"
    if tool in (profile.get("disallowed_tools") or []):
        return f"{tool} вимкнений у контурі лише для читання"
    return None


# 1.28.0: reading the own API of Aftertime (the agent reads its mockup, task, rules) - no person asked
AFTERTIME_API = re.compile(r"^https?://(127\.0\.0\.1|localhost):8000/api/", re.IGNORECASE)
CURL_SENDS = ("-X", "--request", "-d", "--data", "-F", "--form", "-T", "--upload-file", "-K", "--config", "--json", "-G", "--get")
CURL_OUTPUT = ("-o", "--output")


def aftertime_read(words: list[str]) -> tuple[bool, list[str]]:
    """``curl`` GET to the API of Aftertime on this host: (it is, the files it writes with -o). Anything that sends data,
    changes the method or reaches another host is not."""
    call = http_call(words)
    if not call or call["program"] != "curl" or not call["read"] or not all(AFTERTIME_API.match(url) for url in call["urls"]):
        return False, []
    return True, call["outputs"]


# 1.63.0 (вимога користувача 02.12): a permanent permission for a kind of operation on a resource - reading over HTTP
# from a host and a path (the contour: «/PROD_SKI_HIRE/…»), whatever program the agent uses for it
PS_HTTP = {"invoke-webrequest": "iwr", "iwr": "iwr", "invoke-restmethod": "iwr", "irm": "iwr"}
IWR_SENDS = ("-body", "-infile", "-form")
URL_RULE = re.compile(r"^(?:(GET|HEAD)\s+)?([A-Za-z0-9.*\-]+(?::\d+)?)(/\S*)?$", re.IGNORECASE)


def http_call(words: list[str]) -> dict[str, Any] | None:
    """A call of curl / Invoke-WebRequest / Invoke-RestMethod: ``{program, read, urls, outputs}``; ``read`` - it only
    gets (no data, no other method) from URLs known exactly (no variables). None - not such a program."""
    if not words:
        return None
    name = words[0].lower()
    program = "curl" if name in ("curl", "curl.exe") else PS_HTTP.get(name)
    if program is None:
        return None
    urls: list[str] = []
    outputs: list[str] = []
    read = True
    for index, word in enumerate(words[1:], start=1):
        lower = word.lower()
        if re.match(r"^https?://", word, re.IGNORECASE):
            urls.append(word)
            if "$" in word or "`" in word:
                read = False
            continue
        if program == "curl":
            if any(word == flag or word.startswith(flag + "=") or (flag.startswith("--") and word.startswith(flag)) for flag in CURL_SENDS):
                read = False
            elif re.match(r"^-[a-zA-Z]*[XdFTKG]", word) and not word.startswith("--"):  # combined short flags: -sX, -sd
                read = False
            elif word in CURL_OUTPUT and index + 1 < len(words):
                outputs.append(words[index + 1])
            elif word.startswith("--output="):
                outputs.append(word.split("=", 1)[1])
        else:
            if lower in IWR_SENDS or lower.startswith(IWR_SENDS):
                read = False
            elif lower == "-method" and index + 1 < len(words) and words[index + 1].lower() not in ("get", "head"):
                read = False
            elif lower == "-outfile" and index + 1 < len(words):
                outputs.append(words[index + 1])
            elif lower == "-uri" and index + 1 < len(words) and not re.match(r"^https?://", words[index + 1], re.IGNORECASE):
                read = False  # the address is a variable or an expression - not known exactly
    return {"program": program, "read": read and bool(urls), "urls": urls, "outputs": outputs}


def url_parts(url: str) -> tuple[str, str]:
    """(host[:port] in lower case, path) of a URL; the query is not part of the resource."""
    found = re.match(r"^https?://(?:[^@/]*@)?([^/?#]+)([^?#]*)", url, re.IGNORECASE)
    if not found:
        return "", ""
    return found.group(1).lower(), found.group(2) or "/"


def url_rule_matches(rule: dict[str, Any], method: str, url: str) -> bool:
    host, path = url_parts(url)
    if not host:
        return False
    for pattern in lines(rule.get("pattern")):
        found = URL_RULE.match(pattern)
        if not found:
            continue
        want = (found.group(1) or "GET").upper()
        if method.upper() not in (want, "HEAD" if want == "GET" else want):
            continue
        if not fnmatch.fnmatchcase(host, found.group(2).lower()):
            continue
        glob = found.group(3) or "/**"
        if fnmatch.fnmatchcase(path.lower(), glob.lower()) or (glob.endswith("/**") and path.lower().rstrip("/") == glob[:-3].lower()):
            return True
    return False


def url_steps(call: dict[str, Any], active: list[dict[str, Any]], label: str) -> list[dict[str, Any]] | None:
    """Steps of the ``url`` rules for a read: one per URL; None when a URL has no rule (decided as before)."""
    rules = [rule for rule in active if rule.get("kind") == "url"]
    if not call["read"] or not rules:
        return None
    steps: list[dict[str, Any]] = []
    for url in call["urls"]:
        rule = best(rule for rule in rules if url_rule_matches(rule, "GET", url))
        if rule is None:
            return None
        steps.append(step("правило", f"GET {url}", rule["decision"], "ресурс (читання HTTP)", rule))
    return steps


def http_unknown(call: dict[str, Any]) -> list[dict[str, str]]:
    """The reads a person may turn into a ``url`` rule (the drafts of «Дозволити назавжди»)."""
    return [{"method": "GET", "url": url} for url in call["urls"]] if call.get("read") else []


def shell_steps(analysis: Analysis, active: list[dict[str, Any]], roots: list[str], steps: list[dict[str, Any]]) -> None:
    for reason in analysis.opaque:
        steps.append(step("розбір команди", reason, "ask", f"складна команда: {reason} - вирішує людина"))
    commands = [rule for rule in active if rule.get("kind") == "command"]
    for segment in analysis.segments:
        words = segment["words"]
        label = " ".join(words)
        rule = best(rule for rule in commands if any(prefix_matches(p, words) for p in lines(rule.get("pattern"))))
        if words[0] in POWERSHELL and (rule is None or rule["decision"] == "allow"):
            continue  # decided by its script below
        reads, outputs = aftertime_read(words)
        if reads and (rule is None or rule["decision"] == "allow"):
            steps.append(step("API Aftertime", label, "allow", "читання API Aftertime на цьому хості (GET, без даних)"))
            for output in outputs:
                path_step(output, join_path(segment.get("cwd"), output), active, roots, steps, "curl -o")
            continue
        call = http_call(words)
        found = url_steps(call, active, label) if call and (rule is None or rule["decision"] != "deny") else None
        if found is not None:  # 1.63.0: a resource rule decides the read, whatever the rule of «curl»
            steps.extend(found)
            for output in call["outputs"]:
                path_step(output, join_path(segment.get("cwd"), output), active, roots, steps, "curl -o")
            continue
        if rule:
            steps.append(step("правило", label, rule["decision"], "команда", rule))
        else:
            steps.append(step("немає правила", label, "ask", f"для команди «{words[0]}» немає правила"))
            if call and http_unknown(call):
                steps[-1]["http"] = http_unknown(call)
    for write in analysis.writes:
        path_step(write["raw"], write["path"], active, roots, steps, write["by"])
    for script in analysis.scripts:
        script_step(script, active, steps, roots)
    for label in analysis.inline:
        steps.append(step("розбір Python", label, "allow", "текст Python лише читає (дозволені модулі, без запису, процесів і мережі)"))
    if not analysis.segments and not analysis.writes and not analysis.opaque and not analysis.inline:
        steps.append(step("розбір команди", "(порожньо)", "ask", "порожня команда"))


def posix_temp(raw: str, roots: list[str]) -> str | None:
    """1.28.0: ``/tmp/...`` of Git Bash is the TEMP of the process - the runner makes it the task folder (the first root);
    before, the engine joined it with the current folder (``D:/DEV2/EDT/CORE_DEV/tmp/...``) and asked a person."""
    text = str(raw or "").strip().strip('"').strip("'")
    found = re.match(r"^/(tmp|var/tmp)(/.*)?$", text)
    if not found or not roots:
        return None
    return norm_path(ntpath.normpath(norm_path(roots[0]) + (found.group(2) or "")))


def path_step(raw: str, path: str | None, active: list[dict[str, Any]], roots: list[str], steps: list[dict[str, Any]], by: str) -> None:
    path = posix_temp(raw, roots) or path
    label = f"{by} → {path or raw}"
    rule = best(rule for rule in active if rule.get("kind") == "path" and path and any(path_matches(p, path) for p in lines(rule.get("pattern"))))
    if rule and rule["decision"] != "allow":
        steps.append(step("правило", label, rule["decision"], "шлях", rule))
    elif under(path, roots):
        steps.append(step("тимчасова тека", label, "allow", "запис у тимчасову теку агента"))
    elif rule:
        steps.append(step("правило", label, "allow", "шлях", rule))
    elif path is None:
        steps.append(step("розбір команди", label, "ask", "шлях запису не визначено (змінна чи невідома тека)"))
    else:
        steps.append(step("немає правила", label, "ask", "запис поза тимчасовою текою"))


PS_FILE_WRITERS = {"out-file", "set-content", "add-content", "tee-object", "new-item"}
PS_PATH_PARAMS = {"-filepath", "-path", "-literalpath"}
PS_VALUE_PARAMS = {"-encoding", "-value", "-inputobject", "-itemtype", "-width", "-name", "-variable", "-delimiter", "-stream"}
PS_TOKEN = re.compile(r"'(?:[^']|'')*'|\"(?:[^\"`]|`.)*\"|[^\s;|}]+")


def ps_variables(body: str) -> dict[str, str]:
    """Plain ``$name = 'literal'`` assignments of a PowerShell text (values without other variables)."""
    found: dict[str, str] = {}
    for name, single, double in re.findall(r"\$(\w+)\s*=\s*(?:'([^'\n]*)'|\"([^\"\n$`]*)\")", body):
        found[name.lower()] = single if single or not double else double
    return found


def ps_path(token: str, variables: dict[str, str]) -> str | None:
    """Absolute path a PowerShell argument names, or None when it is not known exactly."""
    if token.startswith("'") and token.endswith("'") and len(token) > 1:
        text = token[1:-1].replace("''", "'")
    else:
        text = token[1:-1] if token.startswith('"') and token.endswith('"') and len(token) > 1 else token
        if "`" in text or "$(" in text:
            return None
        missing = False

        def value(found: re.Match) -> str:
            nonlocal missing
            name = (found.group(1) or found.group(2)).lower()
            if name not in variables:
                missing = True
                return ""
            return variables[name]

        text = re.sub(r"\$\{(\w+)\}|\$(\w+)", value, text)
        if missing:
            return None
    if not re.match(r"^([a-zA-Z]:[\\/]|\\\\)", text):
        return None
    return join_path(None, text)


def ps_scratch_writes(body: str, roots: list[str]) -> tuple[str, list[str]]:
    """Writes of a PowerShell text whose target is in the agent's scratch folder: blanked out of the text, listed by path.

    Only file cmdlets (Out-File, Set-Content, Add-Content, Tee-Object, New-Item) and ``>``/``>>`` with a target that is
    a literal path or a ``$variable`` assigned a literal path; anything else keeps its write marker and goes to a person."""
    if not roots:
        return body, []
    variables = ps_variables(body)
    paths: list[str] = []
    spans: list[tuple[int, int]] = []
    for found in re.finditer(r"(?i)\b(Out-File|Set-Content|Add-Content|Tee-Object|New-Item)\b", body):
        target = None
        expect_value = expect_path = False
        for token in PS_TOKEN.finditer(body, found.end()):
            word = token.group(0)
            if re.search(r"[;|}\n]", body[found.end():token.start()]):
                break
            lower = word.lower()
            if expect_path:
                target = word
                break
            if expect_value:
                expect_value = False
                continue
            if lower.startswith("-") and not lower.startswith("-$"):
                if lower in PS_PATH_PARAMS:
                    expect_path = True
                elif lower in PS_VALUE_PARAMS:
                    expect_value = True
                continue
            target = word
            break
        path = ps_path(target, variables) if target else None
        if path and under(path, roots):
            paths.append(path)
            spans.append((found.start(), found.end()))
    # 1.47.1 (вимога користувача 30.11, #26089: «$p='…\Task\26089\timing.ps1'; … [IO.File]::WriteAllText($p,$s,…)»):
    # the .NET writers of a whole file - the first argument is the target, as for the cmdlets above
    for found in re.finditer(r"(?i)\[(?:System\.)?IO\.File\]::(?:WriteAll(?:Text|Lines|Bytes)|AppendAll(?:Text|Lines))\s*\(\s*"
                             r"('(?:[^']|'')*'|\"(?:[^\"`]|`.)*\"|\$\{?\w+\}?)\s*,", body):
        path = ps_path(found.group(1), variables)
        if path and under(path, roots):
            paths.append(path)
            spans.append((found.start(), found.start(1)))
    for found in re.finditer(r"(?<![2*\w=-])>>?(?![=>])(?!\s*\$null)(?!&)\s*('(?:[^']|'')*'|\"(?:[^\"`]|`.)*\"|[^\s;|}]+)", body):
        path = ps_path(found.group(1), variables)
        if path and under(path, roots):
            paths.append(path)
            spans.append((found.start(), found.start() + found.group(0).index(found.group(1))))
    masked = list(body)
    for start, end in spans:
        masked[start:end] = " " * (end - start)
    return "".join(masked), paths


def ps_unquote(token: str) -> str:
    if len(token) > 1 and token[0] == token[-1] == "'":
        return token[1:-1].replace("''", "'")
    if len(token) > 1 and token[0] == token[-1] == '"':
        return token[1:-1]
    return token


def ps_http_reads(body: str, active: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]], list[dict[str, str]]]:
    """1.63.0: HTTP reads of a PowerShell text (``curl.exe URL``, ``Invoke-RestMethod -Uri URL``, ``$r = irm URL``).
    A read whose every URL a ``url`` rule allows is blanked out (its program name - the write marker of the script),
    a rule that asks or denies gives its step; reads without a rule are returned for the drafts of a rule."""
    tokens = list(PS_TOKEN.finditer(body))
    statements: list[list[re.Match]] = []
    current: list[re.Match] = []
    last = 0
    for token in tokens:
        if current and re.search(r"[;|}\n{(]", body[last:token.start()]):
            statements.append(current)
            current = []
        current.append(token)
        last = token.end()
    if current:
        statements.append(current)
    masked = list(body)
    steps: list[dict[str, Any]] = []
    unknown: list[dict[str, str]] = []
    for statement in statements:
        words = [ps_unquote(token.group(0)) for token in statement]
        start = 0
        if len(words) > 2 and re.match(r"^\$[\w:]+$", words[0]) and words[1] == "=":  # $r = irm URL
            start = 2
        if start < len(words) and words[start] in ("&", "."):
            start += 1
        if start >= len(words):
            continue
        head = re.split(r"[\\/]", words[start])[-1].lower()
        call = http_call([head] + words[start + 1:])
        if call is None:
            continue
        found = url_steps(call, active, " ".join(words[start:]))
        if found is None:
            unknown.extend(http_unknown(call))
            continue
        steps.extend(found)
        if all(item["decision"] == "allow" for item in found) and not call["outputs"]:
            token = statement[start]
            masked[token.start():token.end()] = " " * (token.end() - token.start())
    return "".join(masked), steps, unknown


def script_step(script: dict[str, Any], active: list[dict[str, Any]], steps: list[dict[str, Any]], roots: list[str] | None = None) -> None:
    label = f"{script['by']}: {script['path'] or '(текст)'}"
    if script.get("body") is None:
        steps.append(step("розбір команди", label, "ask", "вміст скрипта невідомий"))
        return
    body = strip_script(script["body"])
    body, scratch = ps_scratch_writes(body, roots or [])
    for path in scratch:
        steps.append(step("тимчасова тека", f"{script['by']} → {path}", "allow", "запис у тимчасову теку агента"))
    body, reads, unknown = ps_http_reads(body, active)
    steps.extend(reads)
    rule = best(rule for rule in active if rule.get("kind") == "script" and any(regex_matches(p, body) for p in lines(rule.get("pattern"))))
    if rule:
        steps.append(step("правило", label, rule["decision"], "скрипт", rule))
    else:
        steps.append(step("немає правила", label, "ask", "для скрипта немає правила"))
    if unknown and steps[-1]["decision"] == "ask":
        steps[-1]["http"] = unknown


def finish(steps: list[dict[str, Any]], tool: str, data: dict[str, Any], analysis: Analysis | None = None) -> dict[str, Any]:
    decision = max((item["decision"] for item in steps), key=lambda value: WEIGHT[value]) if steps else "ask"
    main = next((item for item in steps if item["decision"] == decision), None) or step("немає правила", tool, "ask", "")
    return {"decision": decision, "layer": main["layer"], "reason": main["reason"], "rule_id": main.get("rule_id"),
            "rule": main.get("rule"), "steps": steps, "analysis": analysis.view() if analysis else None,
            "suggest": suggest(steps, tool, data) if decision == "ask" else []}


TASK_SEGMENT = re.compile(r"^b?\d{4,}$", re.IGNORECASE)  # the number of a task in a folder name


def suggest(steps: list[dict[str, Any]], tool: str, data: dict[str, Any]) -> list[dict[str, Any]]:
    """Drafts of rules that would have allowed what a person is asked about (only commands, paths and tools)."""
    drafts: list[dict[str, Any]] = []
    hosts: list[dict[str, Any]] = []
    # 1.63.0: a read over HTTP - a permanent permission for this kind of operation on this resource (host + the first
    # part of the path, e.g. the contour /PROD_SKI_HIRE/), or on the whole host; first, before any other draft
    for item in steps:
        for read in item.get("http") or [] if item["decision"] == "ask" else []:
            host, path = url_parts(read["url"])
            if not host:
                continue
            first = next((part for part in path.split("/") if part), "")
            if first:
                drafts.append({"kind": "url", "tool": "", "pattern": f"GET {host}/{first}/**", "scope": "resource",
                               "title": f"Читання (GET) {host}/{first}/…"})
            hosts.append({"kind": "url", "tool": "", "pattern": f"GET {host}/**", "scope": "host", "title": f"Читання (GET) з усього {host}"})
    drafts += hosts  # the whole host - after the resources
    for item in steps:
        mcp_rule = item["layer"] == "правило" and tool.startswith("mcp__") and item["subject"] == tool  # 1.66.0
        if item["decision"] != "ask" or (item["layer"] != "немає правила" and not mcp_rule):
            continue
        subject = item["subject"]
        if "→" in subject:
            path = subject.split("→", 1)[1].strip()
            folder = path.rsplit("/", 1)[0] if "/" in path else path
            # 1.45.0 (вимога користувача 30.11): a folder of a task (…/Task/26089, …/Temp/b26089) - first the rule for all tasks
            common = "/".join("*" if TASK_SEGMENT.match(part) else part for part in folder.split("/"))
            if common != folder:
                drafts.append({"kind": "path", "tool": "", "pattern": f"{common}/**", "title": f"Запис у {common} (усі задачі)"})
            drafts.append({"kind": "path", "tool": "", "pattern": f"{folder}/**", "title": f"Запис у {folder}"})
        elif tool in SHELL_TOOLS and ":" not in (subject.split() or [""])[0]:  # 1.28.0: a URL in the arguments is fine
            words = subject.split()
            prefix = " ".join(words[:2]) if words and words[0] in MULTI_WORD and len(words) > 1 and not words[1].startswith("-") else (words[0] if words else "")
            if prefix:
                drafts.append({"kind": "command", "tool": "^Bash$", "pattern": prefix, "title": f"Команда {prefix}"})
        elif tool not in SHELL_TOOLS and tool not in POWERSHELL_TOOLS and tool not in FILE_TOOLS:
            group = tool_group(tool)
            if group:
                drafts.append({"kind": "tool", "tool": group["tool"], "pattern": "", "title": group["title"], "scope": "group"})
            elif mcp_rule:  # 1.66.0: EDT_NEVER asked by its rule - no permanent permission is offered
                continue
            kind = mcp_kind(tool)
            if kind:
                drafts.append({"kind": "tool", "tool": kind["tool"], "pattern": "", "title": kind["title"], "scope": "group"})
            drafts.append({"kind": "tool", "tool": f"^{re.escape(tool)}$", "pattern": "", "title": f"Інструмент {tool}", "scope": "tool"})
            server = re.match(r"^(mcp__[^_]+(?:_[^_]+)*?__)", tool)
            if server and not tool.startswith(EDT):
                drafts.append({"kind": "tool", "tool": f"^{re.escape(server.group(1))}", "pattern": "", "scope": "server",
                               "title": f"Усі інструменти MCP {server.group(1)[5:-2]}"})
    unique: dict[str, dict[str, Any]] = {}
    for draft in drafts:
        unique.setdefault(draft["kind"] + draft["pattern"] + draft["tool"], {**draft, "decision": "allow", "priority": 100})  # > edt-danger (60)
    return list(unique.values())


# ------------------------------------------------------------------ groups of tools (1.19.0)

EDT = "mcp__edt__"
EDT_CHANGE = ("create_metadata", "modify_metadata", "write_module_source", "clone_metadata_object", "sort_metadata",
              "adopt_metadata_object", "apply_quick_fix", "dcs", "generate_translation_strings", "revalidate_objects",
              "resync_to_disk", "project_checks", "build_external_objects", "open_editor", "export_common_picture")
EDT_DEBUG = ("set_breakpoint", "remove_breakpoint", "set_error_breakpoint", "list_breakpoints", "debug_status", "debug_pause",
             "wait_for_break", "step", "resume", "get_variables", "evaluate_expression", "start_profiling", "stop_profiling",
             "get_profiling_results", "run_yaxunit_tests", "debug_yaxunit_tests")
EDT_DANGER = ("update_database", "delete_metadata", "rename_metadata_object", "delete_project", "clean_project", "delete_infobase",
              "create_infobase", "create_project", "switch_git_branch", "create_git_branch", "set_branch_infobase",
              "import_configuration_from_xml", "import_project_from_file", "translate_configuration", "set_infobase_credentials",
              "launch", "terminate_launch", "set_variable", "infobase_sessions", "infobase_extensions", "create_launch_config",
              "delete_launch_config", "cancel_job", "edt_dialog", "export_configuration_to_file", "export_configuration_to_xml")


def tools_regex(prefix: str, names: Iterable[str]) -> str:
    return f"^{re.escape(prefix)}({'|'.join(names)})$"


# the column of a rule's tool holds 400 characters: the dangerous EDT tools by their prefixes (tests check it covers EDT_DANGER)
EDT_DANGER_TOOL = (r"^mcp__edt__(update_database|delete_\w+|rename_metadata_object|clean_project|create_(infobase|project|git_branch|launch_config)"
                   r"|switch_git_branch|set_(branch_infobase|infobase_credentials|variable)|import_\w+|translate_configuration|launch"
                   r"|terminate_launch|infobase_\w+|cancel_job|edt_dialog|export_configuration_\w+)$")


# 1.66.0 (вимога користувача 02.12: «дозволи для MCP за типом на всі чати, на запит, на задачу»): the dangerous EDT calls
# that stay a separate decision of a person each time - no group rule, no grant for a request or a task (директиви DEV:
# оновлення бази, видалення, перейменування - лише на явне прохання; гілки - лише main). The rest of EDT_DANGER has kinds.
EDT_NEVER = ("update_database", "delete_metadata", "delete_project", "delete_infobase", "clean_project", "rename_metadata_object",
             "create_git_branch", "switch_git_branch", "set_branch_infobase", "set_infobase_credentials",
             # директиви: конфігурацію не вивантажувати в XML і не завантажувати в базу обхідними шляхами
             "export_configuration_to_xml", "import_configuration_from_xml")
EDT_SESSION = ("launch", "terminate_launch", "create_launch_config", "delete_launch_config", "set_variable", "infobase_sessions",
               "infobase_extensions", "cancel_job", "edt_dialog")
EDT_TRANSFER = ("export_configuration_to_file", "import_project_from_file", "translate_configuration", "create_infobase", "create_project")

TOOL_GROUPS: list[dict[str, Any]] = [
    {"key": "edt-change", "title": "EDT: зміна конфігурації (метадані, модулі BSL, форми, СКД)", "tool": tools_regex(EDT, EDT_CHANGE)},
    {"key": "edt-debug", "title": "EDT: налагодження й тести (точки зупину, кроки, YAxUnit)", "tool": tools_regex(EDT, EDT_DEBUG)},
    {"key": "edt-read", "title": "EDT: лише читання", "tool": r"^mcp__edt__(get_|list_|read_|search_|find_|go_to_|validate_)"},
    {"key": "edt-session", "title": "EDT: запуск клієнта, сеанси й розширення бази, діалоги EDT, скасування завдань", "tool": tools_regex(EDT, EDT_SESSION)},
    {"key": "edt-transfer", "title": "EDT: вивантаження .cf, імпорт проєкту, переклад, створення бази чи проєкту", "tool": tools_regex(EDT, EDT_TRANSFER)},
]

# 1.66.0: the kind of a call of any other MCP server - by the verb in the name of its tool (task_time_list - reading,
# task_time_add - writing); a tool without such a verb (bitrix24_call) has no kind, only «this tool» / «the whole server»
MCP_READ = ("get", "list", "find", "search", "read", "status", "query", "show", "lookup", "describe", "fetch", "check")
MCP_WRITE = ("add", "set", "update", "create", "delete", "remove", "complete", "send", "post", "upload", "write", "edit", "move",
             "rename", "start", "stop", "close", "approve", "assign", "file")


def mcp_kind(tool: str) -> dict[str, Any] | None:
    found = re.match(r"^(mcp__.+?__)(\w+)$", tool)
    if not found or tool.startswith(EDT):
        return None
    server, words = found.group(1), found.group(2).lower().split("_")
    name = server[5:-2]
    if any(word in MCP_WRITE for word in words):
        return {"tool": rf"^{re.escape(server)}(\w+_)?({'|'.join(MCP_WRITE)})(_\w+)?$", "title": f"MCP {name}: запис і зміни (add, set, update, delete, …)"}
    if any(word in MCP_READ for word in words):
        # a tool with a verb of writing anywhere in its name is not reading (task_list_delete)
        return {"tool": rf"^{re.escape(server)}(?!(\w+_)?({'|'.join(MCP_WRITE)})(_|$))(\w+_)?({'|'.join(MCP_READ)})(_\w+)?$",
                "title": f"MCP {name}: читання (get, list, find, …)"}
    return None


def never_granted(tool: str) -> bool:
    """1.66.0: a call each time decided by a person alone (EDT_NEVER) - besides the questions and the plan of the agent."""
    return tool in PERSON_ONLY or (tool.startswith(EDT) and tool[len(EDT):] in EDT_NEVER)


def grant_covers(tool: str) -> bool:
    """1.63.0: what «Дозволити все в цьому запиті / для задачі» lets through without a person: every call the engine asks
    about, except the questions and the plan of the agent and the dangerous EDT calls (оновлення бази, видалення,
    перейменування - директиви DEV: лише на явне прохання людини, кожен окремо). Denials stay denials."""
    # 1.66.0: the dangerous EDT calls of a kind (запуск, сеанси, діалоги, вивантаження) are covered too; only EDT_NEVER is not
    return not never_granted(tool)


def tool_group(tool: str) -> dict[str, Any] | None:
    """The kind of operation a tool belongs to; the calls of EDT_NEVER have none - each of them is decided on its own."""
    if never_granted(tool):
        return None
    return next((group for group in TOOL_GROUPS if re.search(group["tool"], tool)), None)


# ------------------------------------------------------------------ default rules

WRITE_MARKERS = "\n".join([
    r"\b(Set-Content|Add-Content|Out-File|Clear-Content|Remove-Item|Move-Item|Rename-Item|Copy-Item|New-Item|Set-ItemProperty|Remove-ItemProperty|Tee-Object)\b",
    r"\b(Start-Process|Stop-Process|Stop-Service|Start-Service|Restart-Service|Set-Service|Register-ScheduledTask|Unregister-ScheduledTask|Start-ScheduledTask)\b",
    r"\b(Invoke-Expression|iex|Invoke-Command|Start-Job|Add-Type)\b",
    r"\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget)\b",
    r"\b(taskkill|schtasks|net\s+(use|stop|start|user)|reg\s+(add|delete)|sc(\.exe)?\s+(stop|start|config|delete)|icacls|takeown)\b",
    r"\bSet-Ski(Prop|Dyn)\b(?!\s+\$\w+\s+['\"](Text|Текст)['\"])",  # 1.28.0: the text of a query is not a change
    r"(Записать|Удалить|Провести|ОтменаПроведения|УстановитьПометкуУдаления|ЗаписатьИзменения|ВыполнитьОбновление|ОбменДанными|Заблокировать)",
    r"['\"](Write|Delete|SetDeletionMark|Post|Lock)['\"]",
    r"\.(Write|Delete|SetDeletionMark)\s*\(",
    r"\[(System\.)?IO\.(File|Directory)\]::(Write|Append|Delete|Move|Copy|Create|Replace)",
    r"(?<![2*\w=-])>>?(?![=>])(?!\s*\$null)(?!&)",  # 1.28.0: «->», «=>», «>=» in a text are not a redirection
])

SEEDS: list[dict[str, Any]] = [
    {"seed_key": "shell-read", "title": "Читання файлів і тексту", "kind": "command", "tool": "^Bash$", "decision": "allow", "priority": 10,
     "pattern": "\n".join(["cd", "pwd", "ls", "dir", "cat", "head", "tail", "wc", "grep", "egrep", "fgrep", "rg", "sort", "uniq", "cut", "tr",
                           "diff", "cmp", "echo", "printf", "sed -n", "jq", "file", "stat", "du", "df", "which", "whoami", "hostname", "date",
                           "basename", "dirname", "realpath", "readlink", "cygpath", "iconv", "xxd", "od", "hexdump", "tree", "true",
                           "test", "nl", "column", "comm", "md5sum", "sha256sum", "find", "less", "more", "type", "env", "printenv", "mkdir"]),
     "note": "Команди без змін системи. Запис (перенаправлення, mkdir) перевіряється окремо: лише в тимчасову теку агента.",
     "tests": {"match": ["cat a.txt", "grep -rn x .", "sed -n 1,5p f"], "not_match": ["sed -i s/a/b/ f", "rm x"]}},
    {"seed_key": "shell-find-exec", "title": "find з -exec / -delete", "kind": "regex", "tool": "^Bash$", "decision": "ask", "priority": 50,
     "pattern": r"\bfind\b[^\n|;&]*\s-(exec|execdir|delete|ok)\b", "tests": {"match": ["find . -name x -delete"], "not_match": ["find . -name x"]}},
    {"seed_key": "git-read", "title": "Git: лише читання", "kind": "command", "tool": "^Bash$", "decision": "allow", "priority": 10,
     "pattern": "\n".join(["git status", "git log", "git diff", "git show", "git blame", "git rev-parse", "git ls-files", "git ls-remote",
                           "git branch --list", "git branch -a", "git branch -v", "git remote -v", "git config --get", "git describe", "git shortlog", "git grep"]),
     "tests": {"match": ["git log --oneline -5"], "not_match": ["git commit -m x", "git branch new"]}},
    {"seed_key": "powershell-run", "title": "PowerShell: запуск скрипта (вирішує його текст)", "kind": "command", "tool": "^Bash$",
     "decision": "allow", "priority": 10, "pattern": "powershell\npwsh",
     "note": "Сама команда запуску дозволена; рішення ухвалює правило виду «скрипт» за текстом скрипта."},
    {"seed_key": "script-write", "title": "Скрипт змінює систему чи дані 1С", "kind": "script", "tool": "", "decision": "ask", "priority": 50,
     "pattern": WRITE_MARKERS,
     "note": "Ознаки запису: зміна файлів, служб, процесів, мережеві виклики, запис об'єктів 1С через COM. Тексти запитів у here-string не перевіряються (мова запитів 1С лише читає).",
     "tests": {"match": ["$o.Записать()", "Remove-Item x", "'a' | Out-File f", "Invoke-Ski $o 'Write'", "dir > x.txt"],
               "not_match": ["$r = Read-SkiQuery $q @('A')", "Write-Host 'ok' 2>&1", "$x | Out-Null", "Set-SkiProp $qv 'Text' 'ВЫБРАТЬ 1'",
                             "$_.A + ' -> ' + $_.B", "if ($n -ge 2) { 'a => b' }"]}},
    {"seed_key": "script-read", "title": "Скрипт без ознак запису (лише читання)", "kind": "script", "tool": "", "decision": "allow", "priority": 1,
     "pattern": r"[\s\S]", "note": "Діє, лише коли не спрацювало правило з вищим пріоритетом (ознаки запису)."},
    {"seed_key": "tools-read", "title": "Читальні інструменти", "kind": "tool", "decision": "allow", "priority": 10, "pattern": "",
     "tool": r"^(Read|Glob|Grep|LS|TodoWrite|WebSearch|WebFetch|Task.*|Agent|Skill|ToolSearch|BashOutput|NotebookRead)$"},
    {"seed_key": "edt-read", "title": "EDT: лише читання", "kind": "tool", "decision": "allow", "priority": 10, "pattern": "",
     "tool": r"^mcp__edt__(get_|list_|read_|search_|find_|go_to_|validate_)"},
    {"seed_key": "edt-change", "title": "EDT: зміна конфігурації (метадані, модулі BSL, форми, СКД)", "kind": "tool", "decision": "allow",
     "priority": 20, "pattern": "", "contour": "dev", "tool": tools_regex(EDT, EDT_CHANGE),
     "note": "Дозвіл на вид операції, а не на об'єкт: агент DEV змінює конфігурацію в EDT без питання. Оновлення бази, видалення й перейменування - окреме правило (питання)."},
    {"seed_key": "edt-debug", "title": "EDT: налагодження й тести (точки зупину, кроки, YAxUnit)", "kind": "tool", "decision": "allow",
     "priority": 20, "pattern": "", "contour": "dev", "tool": tools_regex(EDT, EDT_DEBUG)},
    {"seed_key": "edt-danger", "title": "EDT: оновлення бази, видалення, перейменування, гілки - питати", "kind": "tool", "decision": "ask",
     "priority": 60, "pattern": "", "tool": EDT_DANGER_TOOL,
     "note": "Директиви DEV: update_database, delete_metadata, rename_metadata_object, clean/delete_project - лише на явне прохання людини."},
]

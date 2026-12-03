"""Permission engine of the agents plugin (Aftertime 1.16.0): shell analysis and decisions by the default rules."""

from app.plugins.builtin.agents import policy

TEMP = r"C:\Users\Agent\AppData\Local\Temp"
DEV = {"contour": "dev", "access": "write", "deny": ["git\\s+push", "ManageCfgSupport"], "disallowed_tools": []}


def decide(command, tool="Bash", files=None, rules=None, cwd=r"D:\DEV2"):
    data = {"command": command} if tool in ("Bash", "PowerShell") else command
    return policy.decide(tool, data, "dev", "write", rules if rules is not None else policy.SEEDS, profile=DEV, scratch=[TEMP], cwd=cwd, files=files)


def test_default_rules_check_their_own_examples():
    for seed in policy.SEEDS:
        assert policy.validate_rule(seed) == [], seed["seed_key"]


def test_read_commands_are_allowed_and_unknown_asked():
    assert decide("cat a.txt | grep x | head -5")["decision"] == "allow"
    assert decide("git log --oneline -5 && git status")["decision"] == "allow"
    asked = decide("ls; make build")
    assert asked["decision"] == "ask" and asked["reason"] == "для команди «make» немає правила"
    assert asked["suggest"] == [{"kind": "command", "tool": "^Bash$", "pattern": "make", "title": "Команда make", "decision": "allow", "priority": 100}]
    assert decide("git commit -m x")["suggest"][0]["pattern"] == "git commit"
    assert decide("find . -name x -delete")["decision"] == "ask"
    assert decide("sed -i s/a/b/ f")["decision"] == "ask"


def test_hard_denial_wins():
    result = decide("cat a; git push origin main")
    assert result["decision"] == "deny" and result["layer"] == "заборона контуру"


def test_opaque_commands_go_to_a_person():
    for command in ("echo `whoami`", "eval \"ls\"", "bash -c 'rm -rf x'", "for f in *; do rm $f; done", "(cd x; rm y)",
                    "python -c 'import subprocess'", "cat <(ls)", "powershell -EncodedCommand AAA", "xargs rm < list",
                    "diff >(sort a) b", 'echo "`whoami`"'):
        assert decide(command)["decision"] == "ask", command


def test_brackets_inside_quotes_are_a_pattern_not_process_substitution():
    # session #26089 (29.11): a read-only grep of the EDT sources went to a person because of "<name>(...)"
    command = ('cd /d/DEV2/EDT/CORE_DEV/src; grep -n -E "<name>(Рост|Вес)</name>" -A8 Catalogs/Контрагенты/Контрагенты.mdo '
               "| grep -E \"name>|<types>\"; sed -n '/<tabularSections>/,$p' a.mdo | tr -d ' ' | tr '\\n' ' '; echo")
    assert decide(command)["decision"] == "allow", decide(command)["reason"]
    assert decide("grep 'x`y' a")["decision"] == "allow"


def test_writes_only_into_the_scratch_folder():
    assert decide(f"echo x > '{TEMP}\\a.txt'")["decision"] == "allow"
    assert decide(f"echo x > {TEMP}\\a.txt")["decision"] == "ask"  # unquoted, Bash drops the backslashes: C:Users...
    assert decide("cd /c/Users/Agent/AppData/Local/Temp/b1 && echo x > a.txt")["decision"] == "allow"
    outside = decide("echo x > D:/DEV2/CLAUDE.md")
    assert outside["decision"] == "ask" and outside["suggest"][0]["kind"] == "path"
    assert decide("D=/c/x; echo x > $UNKNOWN/a")["decision"] == "ask"
    assert decide("mkdir -p D:/DEV2/new")["decision"] == "ask"
    assert decide("ls 2>&1 >/dev/null")["decision"] == "allow"


SCRIPT_CALL = ("cd /c/Users/Agent/AppData/Local/Temp/b26089; cat > probe.ps1 <<'EOF'\n{body}\nEOF\n"
               "printf '\\xEF\\xBB\\xBF' | cat - probe.ps1 > p.ps1; /c/Windows/SysWOW64/WindowsPowerShell/v1.0/powershell.exe "
               "-NoProfile -ExecutionPolicy Bypass -File \"$(cygpath -w p.ps1)\" 2>&1 | head -90")
READ = ". 'D:\\DEV2\\E2E\\vanessa\\lib\\SkiCom.ps1'\n$db = Open-SkiDb\ntry {\n$q = @\"\nВЫБРАТЬ О.Ссылка КАК Ссылка\nУДАЛИТЬ > Записать\n\"@\n" \
       "Read-SkiQuery $q @('Ссылка') | ForEach-Object { $_.Ссылка }\n} finally { Close-SkiDb $db }  # Записать() у коментарі"


def test_a_script_written_and_run_is_decided_by_its_text():
    result = decide(SCRIPT_CALL.format(body=READ))
    assert result["decision"] == "allow", result["steps"]
    assert result["analysis"]["scripts"] == ["c:/users/agent/appdata/local/temp/b26089/p.ps1"]
    for marker in ("$o.Записать()", "Remove-Item D:\\x", "Set-SkiProp $o 'Имя' 'x'", "'x' | Out-File D:\\a.txt", "Get-ChildItem > D:\\l.txt",
                   "Invoke-Ski $o 'Write'", "Stop-Service Apache2.4-SKI", "iex $text", "Invoke-RestMethod -Method Post http://x"):
        assert decide(SCRIPT_CALL.format(body=marker))["decision"] == "ask", marker


def test_a_script_that_exists_is_read_from_the_runner():
    command = "cd /c/Users/Agent/AppData/Local/Temp/b1; powershell -File probe.ps1"
    assert decide(command)["reason"] == "вміст скрипта невідомий"
    files = {r"C:\Users\Agent\AppData\Local\Temp\b1\probe.ps1": "\ufeffRead-SkiQuery 'x' @('a')"}
    assert decide(command, files=files)["decision"] == "allow"
    assert decide("powershell -Command 'Get-ChildItem C:\'")["decision"] == "allow"


def test_other_tools_and_rule_priorities():
    assert decide({"file_path": "x"}, tool="Read")["decision"] == "allow"
    assert decide({}, tool="mcp__edt__get_project_errors")["decision"] == "allow"
    unknown = decide({}, tool="mcp__other__do_it")
    assert unknown["decision"] == "ask" and unknown["suggest"][0]["tool"] == "^mcp__other__do_it$"
    assert unknown["suggest"][1]["tool"] == "^mcp__other__" and unknown["suggest"][1]["scope"] == "server"
    assert decide({"file_path": TEMP + r"\n.txt"}, tool="Write")["decision"] == "allow"
    assert decide({"file_path": r"D:\DEV2\CLAUDE.md"}, tool="Edit")["decision"] == "ask"
    assert decide({"plan": "1"}, tool="ExitPlanMode")["decision"] == "ask"
    rules = policy.SEEDS + [{"id": "r1", "title": "make", "kind": "command", "tool": "^Bash$", "pattern": "make", "decision": "allow", "priority": 100},
                            {"id": "r2", "title": "make deploy", "kind": "command", "tool": "^Bash$", "pattern": "make deploy", "decision": "deny", "priority": 100},
                            {"id": "r3", "title": "test only", "kind": "command", "tool": "^Bash$", "pattern": "rm", "decision": "allow", "priority": 100, "contour": "test"},
                            {"id": "r4", "title": "edit docs", "kind": "path", "tool": "", "pattern": "d:/dev2/docs/**", "decision": "allow", "priority": 100}]
    assert decide("make build", rules=rules)["rule_id"] == "r1"
    assert decide("make deploy", rules=rules)["decision"] == "deny"  # same priority: the stricter wins
    assert decide("rm x", rules=rules)["decision"] == "ask"  # the rule is for another contour
    assert decide({"file_path": r"D:\DEV2\DOCS\a.md"}, tool="Edit", rules=rules)["decision"] == "allow"


def test_rule_validation():
    assert policy.validate_rule({"kind": "regex", "tool": "^Bash$", "pattern": "x", "decision": "allow"})[0].startswith("Правило regex")
    assert "Не регулярний вираз" in policy.validate_rule({"kind": "tool", "tool": "(", "pattern": "", "decision": "allow"})[0]
    assert policy.validate_rule({"kind": "command", "pattern": "git log", "decision": "allow", "tests": {"not_match": ["git log -1"]}})


def test_inline_python_that_only_reads_is_allowed():
    # session #26089 (29.11): the agent reads its saved tool results with python -I -c
    read = ("cd \"/c/Users/x/.claude/projects/p/tool-results\"; python -I -c \"\nimport json,sys\n"
            "d=json.load(open('t.json',encoding='utf-8'))\nt=d[0]['text']\nimport re\ni=t.find('## K'); print(t[i:i+14000])\n\"")
    result = decide(read)
    assert result["decision"] == "allow", result["reason"]
    assert decide("python3 - <<'EOF'\nimport csv\nfor row in csv.reader(open('a.csv')): print(row)\nEOF")["decision"] == "allow"
    assert decide("python -c \"print('a b'.replace(' ', '_'))\"")["decision"] == "allow"
    for code in ("open('a','w').write('x')", "import os; os.remove('a')", "from os import remove; remove('a')",
                 "import subprocess; subprocess.run('x')", "import shutil", "from pathlib import Path; Path('a').unlink()",
                 "from pathlib import Path; Path('a').write_text('x')", "from pathlib import Path; Path('a').replace('b')",
                 "exec('x')", "getattr(__builtins__, 'open')", "import requests", "open('a', mode)", "Path('a').open('a')"):
        assert decide(f"python -c \"{code}\"")["decision"] == "ask", code
    assert decide("python script.py")["decision"] == "ask"


def test_task_folder_is_the_scratch_folder():
    from app.plugins.builtin.agents.logic import system_append, work_dir

    assert work_dir("D:/DEV2/Task/".replace("/", "\\"), {"task_id": 26089}) == r"D:\DEV2\Task\26089".replace("\\\\", "\\")
    assert work_dir(r"D:\DEV2\Task", {"id": "813fbd31-16a0"}) == "D:\\DEV2\\Task\\session-813fbd31"
    assert work_dir("", {"task_id": 1}) is None
    task = "D:\\DEV2\\Task\\26089"
    allowed = policy.decide("Bash", {"command": "cat > /d/DEV2/Task/26089/probe.ps1 <<'EOF'\nGet-Date\nEOF"}, "dev", "write", policy.SEEDS,
                            profile=DEV, scratch=[task], cwd=r"D:\DEV2")
    assert allowed["decision"] == "allow", allowed["reason"]
    assert decide("cat > /d/DEV2/Task/26089/probe.ps1 <<'EOF'\nGet-Date\nEOF")["decision"] == "ask"
    assert task in system_append({"task_id": 26089}, "DEV", {"contour": "dev", "access": "write"}, task)



def test_powershell_writes_into_the_task_folder_are_allowed():
    # session 813fbd31 (29.11): Out-File into the task folder through a variable went to a person
    task = r"D:\DEV2\Task\session-813fbd31"

    def ps(command):
        return policy.decide("PowerShell", {"command": command}, "dev", "write", policy.SEEDS, profile=DEV, scratch=[task], cwd=r"D:\DEV2")

    agent = (r"$f='D:\DEV2\EDT\CORE_DEV\src\Configuration\Configuration.mdo'; $t='D:\DEV2\Task\session-813fbd31'; "
             r"git -C D:\DEV2\EDT\CORE_DEV diff -- src/Configuration/Configuration.mdo | Out-File -Encoding utf8 " + '"$t\\cfg-diff-before.txt"; '
             r'Get-Content "$t\cfg-diff-before.txt"; "HASH " + (Get-FileHash $f).Hash; Select-String -Path $f -Pattern ' + "'<comment>'")
    assert ps(agent)["decision"] == "allow", ps(agent)["steps"]
    for command in (r"Set-Content -Path 'D:\DEV2\Task\session-813fbd31\a.txt' -Value 1",
                    r"Get-Date > D:\DEV2\Task\session-813fbd31\d.txt",
                    "New-Item -ItemType Directory -Force " + '"' + task + r'\x"'):
        assert ps(command)["decision"] == "allow", command
    for command in (r"'x' | Out-File D:\DEV2\CLAUDE.md", r"$t='D:\DEV2\Task\session-813fbd31'; Out-File " + '"$t\\..\\..\\CLAUDE.md"',
                    r'Out-File "$env:TEMP\a"', "Out-File $p", r"""$t='D:\DEV2\Task\session-813fbd31'; Out-File "$t\a"; Remove-Item D:\x""",
                    "Get-Date > relative.txt"):
        assert ps(command)["decision"] == "ask", command


def test_dotnet_write_into_the_task_folder_and_the_script_it_runs():
    """1.47.1 (вимога користувача 30.11, #26089 14:00): ``[IO.File]::WriteAllText($p, …)`` into the task folder asked a
    person every time; the script run by ``-File $p`` is decided by its text (the runner sends it)."""
    task = r"D:\DEV2\Task\26089"

    def ps(command, files=None):
        return policy.decide("PowerShell", {"command": command}, "dev", "write", policy.SEEDS, profile=DEV, scratch=[task],
                             cwd=r"D:\DEV2", files=files)

    agent = (r"$p='D:\DEV2\Task\26089\timing.ps1'; $s=[IO.File]::ReadAllText($p); "
             '$s=$s.Replace("@(Read-SkiQuery \'ВЫБРАТЬ ЕСТЬNULL","@(Read-SkiQueryP \'ВЫБРАТЬ ЕСТЬNULL"); '
             r"[IO.File]::WriteAllText($p,$s,[Text.UTF8Encoding]::new($true)); & C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe "
             r"-NoProfile -ExecutionPolicy Bypass -File $p 2>&1 | Select-Object -First 30")
    reading = ". 'D:\\DEV2\\E2E\\vanessa\\lib\\SkiCom.ps1'\n$db = Open-SkiDb\ntry { $d = Invoke-Ski $mod 'ДанныеОстатков' @($hall) } finally { Close-SkiDb $db }"
    allowed = ps(agent, {task + r"\timing.ps1": reading})
    assert allowed["decision"] == "allow", allowed["steps"]
    assert any(item["layer"] == "тимчасова тека" for item in allowed["steps"])
    assert ps(agent, {task + r"\timing.ps1": reading + "\n$o.Записать()"})["decision"] == "ask"  # the script writes 1С
    for command in (r"[IO.File]::WriteAllText('D:\DEV2\CLAUDE.md', 'x')", r"[System.IO.File]::AppendAllText($q, 'x')",
                    r"$p='D:\DEV2\Task\26089\..\..\x.txt'; [IO.File]::WriteAllText($p, 'x')"):
        assert ps(command)["decision"] == "ask", command
    assert ps(r"[System.IO.File]::AppendAllLines('D:\DEV2\Task\26089\log.txt', $lines)")["decision"] == "allow"


def test_edt_is_allowed_by_kind_of_operation_not_by_object():
    # session #26089 (29.11): create_metadata, modify_metadata, write_module_source - each asked a person separately
    for tool in ("mcp__edt__create_metadata", "mcp__edt__modify_metadata", "mcp__edt__write_module_source", "mcp__edt__set_breakpoint"):
        result = decide({"fqn": "CommonModule.X"}, tool=tool)
        assert result["decision"] == "allow", (tool, result["reason"])
    for tool in ("mcp__edt__update_database", "mcp__edt__delete_metadata", "mcp__edt__rename_metadata_object", "mcp__edt__switch_git_branch"):
        assert decide({}, tool=tool)["decision"] == "ask", tool
    test = policy.decide("mcp__edt__write_module_source", {}, "test", "read", policy.SEEDS, profile={"contour": "test"}, scratch=[], cwd=None)
    assert test["decision"] == "ask"  # the EDT change rule is for the DEV contour only
    group = test["suggest"][0]
    assert group["scope"] == "group" and group["title"].startswith("EDT: зміна конфігурації")
    assert test["suggest"][1]["tool"] == "^mcp__edt__write_module_source$"
    assert policy.tool_group("mcp__edt__update_database") is None


def test_loops_and_conditions_are_decided_by_the_commands_inside():
    # session #26089 (29.11): a read-only grep in a for loop went to a person as «керування потоком (for)»
    read = ('cd /d/DEV2/EDT/CORE_DEV/src; for f in Catalogs/A/A.mdo Catalogs/B/B.mdo; do echo "== $f"; grep -n -E "<name>(X|Y)</name>" "$f" | head -5; done')
    assert decide(read)["decision"] == "allow", decide(read)["steps"]
    assert decide("if [ -f a.txt ]; then cat a.txt; else echo none; fi")["decision"] == "allow"
    assert decide("while true; do ls; done")["decision"] == "allow"
    assert decide("for f in *; do rm $f; done")["decision"] == "ask"
    assert decide("for f in a b; do echo x > $f; done")["decision"] == "ask"
    assert decide("for f in a; do cat $f; done > D:/DEV2/out.txt")["decision"] == "ask"
    assert decide("case x in a) ls;; esac")["decision"] == "ask"


def test_default_rules_fit_their_columns_and_cover_the_dangerous_edt_tools():
    import re

    for seed in policy.SEEDS:
        assert len(seed.get("tool") or "") <= 400 and len(seed.get("title") or "") <= 200, seed["seed_key"]
    for name in policy.EDT_DANGER:
        assert re.search(policy.EDT_DANGER_TOOL, policy.EDT + name), name
    for name in policy.EDT_CHANGE + policy.EDT_DEBUG:
        assert not re.search(policy.EDT_DANGER_TOOL, policy.EDT + name), name


def test_reading_the_aftertime_api_is_allowed_and_writes_are_asked():
    """1.28.0: the commands of session #26089 (30.11) - curl GET to the own API needs no person; a person is asked for
    sending data, another host, a file outside the temp folder; the draft of a rule is offered for a URL command too."""
    listed = decide('curl -s -m 10 "http://127.0.0.1:8000/api/v1/plugins/mockups/forms?task_id=26089" | python -I -c "import sys,json; d=json.load(sys.stdin); print(json.dumps(d)[:3000])"')
    assert listed["decision"] == "allow" and any(item["layer"] == "API Aftertime" for item in listed["steps"])
    saved = decide('curl -s -m 10 "http://127.0.0.1:8000/api/v1/plugins/mockups/forms/m-7f2cb65f89/agent.md" -o "C:\\Users\\Agent\\AppData\\Local\\Temp\\b26089\\agent.md"; wc -c "C:\\Users\\Agent\\AppData\\Local\\Temp\\b26089\\agent.md"')
    assert saved["decision"] == "allow", saved["steps"]
    outside = decide('curl -s http://localhost:8000/api/v1/x -o D:\\DEV2\\x.json')
    assert outside["decision"] == "ask" and outside["layer"] == "немає правила"
    for command in ('curl -s -X POST http://127.0.0.1:8000/api/v1/plugins/mockups/forms/k/compile',
                    'curl -s -d "{}" http://127.0.0.1:8000/api/v1/plugins/mockups/forms',
                    'curl -sX DELETE http://127.0.0.1:8000/api/v1/x', 'curl --data-raw x http://localhost:8000/api/v1/x',
                    'curl -s https://example.com/api/', 'curl -s http://127.0.0.1:8001/api/v1/x'):
        answer = decide(command)
        assert answer["decision"] == "ask", command
        assert any(draft["pattern"] == "curl" for draft in answer["suggest"]), (command, answer["suggest"])


def test_posix_tmp_of_git_bash_is_the_temp_folder():
    """1.28.0: ``git show … > /tmp/x`` from D:\DEV2\EDT\CORE_DEV (session #26089) - /tmp is the TEMP (the task folder), not
    a folder «tmp» of the current one; no rule «Запис у …/core_dev/tmp» is offered any more."""
    answer = decide('cd /d/DEV2/EDT/CORE_DEV; git show HEAD:src/x.bsl > /tmp/head_vyd.bsl; head -5 /tmp/head_vyd.bsl', cwd=r"D:\DEV2")
    assert answer["decision"] == "allow", answer["steps"]
    assert any(item["layer"] == "тимчасова тека" and "core_dev/tmp" not in item["subject"] for item in answer["steps"])
    assert policy.posix_temp("/tmp", [TEMP]) == policy.norm_path(TEMP) and policy.posix_temp("/etc/x", [TEMP]) is None


def test_python_writes_by_a_name_of_one_literal():
    """1.45.0 (вимога користувача 30.11, сесія #26089 12:36): ``p='podbor-check.ps1'`` … ``open(p,'w')`` in the task folder
    is a write like ``open('podbor-check.ps1','w')`` - decided by the path, not asked as «open для запису»."""
    temp = TEMP.replace("\\", "/")
    code = "p='podbor-check.ps1'\ns=open(p,encoding='utf-8').read()\ns=s.replace('a','b')\nopen(p,'w',encoding='utf-8').write(s)"
    made = decide(f"cd {temp}/26089 && python - <<'EOF'\n{code}\nEOF")
    assert made["decision"] == "allow", made["steps"]
    assert any(item["layer"] == "тимчасова тека" and "podbor-check.ps1" in item["subject"] for item in made["steps"])
    # a name given twice, changed, or a parameter is not known: a person decides
    for code in ("p='a.txt'\np='b.txt'\nopen(p,'w')", "p='a.txt'\np+='x'\nopen(p,'w')", "def f(p='a.txt'):\n    open(p,'w')",
                 "for p in ['a.txt']:\n    open(p,'w')"):
        answer = decide(f"cd {temp}/26089 && python - <<'EOF'\n{code}\nEOF")
        assert answer["decision"] == "ask" and "open для запису" in answer["reason"], (code, answer["steps"])
    outside = decide("cd /d/DEV2/EDT && python - <<'EOF'\np='x.bsl'\nopen(p,'w').write('x')\nEOF")
    assert outside["decision"] == "ask" and "open для запису" not in outside["reason"], outside["steps"]


def test_path_rule_of_a_task_folder_is_for_all_tasks():
    """1.45.0 (вимога користувача 30.11): a rule is offered for every task first, not for the folder of one task."""
    answer = decide("touch /d/Work/Task/26089/x.txt")
    patterns = [draft["pattern"] for draft in answer["suggest"] if draft["kind"] == "path"]
    assert patterns == ["d:/work/task/*/**", "d:/work/task/26089/**"], answer["suggest"]
    plain = decide("touch /d/Work/x/y.txt")["suggest"]
    assert [draft["pattern"] for draft in plain if draft["kind"] == "path"] == ["d:/work/x/**"], plain


def test_fewer_questions_for_reading_work_of_session_26089():
    """1.28.0: the questions of 30.11 that changed nothing are decided by the engine; real changes still go to a person."""
    temp = TEMP.replace("\\", "/")
    # python writes a file it prepares in the temp folder - a write like any other
    made = decide("cd " + temp + "/b26089; python -I - <<'EOF'\nimport re\nsrc=open(r'D:/DEV2/x.bsl',encoding='utf-8-sig').read()\nopen('batch.txt','w',encoding='utf-8-sig').write(src)\nEOF")
    assert made["decision"] == "allow", made["steps"]
    outside = decide("python -I -c \"open(r'D:/DEV2/EDT/x.bsl','w').write('x')\"")
    assert outside["decision"] == "ask"
    unknown = decide("python -I -c \"import sys; open(sys.argv[1],'w').write('x')\" a.txt")
    assert unknown["decision"] == "ask" and "open для запису" in unknown["reason"]
    # arithmetic of numbers is a number
    sliced = decide('F=Form.form; n=$(grep -n "<name>A</name>" "$F" | head -1 | cut -d: -f1); sed -n "$((n-2)),$((n+40))p" "$F"')
    assert sliced["decision"] == "allow", sliced["steps"]
    assert decide('echo $(( $(cat x) ))')["decision"] == "ask"
    # the text of a 1C query set through COM is not a change of data; a write through COM still asks
    query = "Set-SkiProp $qv 'Text' 'ВЫБРАТЬ 1'\n$r = Invoke-SkiDyn $qv 'Execute'"
    assert decide(query, tool="PowerShell")["decision"] == "allow"
    assert decide("Set-SkiProp $o 'Наименование' 'x'\n$o.Записать()", tool="PowerShell")["decision"] == "ask"
    assert decide("Set-SkiProp $o 'Комментарий' 'x'", tool="PowerShell")["decision"] == "ask"



# ------------------------------------------------------------------ 1.63.0: a resource read over HTTP, grants

PROD_READ = ('curl.exe -s -m 20 "http://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/hs/bukovel/test/version"; ""; '
             'curl.exe -s -m 20 "http://skihireapi.buk.bukovel.com/TEST_SKI_HIRE/hs/bukovel/test/version" 2>$null | Select-Object -First 1')
PROD_RULE = {"id": "u1", "title": "PROD", "kind": "url", "pattern": "GET skihireapi.buk.bukovel.com/PROD_SKI_HIRE/**", "decision": "allow",
             "priority": 100, "enabled": True, "contour": "*", "tool": ""}


def test_http_read_suggests_a_rule_for_the_resource_and_the_host():
    asked = decide(PROD_READ, tool="PowerShell")
    assert asked["decision"] == "ask"
    assert [draft["pattern"] for draft in asked["suggest"]] == [
        "GET skihireapi.buk.bukovel.com/PROD_SKI_HIRE/**", "GET skihireapi.buk.bukovel.com/TEST_SKI_HIRE/**", "GET skihireapi.buk.bukovel.com/**"]
    assert policy.validate_rule(PROD_RULE) == []
    assert policy.validate_rule({**PROD_RULE, "pattern": "https://x"}) != []


def test_url_rule_allows_only_its_resource_and_only_reads():
    rules = policy.SEEDS + [PROD_RULE]
    half = decide(PROD_READ, tool="PowerShell", rules=rules)  # TEST has no rule - the curl marker of the script still asks
    assert half["decision"] == "ask" and [d["pattern"] for d in half["suggest"]][0] == "GET skihireapi.buk.bukovel.com/TEST_SKI_HIRE/**"
    both = decide(PROD_READ, tool="PowerShell", rules=rules + [{**PROD_RULE, "id": "u2", "pattern": "GET skihireapi.buk.bukovel.com/TEST_SKI_HIRE/**"}])
    assert both["decision"] == "allow"
    assert decide("curl -s https://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/hs/x", rules=rules)["decision"] == "allow"
    assert decide('$r = Invoke-RestMethod -Uri "https://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/hs/x"; $r', tool="PowerShell", rules=rules)["decision"] == "allow"
    for command, tool in [("curl -X POST https://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/hs/x", "Bash"),
                          ("curl -s https://evil.example/?a=skihireapi.buk.bukovel.com/PROD_SKI_HIRE/x", "Bash"),
                          ("curl -s https://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/x -o C:/x.txt", "Bash"),
                          ('irm https://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/hs/x -Method Post -Body "{}"', "PowerShell"),
                          (r"curl.exe https://skihireapi.buk.bukovel.com/PROD_SKI_HIRE/x; Remove-Item C:\x", "PowerShell"),
                          ("curl.exe https://skihireapi.buk.bukovel.com/$p", "PowerShell")]:
        assert decide(command, tool=tool, rules=rules)["decision"] == "ask", command


def test_grant_covers_all_but_questions_plan_and_dangerous_edt():
    assert policy.grant_covers("PowerShell") and policy.grant_covers("Bash") and policy.grant_covers("mcp__edt__modify_metadata")
    assert not policy.grant_covers("AskUserQuestion") and not policy.grant_covers("ExitPlanMode")
    assert not policy.grant_covers("mcp__edt__update_database") and not policy.grant_covers("mcp__edt__delete_metadata")


def test_mcp_kinds_for_rules_and_grants():
    """1.66.0 (вимога користувача 02.12): MCP calls are allowed by kind for all chats, for a request or a task; only the
    EDT calls of EDT_NEVER stay a decision of a person each time."""
    dialog = decide({}, tool="mcp__edt__edt_dialog")
    assert dialog["decision"] == "ask" and "EDT: оновлення бази" in dialog["reason"]
    assert [draft.get("scope") for draft in dialog["suggest"]] == ["group", "tool"]
    assert decide({}, tool="mcp__edt__edt_dialog", rules=policy.SEEDS + [{**dialog["suggest"][0], "id": "k"}])["decision"] == "allow"
    assert policy.grant_covers("mcp__edt__edt_dialog") and policy.grant_covers("mcp__edt__launch")
    for name in ("update_database", "delete_metadata", "rename_metadata_object", "create_git_branch", "export_configuration_to_xml"):
        assert not policy.grant_covers(f"mcp__edt__{name}") and decide({}, tool=f"mcp__edt__{name}")["suggest"] == [], name
    read, write = policy.mcp_kind("mcp__bitrix24__task_time_list"), policy.mcp_kind("mcp__bitrix24__task_time_add")
    assert policy.re.search(read["tool"], "mcp__bitrix24__chat_messages_list") and not policy.re.search(read["tool"], "mcp__bitrix24__task_list_delete")
    assert policy.re.search(write["tool"], "mcp__bitrix24__task_complete") and not policy.re.search(write["tool"], "mcp__bitrix24__task_get")
    assert policy.mcp_kind("mcp__bitrix24__bitrix24_call") is None
    assert decide({}, tool="mcp__bitrix24__task_time_add")["suggest"][0]["title"].startswith("MCP bitrix24: запис")

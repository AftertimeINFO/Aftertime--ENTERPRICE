"""Plugin «Документація» (vault, Aftertime 1.11.0): Obsidian-like index of a markdown folder."""

import pytest
from fastapi import HTTPException

from app.plugins.builtin.vault.backend import Vault, split_frontmatter


@pytest.fixture()
def vault(tmp_path):
    (tmp_path / "Projects" / "Diia").mkdir(parents=True)
    (tmp_path / ".git").mkdir()
    (tmp_path / ".git" / "secret.md").write_text("# hidden", encoding="utf-8")
    (tmp_path / "Projects" / "Diia" / "ARCHITECTURE.md").write_text(
        "---\ntitle: Архітектура Дії\ntags: [diia]\n---\n# Інша назва\nСхема ![[c4.svg]] і [[Policy|політика]] #шлюз\n"
        "```\n[[not-a-link]] #notatag\n```\n[відносне](../../Policy.md#розділ) [зовні](https://example.com) [[Немає такого]]\n",
        encoding="utf-8")
    (tmp_path / "Projects" / "Diia" / "c4.svg").write_text("<svg/>", encoding="utf-8")
    (tmp_path / "Policy.md").write_text("# Політики\nДив. [[Projects/Diia/ARCHITECTURE]] про шлюз Дії.\n", encoding="utf-8")
    item = Vault(tmp_path, {".git", ".obsidian"}, 1024 * 1024)
    item.refresh()
    return item


def test_index_titles_tags_and_links(vault):
    assert set(vault.notes) == {"Projects/Diia/ARCHITECTURE.md", "Policy.md"}
    note = vault.notes["Projects/Diia/ARCHITECTURE.md"]
    assert note.title == "Архітектура Дії" and note.tags == ["diia", "шлюз"]
    kinds = {(link["target"], link["kind"], link.get("embed")) for link in note.links}
    assert ("Projects/Diia/c4.svg", "attachment", True) in kinds
    assert ("Policy.md", "note", False) in kinds
    assert ("https://example.com", "external", False) in kinds
    assert ("Немає такого", "missing", False) in kinds
    assert not any("not-a-link" in link["raw"] for link in note.links)    # code blocks are not parsed
    assert sum(1 for link in note.links if link["target"] == "Policy.md") == 2   # [[Policy]] and ../../Policy.md


def test_backlinks_graph_search(vault):
    assert [item["path"] for item in vault.backlinks("Policy.md")] == ["Projects/Diia/ARCHITECTURE.md"]
    graph = vault.graph()
    assert {node["id"] for node in graph["nodes"]} == {"Policy.md", "Projects/Diia/ARCHITECTURE.md"}
    assert {(edge["source"], edge["target"]) for edge in graph["edges"]} == {
        ("Projects/Diia/ARCHITECTURE.md", "Policy.md"), ("Policy.md", "Projects/Diia/ARCHITECTURE.md")}
    assert "Projects/Diia/c4.svg" not in {node["id"] for node in vault.graph("Policy.md", 1, attachments=True)["nodes"]}
    assert "Projects/Diia/c4.svg" in {node["id"] for node in vault.graph("Policy.md", 2, attachments=True)["nodes"]}
    hits = vault.search("шлюз дії")
    assert hits and hits[0]["path"] in vault.notes and "шлюз" in hits[0]["snippet"].lower()
    assert vault.search("   ") == []


def test_paths_stay_inside_vault(vault):
    assert vault.safe("Projects/Diia/c4.svg").name == "c4.svg"
    for bad in ("../outside.md", "/etc/passwd", ".git/secret.md", "Projects/../../x.md", "missing.md"):
        with pytest.raises(HTTPException):
            vault.safe(bad)


def test_refresh_sees_changes(vault):
    (vault.root / "New.md").write_text("# Нове\n[[Policy]]", encoding="utf-8")
    vault.refresh()
    assert "New.md" in vault.notes and len(vault.backlinks("Policy.md")) == 2


def test_frontmatter():
    assert split_frontmatter("---\na: 1\n---\ntext") == ({"a": 1}, "text")
    assert split_frontmatter("no front") == ({}, "no front")
    assert split_frontmatter("---\n: bad: [\n---\nx")[1] == "x"


def test_indexer_builds_in_background(tmp_path):
    import threading
    import time

    from app.plugins.builtin.vault.backend import Indexer

    (tmp_path / "A.md").write_text("# A\n[[B]]", encoding="utf-8")
    (tmp_path / "B.md").write_text("# B", encoding="utf-8")
    indexer = Indexer()
    key = (str(tmp_path), "", 1024)
    with pytest.raises(HTTPException) as first:
        indexer.get(key, set(), 120)
    assert first.value.status_code == 503                  # building: the view is told to wait
    for _ in range(100):
        if indexer.status()["ready"]:
            break
        time.sleep(0.05)
    item = indexer.get(key, set(), 120)
    assert set(item.notes) == {"A.md", "B.md"} and not indexer.status()["building"]
    missing = Indexer()
    with pytest.raises(HTTPException):
        missing.get((str(tmp_path / "nope"), "", 1024), set(), 120)
    for _ in range(100):
        if not missing.status()["building"]:
            break
        time.sleep(0.05)
    with pytest.raises(HTTPException) as gone:
        missing.get((str(tmp_path / "nope"), "", 1024), set(), 120)
    assert gone.value.status_code == 409 and "не знайдено" in str(gone.value.detail)
    assert threading.active_count() >= 1

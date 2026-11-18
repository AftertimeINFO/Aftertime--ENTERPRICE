"""Tree of test groups (env_ai_dev#36): every check runs in a transaction that is rolled back."""

import uuid

import pytest

from app.db import SessionLocal
from app.models import LabTest, LabTestGroup
from app.services import test_tree
from app.services.tests_catalog import sync_catalog


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session
        session.rollback()


def _names(db, parent):
    groups = [row.title for row in test_tree._siblings(db, "group", parent)]
    tests = [row.title for row in test_tree._siblings(db, "test", parent)]
    return groups, tests


def test_groups_nest_to_any_depth_and_never_into_themselves(db):
    tag = uuid.uuid4().hex[:6]
    top = test_tree.create_group(db, f"A {tag}")
    level = top
    for depth in range(6):
        level = test_tree.create_group(db, f"L{depth} {tag}", level.id)
    parents = test_tree._parents(db)
    assert len(test_tree.ancestors(parents, level.id)) == 7
    with pytest.raises(test_tree.TreeError):
        test_tree.move(db, [{"kind": "group", "id": top.id}], level.id)
    with pytest.raises(test_tree.TreeError):
        test_tree.move(db, [{"kind": "group", "id": top.id}], top.id)


def test_move_puts_nodes_before_a_sibling_and_renumbers(db):
    tag = uuid.uuid4().hex[:6]
    parent = test_tree.create_group(db, f"P {tag}")
    first = test_tree.create_test(db, f"Перший {tag}", group_id=parent.id)
    second = test_tree.create_test(db, f"Другий {tag}", group_id=parent.id)
    third = test_tree.create_test(db, f"Третій {tag}")
    test_tree.move(db, [{"kind": "test", "id": third.id}], parent.id, {"kind": "test", "id": second.id})
    assert _names(db, parent.id)[1] == [first.title, third.title, second.title]
    test_tree.move(db, [{"kind": "test", "id": second.id}], parent.id, {"kind": "test", "id": first.id})
    assert _names(db, parent.id)[1] == [second.title, first.title, third.title]


def test_deleting_a_group_lifts_what_it_held_one_level_up(db):
    tag = uuid.uuid4().hex[:6]
    outer = test_tree.create_group(db, f"O {tag}")
    inner = test_tree.create_group(db, f"I {tag}", outer.id)
    deep = test_tree.create_group(db, f"D {tag}", inner.id)
    test = test_tree.create_test(db, f"Тест {tag}", group_id=inner.id)
    assert test_tree.delete_group(db, inner.id) == {"groups": 1, "tests": 1}
    assert db.get(LabTestGroup, deep.id).parent_id == outer.id
    assert db.get(LabTest, test.id).group_id == outer.id


def test_a_test_made_by_hand_gets_an_id_and_survives_the_stand_catalog(db):
    tag = uuid.uuid4().hex[:6]
    test = test_tree.create_test(db, f"Hand made {tag}")
    assert test.id == f"hand-made-{tag}" and test.manual and test.active
    again = test_tree.create_test(db, f"Hand made {tag}")
    assert again.id == f"hand-made-{tag}-2"
    assert test_tree.slug("Ручний тест: щоденна каса №2") == "ruchnyi-test-shchodenna-kasa-no2"
    with pytest.raises(test_tree.TreeError):
        test_tree.create_test(db, "Дубль", test.id)
    with pytest.raises(test_tree.TreeError):
        test_tree.create_test(db, "Погане ім'я", "з пробілом і кирилицею")
    sync_catalog_without_commit(db)
    assert db.get(LabTest, test.id).active is True


def sync_catalog_without_commit(db):
    """sync_catalog commits; here its retire rule runs on the session as it is, then everything rolls back."""
    commit = db.commit
    db.commit = db.flush
    try:
        sync_catalog(db, {"suites": [{"id": "only", "cases": [{"id": f"only-{uuid.uuid4().hex[:6]}"}]}]})
    finally:
        db.commit = commit

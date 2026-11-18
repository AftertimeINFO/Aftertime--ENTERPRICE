"""Scenario of a Playwright test read from its spec (ski_hire/DEV/e2e#12)."""

from pathlib import Path

from e2e_bridge.playwright_spec import extract, scenario

SPEC = '''const { expect, test } = require("@playwright/test");
const S = (title, fn) => test.step(title, fn);

test("alpha: first test", async ({ request }) => {
  await S("Step one (with ) paren", async () => { expect(")").toBe(")"); });
  // test("beta: in a comment", ...)
  await test.step(`Step two ${1 + 1}`, async () => {});
});

test("beta: second", async () => {
  await S('Only step', async () => {});
});

const FLOWS = [{ n: 3 }, { n: 4 }];
for (const f of FLOWS) {
  test(`gamma-${f.n}: from a loop`, async () => {
    await S(`Loop step ${f.n}`, async () => {});
  });
}
'''


def test_extract_takes_only_the_case_block_and_its_steps():
    found = extract(SPEC, "alpha")
    assert found["title"] == "alpha: first test"
    assert found["steps"] == ["Step one (with ) paren", "Step two ${1 + 1}"]
    assert found["code"].startswith('test("alpha:') and found["code"].endswith("});")
    assert "beta: second" not in found["code"]
    assert found["line"] == 4


def test_extract_matches_a_loop_test_by_its_template_title():
    found = extract(SPEC, "gamma-4")
    assert found["code"].startswith("for (const f of FLOWS)")
    assert found["steps"] == ["Loop step ${f.n}"]
    assert extract(SPEC, "gamma") is None and extract(SPEC, "delta") is None


def test_scenario_reads_the_spec_and_refuses_paths_outside(tmp_path: Path):
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "a.spec.js").write_text(SPEC, encoding="utf-8")
    item = scenario(tmp_path, "tests/a.spec.js", "beta")
    assert item["kind"] == "playwright" and item["file"] == "tests/a.spec.js" and item["steps"] == ["Only step"]
    assert scenario(tmp_path, "../a.spec.js", "beta") is None
    assert scenario(tmp_path, "tests\\a.spec.js", "beta") is None
    assert scenario(None, "tests/a.spec.js", "beta") is None
    assert scenario(tmp_path, "tests/missing.spec.js", "beta") is None

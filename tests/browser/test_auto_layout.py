"""Auto layout is a graph mode. Ordinary Fit context only moves the camera."""
import pytest

pytestmark = pytest.mark.browser


def _prepare(browser_graph):
    page = browser_graph.page
    page.evaluate("""() => Object.defineProperty(navigator, 'hardwareConcurrency',
                     {configurable: true, get: () => 2})""")
    browser_graph.click_concept("3.1")
    return page


@pytest.mark.parametrize("scope", ["overview", "full", "context"])
def test_auto_layout_is_explicit_and_does_not_change_saved_layout(browser_graph, scope):
    page = _prepare(browser_graph)
    mode = page.locator("#kg_display_scope_select")
    button = page.locator("#kg_fit_apply")
    mode.select_option(scope)
    saved = page.evaluate("kgGlobalLayoutSnapshot()")
    baseline = page.evaluate("network.getPositions(['3.1','2.1','2.2','1.1'])")
    for _ in range(2):
        button.click()
        assert button.inner_text() == "Fit context"
        assert not page.evaluate("kgContextContractionSnapshot().active")
    assert mode.locator('option[value="auto"]').count() == 1
    mode.select_option("auto")
    assert page.evaluate("kgContextContractionSnapshot().active")
    assert button.inner_text() == "Re-layout"
    assert not page.locator("#kg_context_notice").is_visible()
    fitted = page.evaluate("network.getPositions(['2.1'])")
    page.evaluate("network.moveNode('2.1', 4000, 5000)")
    button.click()
    assert page.evaluate("network.getPositions(['2.1'])") == fitted
    mode.select_option(scope)
    assert not page.evaluate("kgContextContractionSnapshot().active")
    assert button.inner_text() == "Fit context"
    assert page.evaluate("kgGlobalLayoutSnapshot()") == saved
    restored = page.evaluate("network.getPositions(['3.1','2.1','2.2','1.1'])")
    for node in baseline:
        assert restored[node] == pytest.approx(baseline[node], abs=1)

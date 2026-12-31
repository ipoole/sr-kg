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


def test_auto_layout_follows_live_selection_and_depth(browser_graph):
    page = _prepare(browser_graph)
    page.locator("#kg_display_scope_select").select_option("auto")
    page.evaluate("network.moveNode('2.2', 1977, -816)")
    browser_graph.click_concept("2.2")
    assert page.evaluate("kgContextContractionSnapshot().anchorId") == "2.2"
    assert page.evaluate("network.getPosition('2.2')") == {"x": 1977, "y": -816}
    page.locator("#kg_context_preset_select").select_option("uses")
    assert sorted(page.evaluate("kgContextContractionSnapshot().nodeIds")) == ["2.2", "3.1"]
    page.locator("#kg_context_depth_select").select_option("one-hop")
    assert page.evaluate("network.getPosition('2.2')") == {"x": 1977, "y": -816}
    browser_graph.click_concept("3.1")
    assert page.evaluate("kgContextContractionSnapshot().nodeIds") == ["3.1"]
    assert page.locator("#kg_display_scope_select").input_value() == "auto"
    assert page.evaluate("kgLayoutDraggingEnabled()")
    page.evaluate("kgRestoreHome()")
    assert page.locator("#kg_display_scope_select").input_value() == "overview"
    assert not page.evaluate("kgContextContractionSnapshot().active")


def test_auto_layout_accepts_expanded_module_and_bulk_fold_changes(browser_graph):
    page = _prepare(browser_graph)
    page.locator("#kg_display_scope_select").select_option("auto")
    page.evaluate("kgExecuteViewerCommand({command:'select',target:'module:test.m02_applications'})")
    assert page.evaluate("kgContextContractionSnapshot().anchorId") == "2.1"
    centre = page.evaluate("kgModuleFootprint('test.m02_applications')")
    position = page.evaluate("network.getPosition('2.1')")
    for axis in ("x", "y"):
        assert position[axis] == pytest.approx(centre[axis], abs=1)
    for state in ["folded", "expanded"]:
        page.evaluate("value => kgExecuteViewerCommand({command:'set-all-module-representations',value})", state)
        assert page.evaluate("kgContextContractionSnapshot().active")
        assert page.locator("#kg_display_scope_select").input_value() == "auto"


def _camera(page):
    return page.evaluate("[network.getViewPosition(),network.getScale()]")


def test_depth_grows_and_shrinks_around_adjustments(browser_graph):
    page = _prepare(browser_graph)
    depth = page.locator("#kg_context_depth_select")
    depth.select_option("one-hop")
    page.locator("#kg_display_scope_select").select_option("auto")
    page.evaluate("""() => {
      network.moveNode('2.1', 870, -2300);
      network.emit('dragEnd', {nodes:['2.1']});
      network.moveTo({position:network.getPosition('3.1'), scale:0.06, animation:false});
    }""")
    ids = ["3.1", "2.1", "2.2"]
    retained = page.evaluate("ids => network.getPositions(ids)", ids)
    camera = _camera(page)
    depth.select_option("two-hops")
    assert page.evaluate("ids => network.getPositions(ids)", ids) == retained
    assert _camera(page) == camera
    assert "1.1" in page.evaluate("kgContextContractionSnapshot().nodeIds")
    depth.select_option("one-hop")
    assert page.evaluate("ids => network.getPositions(ids)", ids) == retained
    assert _camera(page) == camera
    assert page.evaluate("nodes.get('1.1').hidden")
    page.locator("#kg_fit_apply").click()
    assert page.evaluate("network.getPosition('2.1')") == retained["2.1"]
    mode = page.locator("#kg_display_scope_select")
    mode.select_option("context")
    mode.select_option("auto")
    assert page.evaluate("network.getPosition('2.1')") != retained["2.1"]


def test_expansion_and_repeat_layout_preserve_manual_placements(browser_graph):
    page = _prepare(browser_graph)
    page.evaluate("""kgExecuteViewerCommand({command:'set-module-representation',
        target:'module:test.m01_foundations',value:'folded'})""")
    page.locator("#kg_display_scope_select").select_option("auto")
    page.evaluate("""() => {
      network.moveNode('2.1', 1050, -2400);
      network.emit('dragEnd', {nodes:['2.1']});
      network.moveNode('module::test.m01_foundations', 300, 900);
      network.emit('dragEnd', {nodes:['module::test.m01_foundations']});
    }""")
    page.locator("#kg_expand_context_modules").click()
    preferred = page.evaluate("network.getPosition('1.1')")
    page.locator("#kg_fit_apply").click()
    assert not page.evaluate("kgExpandedModuleOutlineSnapshot()")
    assert page.evaluate("network.getPosition('2.1')") == {"x": 1050, "y": -2400}
    assert page.evaluate("network.getPosition('1.1')") == pytest.approx(preferred, abs=1)
    page.locator("#kg_fit_apply").click()
    assert page.evaluate("network.getPosition('2.1')") == {"x": 1050, "y": -2400}


def test_context_switch_preserves_shared_nodes_and_camera(browser_graph):
    page = _prepare(browser_graph)
    preset = page.locator("#kg_context_preset_select")
    page.locator("#kg_display_scope_select").select_option("auto")
    page.evaluate("""() => {
      network.moveNode('2.2', 870, -2300);
      network.emit('dragEnd', {nodes:['2.2']});
      network.moveTo({position:network.getPosition('3.1'), scale:0.06, animation:false});
    }""")
    shared = "network.getPositions(['3.1','2.2'])"
    positions = page.evaluate(shared)
    camera = _camera(page)
    for context in ["derivation", "foundations"]:
        preset.select_option(context)
        assert page.evaluate("nodes.get('2.1').hidden") == (context == "derivation")
        assert page.evaluate(shared) == positions
        assert _camera(page) == camera
    page.locator("#kg_fit_apply").click()
    assert page.evaluate(shared) == positions

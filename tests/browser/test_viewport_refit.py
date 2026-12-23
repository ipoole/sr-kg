import math

import pytest

from conftest import set_selected_module_representation


def _disable_camera_animation(page):
    page.evaluate(
        """() => Object.defineProperty(navigator, "hardwareConcurrency", {
          configurable: true,
          get: () => 2
        })"""
    )


def _fit_then_contract(page):
    _disable_camera_animation(page)
    fit_button = page.locator("#kg_fit_apply")
    fit_button.click()
    assert fit_button.inner_text() == "Fit++"
    fit_button.click()
    page.wait_for_function(
        "() => Boolean(window.kgContextContractionSnapshot().active)"
    )


@pytest.mark.browser
def test_phone_temporary_layout_notice_overlays_without_using_space(browser_graph):
    page = browser_graph.page
    page.set_viewport_size({'width': 390, 'height': 844})
    browser_graph.click_concept('3.1')
    _close_tools_overlay(page)
    page.locator('#kg_context_depth_select').select_option('transitive')
    page.locator('#kg_display_scope_select').select_option('context')
    panel = page.locator('#kg_graph_context_panel')
    height_before = panel.bounding_box()['height']
    _fit_then_contract(page)
    notice = page.locator('#kg_context_notice')
    assert notice.is_visible()
    assert panel.bounding_box()['height'] == pytest.approx(height_before, abs=1)
    assert notice.evaluate('''el => {
      const s = getComputedStyle(el);
      return [s.position, s.backgroundColor, s.pointerEvents];
    }''') == ['absolute', 'rgba(0, 0, 0, 0)', 'none']
    assert notice.bounding_box()['height'] < 20
    assert notice.bounding_box()['y'] >= panel.bounding_box()['y'] + height_before
    browser_graph.click_concept('2.1')
    assert not notice.is_visible()


def _view_state(page):
    return page.evaluate(
        """() => ({
          position: network.getViewPosition(),
          scale: network.getScale(),
          hiddenNodes: Object.fromEntries(nodes.get().map(node => [node.id, Boolean(node.hidden)])),
          hiddenEdges: edges.get().map(edge => ({
            from: String(edge.from),
            to: String(edge.to),
            relation: String(edge.relation),
            hidden: Boolean(edge.hidden)
          }))
        })"""
    )


def _view_distance(left, right):
    return math.hypot(
        left["position"]["x"] - right["position"]["x"],
        left["position"]["y"] - right["position"]["y"],
    )


def _close_tools_overlay(page):
    page.evaluate(
        """() => {
          const controls = document.getElementById("kg_controls");
          if (controls && !controls.classList.contains("kg-hidden")) {
            kgToggleControls();
          }
        }"""
    )


def _enter_browsing_mode(browser_graph, mode):
    page = browser_graph.page
    page.locator("#kg_context_preset_select").select_option("foundations")
    page.locator("#kg_context_depth_select").select_option("one-hop")
    browser_graph.click_concept("3.1")

    if mode == "full":
        return
    if mode == "context":
        page.locator("#kg_display_scope_select").select_option("context")
        page.wait_for_function(
            """() => {
              const hidden = Object.fromEntries(nodes.get().map(node => [node.id, Boolean(node.hidden)]));
              return hidden["1.1"] === true &&
                hidden["2.1"] === false &&
                hidden["2.2"] === false &&
                hidden["3.1"] === false;
            }"""
        )
    else:
        raise AssertionError(f"unknown mode: {mode}")


@pytest.mark.browser
@pytest.mark.parametrize("mode", ["full", "context"])
def test_panel_visibility_preserves_camera_in_browsing_modes(
    browser_graph,
    mode,
):
    page = browser_graph.page
    _enter_browsing_mode(browser_graph, mode)

    panes_visible = _view_state(page)
    graph_pane_visible = page.locator("#kg_graph_pane").bounding_box()
    shell = page.locator("#kg_workspace").bounding_box()
    page.locator("#kg_view_select").select_option("graph")
    page.wait_for_function(
        """() => {
          const bodyReady = document.body.classList.contains("kg-details-hidden");
          const graph = document.getElementById("kg_graph_pane").getBoundingClientRect();
          const shell = document.getElementById("kg_workspace").getBoundingClientRect();
          return bodyReady && graph.width > shell.width * 0.95;
        }"""
    )
    graph_pane_expanded = page.locator("#kg_graph_pane").bounding_box()
    page.wait_for_function(
        """before => {
          const position = network.getViewPosition();
          return Math.abs(network.getScale() - before.scale) < 1e-6 &&
            Math.hypot(position.x - before.position.x, position.y - before.position.y) < 0.1;
        }""",
        arg=panes_visible,
    )
    details_hidden = _view_state(page)

    assert page.locator("body").evaluate("el => el.classList.contains('kg-details-hidden')")
    assert graph_pane_visible["width"] == pytest.approx(shell["width"] * 2 / 3, abs=6)
    assert graph_pane_expanded["width"] > shell["width"] * 0.95
    assert math.isclose(details_hidden["scale"], panes_visible["scale"], abs_tol=1e-6)
    assert _view_distance(details_hidden, panes_visible) < 0.1

    if mode == "full":
        assert panes_visible["hiddenNodes"] == {
            "1.1": False,
            "2.1": False,
            "2.2": False,
            "3.1": False,
        }
    else:
        assert panes_visible["hiddenNodes"] == {
            "1.1": True,
            "2.1": False,
            "2.2": False,
            "3.1": False,
        }
        assert sorted([
            (edge["from"], edge["to"], edge["relation"])
            for edge in panes_visible["hiddenEdges"]
            if not edge["hidden"]
        ]) == [
            ("3.1", "2.1", "REQUIRES"),
            ("3.1", "2.2", "DERIVES_FROM"),
            ("3.1", "2.2", "REQUIRES"),
        ]


@pytest.mark.browser
def test_splitter_and_context_changes_preserve_camera(browser_graph):
    page = browser_graph.page
    browser_graph.click_concept("3.1")
    before = _view_state(page)

    page.locator("#kg_context_depth_select").select_option("two-hops")
    page.locator("#kg_pane_splitter").press("End")
    page.wait_for_function(
        """before => {
          const position = network.getViewPosition();
          return Math.abs(network.getScale() - before.scale) < 1e-6 &&
            Math.hypot(position.x - before.position.x, position.y - before.position.y) < 0.1;
        }""",
        arg=before,
    )
    after = _view_state(page)

    assert math.isclose(after["scale"], before["scale"], abs_tol=1e-6)
    assert _view_distance(after, before) < 0.1


@pytest.mark.browser
def test_offscreen_selection_is_revealed_without_zooming_or_recentering(browser_graph):
    page = browser_graph.page
    page.evaluate(
        """() => network.moveTo({
          position: {x: 10000, y: 10000},
          scale: 0.4,
          animation: false
        })"""
    )
    page.wait_for_timeout(50)

    _close_tools_overlay(page)
    browser_graph.click_concept("3.1")
    page.wait_for_timeout(50)

    result = page.evaluate(
        """() => {
          const point = network.canvasToDOM(network.getPositions(["3.1"])["3.1"]);
          return {
            point,
            width: document.getElementById("mynetwork").clientWidth,
            height: document.getElementById("mynetwork").clientHeight,
            scale: network.getScale()
          };
        }"""
    )
    assert math.isclose(result["scale"], 0.4, abs_tol=1e-6)
    assert 28 <= result["point"]["x"] <= result["width"] - 28
    assert 28 <= result["point"]["y"] <= result["height"] - 28
    assert abs(result["point"]["x"] - result["width"] / 2) > 50


@pytest.mark.browser
def test_fit_controls_are_explicit_camera_actions(browser_graph):
    page = browser_graph.page
    assert page.locator("#kg_fit_select").count() == 0
    assert page.locator("#kg_fit_apply").get_attribute('aria-label') == 'Fit context'

    page.evaluate(
        """() => network.moveTo({
          position: {x: 5000, y: 5000},
          scale: 0.2,
          animation: false
        })"""
    )
    before = _view_state(page)
    _disable_camera_animation(page)
    page.locator("#kg_fit_apply").click()
    after = _view_state(page)

    assert not math.isclose(after["scale"], before["scale"], abs_tol=1e-3)
    assert _view_distance(after, before) > 100


@pytest.mark.browser
def test_fit_skips_animation_on_low_capability_devices(browser_graph):
    page = browser_graph.page
    browser_graph.click_concept("3.1")
    animation = page.evaluate("""() => {
      Object.defineProperty(navigator, "hardwareConcurrency", {
        configurable: true,
        get: () => 2
      });
      const original = network.moveTo.bind(network);
      let captured = null;
      network.moveTo = options => {
        captured = options.animation;
        return original(options);
      };
      document.getElementById("kg_fit_apply").click();
      network.moveTo = original;
      return {
        enabled: window.kgCameraAnimationEnabled(),
        animation: captured
      };
    }""")

    assert animation == {"enabled": False, "animation": False}






@pytest.mark.browser
def test_second_context_fit_contracts_around_selection_until_navigation(browser_graph):
    page = browser_graph.page
    page.clock.install()
    page.locator("#kg_context_preset_select").select_option("foundations")
    _close_tools_overlay(page)
    published = page.evaluate("() => kgGlobalLayoutSnapshot()")
    browser_graph.click_concept("3.1")
    page.locator("#kg_context_depth_select").select_option("two-hops")
    page.locator("#kg_display_scope_select").select_option("context")
    page.evaluate(
        """() => {
          network.moveNode("3.1", 0, 0);
          network.moveNode("2.1", -1200, 0);
          network.moveNode("2.2", 0, -1400);
          network.moveNode("1.1", -2600, 0);
        }"""
    )
    ids = ["1.1", "2.1", "2.2", "3.1"]
    before = page.evaluate("ids => network.getPositions(ids)", ids)

    fit_button = page.locator("#kg_fit_apply")
    _disable_camera_animation(page)
    assert fit_button.inner_text() == "Fit context"
    fit_button.click()
    assert fit_button.inner_text() == "Fit++"
    assert page.evaluate("ids => network.getPositions(ids)", ids) == before

    fit_button.click()
    page.wait_for_function(
        "() => Boolean(window.kgContextContractionSnapshot().active)"
    )
    after = page.evaluate("ids => network.getPositions(ids)", ids)
    assert fit_button.inner_text() == "Fit context"
    assert after["3.1"] == before["3.1"]
    before_distances = {
        node_id: math.hypot(position["x"], position["y"])
        for node_id, position in before.items()
        if node_id != "3.1"
    }
    after_distances = {
        node_id: math.hypot(position["x"], position["y"])
        for node_id, position in after.items()
        if node_id != "3.1"
    }
    assert all(after_distances[node_id] < before_distances[node_id] for node_id in after_distances)
    assert "temporary" in page.locator("#kg_context_notice").inner_text().lower()
    assert page.evaluate("() => kgGlobalLayoutSnapshot()") == published
    fit = page.evaluate("kgContextContractionSnapshot()")
    assert fit["active"] and not fit["primed"]
    assert fit["anchorId"] == "3.1"
    assert sorted(fit["nodeIds"]) == ids
    # C9 arranges this diamond in numeric order regardless of the saved positions.
    assert after["3.1"]["y"] < after["2.1"]["y"] == after["2.2"]["y"] < after["1.1"]["y"]
    assert after["2.1"]["x"] < after["3.1"]["x"] < after["2.2"]["x"]
    assert after["1.1"]["x"] == after["3.1"]["x"]
    page.evaluate('network.moveNode("2.1", 1200, -1400)')
    _fit_then_contract(page)
    assert page.evaluate("ids => network.getPositions(ids)", ids) == after

    bounds = page.evaluate(
        """ids => Object.fromEntries(ids.map(id => [id, network.getBoundingBox(id)]))""",
        ids,
    )
    for index, left_id in enumerate(ids):
        for right_id in ids[index + 1 :]:
            left = bounds[left_id]
            right = bounds[right_id]
            assert (
                left["right"] <= right["left"]
                or right["right"] <= left["left"]
                or left["bottom"] <= right["top"]
                or right["bottom"] <= left["top"]
            )

    page.evaluate("() => kgToggleControls()")
    browser_graph.open_control_section("kg_layouts_section")
    assert page.locator("#kg_layout_edit_toggle").is_disabled()
    assert page.evaluate("() => kgLayoutDraggingEnabled()") is True
    page.evaluate(
        """() => {
          network.moveNode("2.1", 777, 888);
          network.emit("dragEnd", {nodes: ["2.1"]});
        }"""
    )
    assert page.evaluate("() => kgGlobalLayoutSnapshot()") == published
    assert page.evaluate("() => kgContextContractionSnapshot().active") is True
    assert page.locator("#kg_context_notice").get_attribute("data-kind") == "context-contracted"

    page.clock.fast_forward(3000)
    assert page.locator("#kg_context_notice").is_hidden()
    assert page.evaluate("kgContextContractionSnapshot().active") is True
    assert page.evaluate("kgLayoutDraggingEnabled()") is True
    assert page.evaluate("kgGlobalLayoutSnapshot()") == published

    browser_graph.click_concept("2.1")
    restored = page.evaluate("ids => network.getPositions(ids)", ids)
    for node_id in ids:
        assert math.isclose(
            restored[node_id]["x"], published["concepts"][node_id]["x"], abs_tol=2
        )
        assert math.isclose(
            restored[node_id]["y"], published["concepts"][node_id]["y"], abs_tol=2
        )
    assert fit_button.inner_text() == "Fit++"
    assert page.evaluate("() => kgContextContractionSnapshot().active") is False


@pytest.mark.browser
def test_contraction_graph_plan_walks_arbitrary_depth_and_keeps_shortest_parents(
    browser_graph,
):
    plan = browser_graph.page.evaluate(
        """() => kgContractionGraphPlan({
          anchorId: "root",
          nodeIds: ["root", "near", "left", "right", "leaf"],
          adjacency: {
            root: ["near"],
            near: ["root", "left", "right"],
            left: ["near", "leaf"],
            right: ["near", "leaf"],
            leaf: ["left", "right"]
          }
        })"""
    )

    assert plan["maximumDepth"] == 3
    assert plan["depthByNode"] == {
        "root": 0,
        "near": 1,
        "left": 2,
        "right": 2,
        "leaf": 3,
    }
    assert plan["parentCandidates"]["leaf"] == ["left", "right"]


@pytest.mark.browser
@pytest.mark.parametrize("scope", ["full", "overview"])
def test_fit_plus_switches_scope_and_round_trips_history(browser_graph, scope):
    page = browser_graph.page
    browser_graph.click_concept("3.1")
    _close_tools_overlay(page)
    page.locator("#kg_display_scope_select").select_option("context")
    ids = ["1.1", "2.1", "2.2", "3.1"]
    before = page.evaluate("ids => network.getPositions(ids)", ids)
    _fit_then_contract(page)
    assert page.evaluate("ids => network.getPositions(ids)", ids) != before
    page.locator("#kg_display_scope_select").select_option(scope)
    _disable_camera_animation(page)
    button = page.locator("#kg_fit_apply")
    button.click()
    assert button.inner_text() == "Fit++"
    assert "Switch to Context only" in button.get_attribute("title")
    page.evaluate("network.moveTo({position:{x:123,y:456}, scale:0.6, animation:false})")
    button.click()
    assert page.locator("#kg_display_scope_select").input_value() == "context"
    assert page.evaluate("kgContextContractionSnapshot().active")
    page.evaluate("network.moveNode('3.1', 70, 90)")
    page.evaluate("history.back()")
    page.wait_for_function("!kgContextContractionSnapshot().active")
    assert page.locator("#kg_display_scope_select").input_value() == scope
    assert button.inner_text() == "Fit++"
    assert page.evaluate("network.getScale()") == pytest.approx(0.6)
    assert page.evaluate("network.getViewPosition()") == pytest.approx({"x": 123, "y": 456})
    restored = page.evaluate("ids => network.getPositions(ids)", ids)
    for id in ids:
        assert restored[id] == pytest.approx(before[id], abs=1)
    page.locator("#kg_history_forward").click()
    page.wait_for_function("kgContextContractionSnapshot().active")
    assert page.evaluate("network.getPositions(['3.1'])['3.1']") == {"x": 70, "y": 90}


@pytest.mark.browser
def test_fit_plus_unlocks_only_context_and_suspends_personal_editing(browser_graph):
    page = browser_graph.page
    page.locator("#kg_context_preset_select").select_option("foundations")
    browser_graph.open_control_section("kg_layouts_section")
    assert page.locator("#kg_layout_edit_persistence").count() == 0
    personal_toggle = page.locator("#kg_layout_edit_toggle")
    personal_toggle.check()
    assert page.evaluate("() => kgPersistentLayoutEditingEnabled()") is True

    before_layout = page.evaluate("() => kgGlobalLayoutSnapshot()")
    browser_graph.click_concept("3.1")
    page.locator("#kg_context_depth_select").select_option("one-hop")
    page.locator("#kg_display_scope_select").select_option("context")
    _close_tools_overlay(page)
    _fit_then_contract(page)

    page.evaluate("() => kgToggleControls()")
    browser_graph.open_control_section("kg_layouts_section")
    assert personal_toggle.is_checked()
    assert personal_toggle.is_disabled()
    assert "suspended" in page.locator("#kg_layout_edit_message").inner_text().lower()
    assert page.evaluate("() => kgPersistentLayoutEditingEnabled()") is False
    assert page.evaluate("() => kgLayoutDraggingEnabled()") is True
    assert page.evaluate("() => nodes.get('2.1').fixed.x") is False
    assert page.evaluate("() => nodes.get('1.1').fixed.x") is True

    page.evaluate(
        """() => {
          network.moveNode("2.1", 777, 888);
          network.emit("dragEnd", {nodes: ["2.1"]});
        }"""
    )
    assert page.evaluate("() => network.getPositions(['2.1'])['2.1']") == {
        "x": 777,
        "y": 888,
    }
    assert page.evaluate("() => kgGlobalLayoutSnapshot()") == before_layout
    assert page.locator("#kg_context_notice").get_attribute("data-kind") == "context-contracted"

    browser_graph.click_concept("2.1")
    assert personal_toggle.is_enabled()
    assert personal_toggle.is_checked()
    assert page.evaluate("() => kgPersistentLayoutEditingEnabled()") is True
    restored = page.evaluate("() => network.getPositions(['2.1'])['2.1']")
    expected = before_layout["concepts"]["2.1"]
    assert restored["x"] == pytest.approx(expected["x"], abs=2)
    assert restored["y"] == pytest.approx(expected["y"], abs=2)


@pytest.mark.browser
def test_context_contraction_uses_folded_module_as_selection_anchor(browser_graph):
    page = browser_graph.page
    module_id = "test.m02_applications"
    module_node_id = f"module::{module_id}"

    browser_graph.open_control_section("kg_modules_section")
    page.locator(f'.kg-module-item[data-module-id="{module_id}"]').click()
    set_selected_module_representation(page, "folded")
    browser_graph.click_concept("3.1")
    page.locator("#kg_context_depth_select").select_option("two-hops")
    page.locator("#kg_display_scope_select").select_option("context")
    persistent_anchor = page.evaluate(
        "id => network.getPositions([id])[id]", module_node_id
    )
    page.evaluate(
        """([moduleNodeId]) => {
          network.moveNode(moduleNodeId, 0, 0);
          network.moveNode("1.1", -3200, 0);
        }""",
        [module_node_id],
    )
    before = page.evaluate(
        "ids => network.getPositions(ids)", [module_node_id, "1.1"]
    )

    _close_tools_overlay(page)
    _fit_then_contract(page)
    after = page.evaluate(
        "ids => network.getPositions(ids)", [module_node_id, "1.1"]
    )

    assert after[module_node_id] == before[module_node_id]
    assert abs(after["1.1"]["x"]) < abs(before["1.1"]["x"])
    assert page.evaluate("() => kgGlobalLayoutSnapshot().modules") == page.evaluate(
        "() => publishedLayout.modules"
    )
    assert page.evaluate("id => nodes.get(id).fixed.x", module_node_id) is False
    page.evaluate(
        """id => {
          network.moveNode(id, 444, 555);
          network.emit("dragEnd", {nodes: [id]});
        }""",
        module_node_id,
    )
    assert page.evaluate(
        "id => network.getPositions([id])[id]", module_node_id
    ) == {"x": 444, "y": 555}
    assert page.evaluate("() => kgGlobalLayoutSnapshot().modules") == page.evaluate(
        "() => publishedLayout.modules"
    )

    # Navigating to another concept represented by the same folded module still
    # discards the contracted presentation.
    browser_graph.click_concept("2.1")
    restored_anchor = page.evaluate(
        "id => network.getPositions([id])[id]", module_node_id
    )
    assert math.isclose(restored_anchor["x"], persistent_anchor["x"], abs_tol=2)
    assert math.isclose(restored_anchor["y"], persistent_anchor["y"], abs_tol=2)


@pytest.mark.browser
def test_real_graph_context_contraction_reduces_spread(repo_browser_graph):
    page = repo_browser_graph.page
    repo_browser_graph.open_control_section("kg_modules_section")
    page.locator("#kg_modules_expand_all").click()
    repo_browser_graph.click_concept("gr.metric_tensor")
    page.locator("#kg_context_preset_select").select_option("uses")
    page.locator("#kg_display_scope_select").select_option("context")

    node_ids = page.evaluate("() => kgDisplayedGraphSnapshot().fitIds")
    anchor_id = "gr.metric_tensor"
    before = page.evaluate("ids => network.getPositions(ids)", node_ids)
    _close_tools_overlay(page)
    _fit_then_contract(page)
    after = page.evaluate("ids => network.getPositions(ids)", node_ids)

    assert len(node_ids) >= 5
    assert after[anchor_id] == before[anchor_id]
    before_distances = {
        node_id: math.hypot(
            position["x"] - before[anchor_id]["x"],
            position["y"] - before[anchor_id]["y"],
        )
        for node_id, position in before.items()
        if node_id != anchor_id
    }
    after_distances = {
        node_id: math.hypot(
            position["x"] - after[anchor_id]["x"],
            position["y"] - after[anchor_id]["y"],
        )
        for node_id, position in after.items()
        if node_id != anchor_id
    }
    assert sum(after_distances.values()) < sum(before_distances.values())
    assert any(
        after_distances[node_id] < before_distances[node_id] - 10
        for node_id in after_distances
    )


@pytest.mark.browser
def test_context_contraction_keeps_nodes_out_of_visible_concept_labels(repo_browser_graph):
    page = repo_browser_graph.page
    repo_browser_graph.open_control_section("kg_modules_section")
    page.locator("#kg_modules_expand_all").click()
    repo_browser_graph.click_concept("sr.radiation_reaction")
    page.locator("#kg_context_preset_select").select_option("derivation")
    page.locator("#kg_context_depth_select").select_option("transitive")
    page.locator("#kg_display_scope_select").select_option("context")
    _close_tools_overlay(page)
    _fit_then_contract(page)

    overlaps = page.evaluate(
        """() => {
          const canvas = network.canvas.frame.canvas;
          const canvasRect = canvas.getBoundingClientRect();
          const scale = network.getScale();
          const visibleIds = nodes.get().filter(node => !node.hidden && conceptData[node.id])
            .map(node => String(node.id));
          const circles = Object.fromEntries(visibleIds.map(id => {
            const node = nodes.get(id);
            const position = network.canvasToDOM(network.getPositions([id])[id]);
            const radius = (Number(node.visualSize) || Number(node.size) || 18) *
              (id === "sr.radiation_reaction" ? 1.4 : 1) * scale;
            const x = canvasRect.left + position.x;
            const y = canvasRect.top + position.y;
            return [id, {left:x-radius, right:x+radius, top:y-radius, bottom:y+radius}];
          }));
          const labels = Object.fromEntries(visibleIds.map(id => {
            const element = document.querySelector('.kg-node-label[data-node-id="' + id + '"]');
            if (!element || getComputedStyle(element).display === "none") return [id, null];
            const rect = element.getBoundingClientRect();
            return [id, {left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom}];
          }));
          const result = [];
          visibleIds.forEach(labelId => visibleIds.forEach(circleId => {
            if (labelId === circleId || !labels[labelId]) return;
            const label = labels[labelId];
            const circle = circles[circleId];
            const separated = label.right <= circle.left || circle.right <= label.left ||
              label.bottom <= circle.top || circle.bottom <= label.top;
            if (!separated) result.push([labelId, circleId]);
          }));
          return result;
        }"""
    )

    assert overlaps == []


@pytest.mark.browser
def test_phone_portrait_and_landscape_use_different_panel_layouts(browser_graph):
    page = browser_graph.page

    page.set_viewport_size({"width": 390, "height": 800})
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#kg_controls", state="attached")
    page.wait_for_function(
        """() =>
          typeof network !== "undefined" &&
          typeof nodes !== "undefined" &&
          typeof edges !== "undefined" &&
          document.querySelector("#kg_node_labels")
        """
    )
    portrait_graph = page.locator("#kg_graph_pane").bounding_box()
    portrait_details = page.locator("#kg_details_pane").bounding_box()
    assert page.locator("#kg_controls").evaluate("el => el.classList.contains('kg-hidden')")
    assert portrait_graph["width"] > 360
    assert portrait_details["width"] > 360
    assert portrait_details["y"] > portrait_graph["y"]

    page.set_viewport_size({"width": 800, "height": 390})
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#kg_controls", state="attached")
    page.wait_for_function(
        """() =>
          typeof network !== "undefined" &&
          typeof nodes !== "undefined" &&
          typeof edges !== "undefined" &&
          document.querySelector("#kg_node_labels")
        """
    )
    landscape_graph = page.locator("#kg_graph_pane").bounding_box()
    landscape_details = page.locator("#kg_details_pane").bounding_box()
    assert page.locator("#kg_controls").evaluate("el => el.classList.contains('kg-hidden')")
    assert landscape_details["x"] > landscape_graph["x"]
    assert abs(landscape_graph["width"] - landscape_details["width"]) <= 2
    assert landscape_graph["height"] > 290
    assert landscape_details["height"] > 290


@pytest.mark.browser
@pytest.mark.parametrize("orientation_api", ["screen", "legacy", "fallback"])
def test_phone_keyboard_does_not_trigger_rotate_notice(mobile_repo_browser_graph, orientation_api):
    graph = mobile_repo_browser_graph
    page = graph.page
    graph.click_concept('sr.momentum_four_vector')
    page.locator('#info_panel .kg-owner-notes .user-note > summary').tap()
    page.locator('#info_panel .kg-owner-notes .user-note-edit').tap()
    title = page.locator('#info_panel .user-note-title-input')
    title.focus()
    # Keep physical orientation portrait while simulating keyboard viewport shrink.
    page.evaluate("""api => {
      if (api === 'screen') {
        Object.defineProperty(screen.orientation, 'type', {configurable: true, value: 'portrait-primary'});
      } else {
        Object.defineProperty(screen, 'orientation', {configurable: true, value: undefined});
        Object.defineProperty(window, 'orientation', {configurable: true, value: api === 'legacy' ? 0 : undefined});
      }
    }""", orientation_api)
    page.set_viewport_size({'width': 430, 'height': 300})
    assert page.evaluate("matchMedia('(orientation: landscape)').matches")
    assert page.locator('#kg_portrait_notice').is_hidden()
    title.fill('A title typed with the keyboard open')
    body = page.locator('#info_panel .user-note-body-input')
    body.focus()
    assert page.locator('#kg_portrait_notice').is_hidden()
    body.fill('The draft remains editable.')
    page.set_viewport_size({'width': 430, 'height': 932})
    page.locator('#info_panel .user-note-close').click()
    assert page.locator('#info_panel .user-note-reading').inner_text() == 'The draft remains editable.'
    page.locator('#info_panel .user-note-edit').blur()
    page.evaluate("""api => {
      if (api === 'screen') {
        Object.defineProperty(screen.orientation, 'type', {configurable: true, value: 'landscape-primary'});
      } else if (api === 'legacy') {
        Object.defineProperty(window, 'orientation', {configurable: true, value: 90});
      }
    }""", orientation_api)
    page.set_viewport_size({'width': 844, 'height': 390})
    page.evaluate("window.dispatchEvent(new Event('orientationchange'))")
    assert page.locator('#kg_portrait_notice').is_visible()


@pytest.mark.browser
@pytest.mark.parametrize("module_id", ["test.m01_foundations", "test.m02_applications"])
def test_fit_plus_preserves_module_representation(browser_graph, module_id):
    page = browser_graph.page
    page.locator("#kg_context_preset_select").select_option("derivation")
    node_id = "module::" + module_id
    browser_graph.open_control_section("kg_modules_section")
    page.locator(f'.kg-module-item[data-module-id="{module_id}"]').click()
    set_selected_module_representation(page, "folded")
    browser_graph.click_concept("3.1")
    page.locator("#kg_context_depth_select").select_option("two-hops")
    page.locator("#kg_display_scope_select").select_option("context")
    _close_tools_overlay(page)
    _disable_camera_animation(page)

    def module():
        return page.evaluate("id => nodes.get(id)", node_id)

    original = module()
    saved_positions = page.evaluate("network.getPositions(['1.1','2.1','2.2','3.1'])")
    page.locator("#kg_fit_apply").click()
    assert module()["label"] == original["label"]
    page.locator("#kg_fit_apply").click()
    page.wait_for_function("() => kgContextContractionSnapshot().active")
    fitted = module()
    for key in ("shape", "shapeProperties", "moduleFootprintWidth", "moduleFootprintHeight",
                "color", "label", "font", "hasModuleGraphic", "selectedConceptProxyId"):
        assert fitted[key] == original[key]
    handle = page.locator(f'.kg-module-corner-control[data-module-id="{module_id}"]')
    assert handle.is_visible() and handle.inner_text() == "+"
    page.evaluate("window.fitCheckpoint = kgCaptureTutorialPresentation()")
    page.locator("#kg_context_depth_select").select_option("three-hops")
    for key in ("moduleFootprintWidth", "moduleFootprintHeight", "label", "selectedConceptProxyId"):
        assert module()[key] == original[key]
    page.evaluate("kgRestoreTutorialPresentation(window.fitCheckpoint)")
    assert module()["label"] == original["label"]
    assert page.evaluate("kgContextContractionSnapshot().active")
    before = page.evaluate("kgViewerStateSnapshot()")
    initial = page.evaluate("network.getPositions(kgContextContractionSnapshot().nodeIds)")
    handle.click()
    assert module() is None
    after = page.evaluate("kgViewerStateSnapshot()")
    assert after["selection"] == before["selection"]
    assert after["contextRule"] == before["contextRule"]
    visible = page.evaluate("network.getPositions(kgContextContractionSnapshot().nodeIds)")
    expected = ["1.1", "2.2", "3.1"]
    if "applications" in module_id:
        expected.insert(1, "2.1")
        assert page.evaluate("nodes.get('2.1').opacity") == pytest.approx(0.34)
        assert page.evaluate("!nodes.get('2.1').hidden")
        assert page.evaluate("nodes.get('2.2').opacity") == 1
        assert page.evaluate("edges.get().filter(e => [e.from,e.to].includes('2.1') && !e.hidden)"
                             ".every(e => ![e.from,e.to].includes('1.1') && e.color.opacity < 0.3)")
    assert sorted(visible) == expected
    for node_id in initial.keys() & visible.keys():
        assert visible[node_id] == initial[node_id]
    if "applications" in module_id:
        for axis in ("x", "y"):
            assert visible["3.1"][axis] - visible["2.2"][axis] == pytest.approx(
                saved_positions["3.1"][axis] - saved_positions["2.2"][axis], abs=1
            )
    if "applications" in module_id:
        point = page.evaluate("""() => {
          const rect = network.canvas.frame.canvas.getBoundingClientRect();
          const p = network.canvasToDOM(network.getPosition('2.1'));
          return [rect.left + p.x, rect.top + p.y];
        }""")
        page.mouse.click(*point)
        page.wait_for_function("kgViewerStateSnapshot().selection.id === '2.1'", timeout=3000)
        assert not page.evaluate("kgContextContractionSnapshot().active")
        camera = page.evaluate("[network.getViewPosition(), network.getScale()]")
        page.locator("#kg_fit_apply").click()
        assert page.evaluate("[network.getViewPosition(), network.getScale()]") == camera
        page.locator("#kg_history_back").click()
        page.wait_for_function("kgContextContractionSnapshot().active", timeout=3000)
        assert page.evaluate("!nodes.get('2.1').hidden")
        assert page.evaluate("network.getPositions(kgContextContractionSnapshot().nodeIds)") == visible
        page.locator("#kg_fit_apply").click()
        assert page.evaluate("nodes.get('2.1').hidden")
        assert not page.evaluate("kgExpandedModuleOutlineSnapshot()")
        page.evaluate("history.back()")
        page.wait_for_function("!nodes.get('2.1').hidden", timeout=3000)
        assert handle.inner_text() == "−"
    page.locator("#kg_display_scope_select").select_option("full")
    assert not page.evaluate("kgContextContractionSnapshot().active")
    assert page.evaluate("network.getPositions(['1.1','2.1','2.2','3.1'])") == saved_positions


@pytest.mark.browser
def test_fit_plus_preserves_real_module_graphics_and_footprints(clean_repo_browser_graph):
    page = clean_repo_browser_graph.page
    page.set_viewport_size({"width": 390, "height": 820})
    _disable_camera_animation(page)
    page.evaluate("""async () => {
      for (const command of [
        {command:'set-module-representation', target:'module:gr.foundations_and_spacetime_geometry', value:'expanded'},
        {command:'select', target:'concept:gr.metric_tensor'},
        {command:'set-context', preset:'foundations', depth:'two-hops'},
        {command:'set-display-scope', value:'context'}
      ]) await kgExecuteViewerCommand(command);
    }""")
    _close_tools_overlay(page)
    def modules():
        return page.evaluate("""() => nodes.get().filter(n => n.isModuleNode && !n.hidden).map(n => {
          const shape = network.body.nodes[n.id].shape;
          return {label:n.label, graphic:n.hasModuleGraphic, width:shape.width, height:shape.height};
        })""")

    original = modules()
    assert len(original) == 3 and any(n["graphic"] for n in original)
    _fit_then_contract(page)
    assert modules() == original
    fitted = page.evaluate("network.getPositions(kgContextContractionSnapshot().nodeIds)")
    page.evaluate("document.fonts.dispatchEvent(new Event('loadingdone'))")
    assert page.evaluate("network.getPositions(kgContextContractionSnapshot().nodeIds)") == fitted
    page.locator("#kg_context_depth_select").select_option("three-hops")
    restored = page.evaluate("nodes.get('module::sr.spacetime_foundations')")
    assert restored["hasModuleGraphic"]
    assert "concepts" in restored["label"]


@pytest.mark.parametrize("select_module", [False, True])
def test_fit_plus_expand_context(browser_graph, select_module):
    page = browser_graph.page
    _close_tools_overlay(page)
    page.evaluate("""async target => {
      for (const command of [
        {command:'set-all-module-representations', value:'folded'},
        {command:'select', target},
        {command:'set-context', preset:'foundations', depth:'two-hops'},
        {command:'set-display-scope', value:'context'}
      ]) await kgExecuteViewerCommand(command);
    }""", "module:test.m02_applications" if select_module else "concept:3.1")
    _fit_then_contract(page)
    selection = page.evaluate("kgViewerStateSnapshot().selection")
    published = page.evaluate("kgGlobalLayoutSnapshot()")
    camera = page.evaluate("[network.getViewPosition(),network.getScale()]")
    folded = "module::test.m02_applications"
    centre = page.evaluate("id => network.getPositions([id])[id]", folded)
    handle = page.locator('.kg-module-corner-control[data-module-id="test.m02_applications"]')
    if select_module:
        handle.click()
    else:
        page.locator("#kg_expand_context_modules").click()
        assert not page.evaluate("nodes.get().some(n => n.isModuleNode && !n.hidden)")
    assert page.evaluate("kgViewerStateSnapshot().selection") == selection
    assert page.evaluate("kgContextContractionSnapshot().active")
    assert page.locator("#kg_fit_apply").inner_text() == "Fit++"
    assert page.evaluate("[network.getViewPosition(),network.getScale()]") == camera
    assert handle.is_visible() and handle.inner_text() == "−"
    box = page.evaluate("kgExpandedModuleOutlineSnapshot().find(b => b.moduleId==='test.m02_applications')")
    assert (box["left"] + box["right"]) / 2 == pytest.approx(centre["x"], abs=1)
    assert (box["top"] + box["bottom"]) / 2 == pytest.approx(centre["y"], abs=1)
    # Drag the frame footer, then one of the visible concepts. Both gestures
    # must carry the group, with no movement of the camera or other nodes.
    def positions():
        return page.evaluate("network.getPositions(kgContextContractionSnapshot().nodeIds)")

    origin = positions()
    members = {"3.1", "2.1", "2.2"} & origin.keys()
    assert len(members) == 3
    for member in (False, True):
        start = page.evaluate("""member => {
          const frame = kgExpandedModuleOutlineSnapshot().find(b => b.moduleId==='test.m02_applications');
          const rect = network.canvas.frame.canvas.getBoundingClientRect();
          const pt = network.canvasToDOM(member ? network.getPositions(['3.1'])['3.1'] :
            {x:(frame.left + frame.right)/2, y:(frame.bottom + frame.contentBottom)/2});
          return [rect.left + pt.x, rect.top + pt.y];
        }""", member)
        before = positions()
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(start[0] - 24, start[1] + 12, steps=6)
        page.mouse.up()
        after = positions()
        assert page.evaluate("[network.getViewPosition(),network.getScale()]") == camera
        for axis in ("x", "y"):
            delta = after["3.1"][axis] - before["3.1"][axis]
            assert abs(delta) > 1
            for node in before:
                assert after[node][axis] - before[node][axis] == pytest.approx(
                    delta if node in members else 0, abs=1
                )
            centre[axis] += delta
    page.evaluate("window.fitExpanded = kgCaptureTutorialPresentation()")
    handle.click()
    assert page.evaluate("id => network.getPositions([id])[id]", folded) == pytest.approx(centre, abs=2)
    assert handle.inner_text() == "+"
    page.evaluate("kgRestoreTutorialPresentation(window.fitExpanded)")
    assert handle.inner_text() == "−"
    page.locator("#kg_fit_apply").click()
    assert page.evaluate("kgContextContractionSnapshot().active")
    assert not page.evaluate("kgExpandedModuleOutlineSnapshot()")
    assert not handle.is_visible()
    assert page.evaluate("kgGlobalLayoutSnapshot()") == published


def test_selection_leaving_fit_plus_frames_new_context(browser_graph):
    page = browser_graph.page
    browser_graph.click_concept("3.1")
    _close_tools_overlay(page)
    _fit_then_contract(page)
    page.evaluate("network.moveTo({position:{x:5000,y:5000},scale:0.1,animation:false})")
    page.evaluate("network.emit('click', {nodes:['2.2'], edges:[]})")
    assert not page.evaluate("kgContextContractionSnapshot().active")
    assert page.locator("#kg_fit_apply").inner_text() == "Fit++"
    assert page.evaluate("""() => ['2.2','1.1'].every(id => {
        const p = network.canvasToDOM(network.getPosition(id));
        const canvas = network.canvas.frame.canvas;
        return p.x > 0 && p.x < canvas.clientWidth && p.y > 0 && p.y < canvas.clientHeight;
    })""")


def test_fit_plus_background_edges_stay_inside_open_module(browser_graph):
    page = browser_graph.page
    _close_tools_overlay(page)
    page.evaluate("""async () => {
      for (const command of [
        {command:'set-all-module-representations', value:'folded'},
        {command:'select', target:'concept:2.2'},
        {command:'set-context', preset:'foundations', depth:'one-hop'}
      ]) await kgExecuteViewerCommand(command);
    }""")
    _fit_then_contract(page)
    page.locator("#kg_expand_context_modules").click()
    # 3.1 requires 2.1 within Applications. The same relation from 2.1
    # to 1.1 crosses the boundary and must stay hidden.
    assert page.evaluate("""() => edges.get().some(e => e.from === '3.1' && e.to === '2.1'
        && !e.hidden && e.color.opacity < 0.3)""")
    assert not page.evaluate("""() => edges.get().some(e => e.from === '2.1' && e.to === '1.1'
        && !e.hidden)""")


def test_fit_collision_boxes_follow_live_nodes(browser_graph):
    page = browser_graph.page
    browser_graph.click_concept("3.1")
    page.locator("#kg_context_depth_select").select_option("two-hops")
    page.locator("#kg_display_scope_select").select_option("context")
    browser_graph.open_control_section("kg_layouts_section")
    toggle = page.get_by_label("Show Fit++ collision boxes")
    assert not toggle.is_checked()
    toggle.check()
    _close_tools_overlay(page)

    def boxes():
        return page.evaluate("""() => {
          const rects = [], proto = CanvasRenderingContext2D.prototype;
          const draw = proto.strokeRect;
          proto.strokeRect = function(x, y, w, h) {
            if (Math.abs(w - 110 * 100 / 27) < 0.01) rects.push([x,y,w,h]);
            draw.call(this, x, y, w, h);
          };
          try { network.redraw(); } finally { proto.strokeRect = draw; }
          return rects;
        }""")

    assert not boxes()
    _fit_then_contract(page)
    assert len(boxes()) == len(page.evaluate("kgContextContractionSnapshot().nodeIds"))
    page.evaluate("network.moveNode('3.1', 777, 888)")
    scale = 100 / 27
    expected = [777 - 55 * scale, 888 - 35 * scale, 110 * scale, 120 * scale]
    assert any(rect == pytest.approx(expected) for rect in boxes())
    page.locator("#kg_context_depth_select").select_option("three-hops")
    assert not boxes()

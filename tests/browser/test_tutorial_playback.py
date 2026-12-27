import pytest
from playwright.sync_api import expect

from conftest import _open_browser_graph, _open_browser_graph_page


def _tutorial_state(page):
    return page.evaluate("""() => ({
      playback: window.kgTutorialPlaybackSnapshot(),
      presentation: window.kgCaptureTutorialPresentation()
    })""")


def _open_tutorial(graph, tutorial_id="viewer-tour"):
    page = graph.page
    if page.locator("#kg_controls").evaluate("el => el.classList.contains('kg-hidden')"):
        page.locator("#kg_controls_toggle").click()
    graph.open_control_section("kg_tutorials_section")
    page.locator(f'[data-tutorial-id="{tutorial_id}"]').click()
    return page


def _assert_block_pointer_matches(page, expected_target, index):
    if not expected_target.startswith("details:block:"):
        return
    block_id = expected_target.removeprefix("details:block:")
    geometry = page.evaluate(
        """blockId => {
          const block = document.querySelector(
            '#info_panel [data-content-block-id="' + CSS.escape(blockId) + '"]'
          );
          const rect = block.getBoundingClientRect();
          return {block: {x: rect.x, y: rect.y, width: rect.width, height: rect.height},
                  halo: kgTutorialPointerSnapshot().halo};
        }""",
        block_id,
    )
    for key in ["x", "y", "width", "height"]:
        assert geometry["halo"][key] == pytest.approx(
            geometry["block"][key], abs=2
        ), (index, expected_target, key, geometry)


def _assert_elements_do_not_overlap(page, first_selector, second_selector):
    overlap = page.evaluate(
        """selectors => {
          const first = document.querySelector(selectors[0]).getBoundingClientRect();
          const second = document.querySelector(selectors[1]).getBoundingClientRect();
          return Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left)) *
            Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
        }""",
        [first_selector, second_selector],
    )
    assert overlap == 0


def test_tutorial_introduction_does_not_change_the_view(browser_graph):
    page = browser_graph.page
    baseline = page.evaluate("window.kgCaptureTutorialPresentation()")

    _open_tutorial(browser_graph)

    assert page.locator("#kg_tutorial_intro_title").inner_text() == "Using PhysicsKG"
    assert "selection" in page.locator("#kg_tutorial_intro_summary").inner_text()
    assert page.locator("#kg_tutorial_start").is_visible()
    assert "guided tour" in page.locator("#kg_tutorial_guidance").inner_text().lower()
    assert "operate the viewer" in page.locator("#kg_tutorial_guidance").inner_text().lower()
    assert "press start, then next" in page.locator(
        "#kg_tutorial_guidance"
    ).inner_text().lower()
    after = page.evaluate("window.kgCaptureTutorialPresentation()")
    assert after["selection"] == baseline["selection"]
    assert after["contextRule"] == baseline["contextRule"]
    assert after["displayScope"] == baseline["displayScope"]
    assert after["moduleRepresentation"] == baseline["moduleRepresentation"]


def test_quick_start_can_launch_the_guided_tutorial(browser_graph):
    page = browser_graph.page
    page.evaluate("window.kgShowSplash()")

    page.locator("#kg_splash_start_tutorial").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )

    assert page.locator("#kg_splash_dialog").evaluate("dialog => !dialog.open")
    assert page.evaluate("kgTutorialPlaybackSnapshot().tutorialId") == "viewer-tour"
    guidance = page.locator("#kg_tutorial_first_step_guidance")
    expect(guidance).to_be_visible()
    expect(guidance).to_contain_text("Hover or tap to inspect.")


def test_tutorial_query_parameter_starts_playback_directly(browser_graph):
    page = browser_graph.page
    page.goto(
        browser_graph.output_path.as_uri() + "?tutorial=viewer-tour",
        wait_until="domcontentloaded",
    )
    page.wait_for_function(
        "() => typeof kgTutorialPlaybackSnapshot === 'function' && "
        "!kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )

    assert page.locator("#kg_splash_dialog").evaluate("dialog => !dialog.open")
    assert page.evaluate("new URL(location.href).searchParams.get('tutorial')") == "viewer-tour"
    assert page.locator("#kg_tutorial_first_step_guidance").is_visible()


def test_named_tutorial_exposes_a_direct_launch_link(repo_browser_graph):
    page = _open_tutorial(repo_browser_graph, "time-dilation-short")
    assert page.locator("#kg_tutorial_list [data-tutorial-id]").evaluate_all(
        "buttons => buttons.map(button => button.dataset.tutorialId)"
    ) == ["using-physicskg", "mass-energy-short", "time-dilation-short"]
    url = page.locator("#kg_tutorial_launch_link").get_attribute("href")
    assert "tutorial=time-dilation-short" in url
    assert "#" not in url
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function(
        "() => typeof kgTutorialPlaybackSnapshot === 'function' && "
        "!kgTutorialPlaybackSnapshot().transitioning && kgTutorialPlaybackSnapshot().stepIndex === 0",
        timeout=30000,
    )
    assert page.evaluate("kgTutorialPlaybackSnapshot().tutorialId") == "time-dilation-short"


def test_phone_expanded_tutorial_module_stays_above_narration(mobile_repo_browser_graph):
    page = _open_tutorial(mobile_repo_browser_graph, "using-physicskg")
    reveal_index = page.evaluate("""() => tutorialData.find(t => t.tutorial_id === 'using-physicskg')
      .steps.findIndex(s => s.step_id === 'reveal-the-concepts')""")
    page.locator("#kg_tutorial_start").click()
    for index in range(reveal_index + 1):
        page.wait_for_function(
            "index => !kgTutorialPlaybackSnapshot().transitioning && kgTutorialPlaybackSnapshot().stepIndex === index",
            arg=index,
        )
        if index < reveal_index:
            page.locator("#kg_tutorial_next").click()
    page.wait_for_function("""() => {
      const bounds = kgModuleFootprint('sr.relativistic_mechanics');
      const canvas = document.querySelector('#mynetwork canvas').getBoundingClientRect();
      const bottom = network.canvasToDOM({x: bounds.x, y: bounds.bottom}).y + canvas.top;
      const top = network.canvasToDOM({x: bounds.x, y: bounds.top}).y + canvas.top;
      const card = document.querySelector('#kg_tutorial_narration').getBoundingClientRect();
      const status = document.querySelector('#kg_graph_status').getBoundingClientRect();
      return bottom <= card.top && top >= status.bottom;
    }""")


def test_phone_landscape_requests_portrait(mobile_repo_browser_graph):
    page = mobile_repo_browser_graph.page
    page.emulate_media(media="screen")
    page.set_viewport_size({"width": 844, "height": 390})
    assert page.locator("#kg_portrait_notice").is_visible()
    page.set_viewport_size({"width": 390, "height": 844})
    assert page.locator("#kg_portrait_notice").is_hidden()


def test_tutorial_next_back_and_exit_restore_the_baseline(browser_graph):
    page = browser_graph.page
    page.evaluate("""async () => {
      await window.kgExecuteViewerCommand({command: 'select', target: 'concept:1.1'});
      await window.kgExecuteViewerCommand({
        command: 'set-context', preset: 'prerequisites', depth: 'one-hop'
      });
    }""")
    baseline = page.evaluate("window.kgCaptureTutorialPresentation()")
    _open_tutorial(browser_graph)

    page.locator("#kg_tutorial_start").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )
    state = _tutorial_state(page)
    assert state["playback"]["active"] is True
    assert state["playback"]["stepIndex"] == 0
    assert state["presentation"]["selection"] == {"type": "concept", "id": "2.1"}
    assert page.locator("#kg_tutorial_progress").inner_text() == "1 / 6"
    assert page.locator("#kg_tutorial_next").inner_text() == "Next"
    assert page.locator("body").evaluate("el => el.classList.contains('kg-tutorial-active')")
    assert page.locator("#kg_app_header").evaluate("el => el.inert")
    pointer = page.evaluate("window.kgTutorialPointerSnapshot()")
    assert pointer["visible"] is True
    assert pointer["target"] == "graph:concept:2.1"
    assert "Beta" in pointer["label"]

    page.locator("#kg_tutorial_next").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 1"
    )
    state = _tutorial_state(page)
    assert state["presentation"]["contextRule"]["preset"] == "uses"
    assert state["presentation"]["contextRule"]["depth"] == "two-hops"
    pointer = page.evaluate("window.kgTutorialPointerSnapshot()")
    assert pointer["target"] == "control:context"
    context_box = page.locator("#kg_context_preset_select").bounding_box()
    assert context_box is not None
    assert context_box["x"] <= pointer["x"] <= context_box["x"] + context_box["width"]
    assert context_box["y"] <= pointer["y"] <= context_box["y"] + context_box["height"]

    page.locator("#kg_tutorial_next").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 2"
    )
    assert _tutorial_state(page)["presentation"]["displayScope"] == "context"

    page.locator("#kg_tutorial_back").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 1"
    )
    state = _tutorial_state(page)
    assert state["presentation"]["displayScope"] == baseline["displayScope"]
    assert state["presentation"]["selection"] == {"type": "concept", "id": "2.1"}
    assert state["presentation"]["contextRule"]["preset"] == "uses"

    page.locator("#kg_tutorial_exit").click()
    page.wait_for_function("() => !kgTutorialPlaybackSnapshot().active")
    restored = page.evaluate("window.kgCaptureTutorialPresentation()")
    for key in [
        "selection", "contextRule", "displayScope", "moduleRepresentation",
        "workspaceSplitPercent", "search", "url", "historyState",
    ]:
        assert restored[key] == baseline[key]
    assert page.locator("#kg_tutorial_narration").is_hidden()
    assert page.locator("#kg_tutorial_pointer").is_hidden()
    assert not page.locator("body").evaluate("el => el.classList.contains('kg-tutorial-active')")
    assert not page.locator("#kg_app_header").evaluate("el => el.inert")


def test_tutorial_ignores_rapid_next_presses(browser_graph):
    page = _open_tutorial(browser_graph)
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )

    page.locator("#kg_tutorial_next").evaluate("button => { button.click(); button.click(); }")
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 1"
    )

    assert page.locator("#kg_tutorial_progress").inner_text() == "2 / 6"
    assert page.locator("#kg_tutorial_step_title").inner_text() == "Choose a Context"


def test_tutorial_hides_the_previous_pointer_during_step_preparation(browser_graph):
    page = _open_tutorial(browser_graph)
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )
    assert page.evaluate("kgTutorialPointerSnapshot().visible") is True

    # Hold this fixture's preparation wait explicitly. A separate browser call
    # can miss its 80 ms window when the parallel workers are busy.
    page.evaluate("""() => {
      const schedule = window.setTimeout;
      window.setTimeout = (callback, delay, ...args) => {
        if (delay === 80) {
          window.__resumePreparation = () => {
            window.setTimeout = schedule;
            schedule(callback, 0, ...args);
          };
          return 0;
        }
        return schedule(callback, delay, ...args);
      };
    }""")
    page.locator("#kg_tutorial_next").click()
    page.wait_for_function("() => typeof window.__resumePreparation === 'function'")
    assert page.evaluate("kgTutorialPlaybackSnapshot().transitioning") is True
    assert page.evaluate("kgTutorialPointerSnapshot().visible") is False
    page.evaluate("() => window.__resumePreparation()")

    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 1"
    )
    assert page.evaluate("kgTutorialPointerSnapshot().target") == "control:context"


def test_completed_relayout_pointer_does_not_linger(repo_browser_graph):
    page = repo_browser_graph.page
    steps = page.evaluate("tutorialData.find(t => t.tutorial_id === 'using-physicskg').steps")
    preview_index = next(index for index, step in enumerate(steps)
                         if step["step_id"] == "expand-and-arrange")
    page.evaluate("index => { void kgStartTutorial('using-physicskg', {startIndex: index}); }", preview_index)
    page.wait_for_function(
        "() => kgTutorialPointerSnapshot().target === 'control:expand-context' && "
        "kgTutorialPointerSnapshot().visible",
        timeout=30000,
    )
    assert page.evaluate("kgTutorialPlaybackSnapshot().stepIndex") == preview_index
    assert page.locator("#kg_tutorial_next").is_disabled()
    wait_for_card = (
        "index => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === index"
    )
    page.wait_for_function(wait_for_card, arg=preview_index, timeout=30000)

    pointer = page.evaluate("kgTutorialPointerSnapshot()")
    assert pointer["target"] == "control:fit"
    assert pointer["visible"] is False
    assert page.evaluate("kgViewerStateSnapshot().selection.id") == (
        "sr.momentum_four_vector"
    )

    page.locator("#kg_tutorial_next").click()
    page.wait_for_function(wait_for_card, arg=preview_index + 1, timeout=30000)
    assert page.evaluate("kgViewerStateSnapshot().selection.id") == "sr.mass_energy_equivalence"
    page.locator("#kg_tutorial_next").click()
    page.wait_for_function("kgTutorialPointerSnapshot().target === 'details:graphic'")
    pointer = page.evaluate("kgTutorialPointerSnapshot()")
    assert pointer["target"] == "details:graphic"
    assert pointer["visible"] is True


def test_tutorial_pointer_halo_tracks_a_resolved_target(browser_graph):
    page = _open_tutorial(browser_graph)
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )

    pointer = page.evaluate("window.kgTutorialPointerSnapshot()")
    assert pointer["visible"] is True
    assert pointer["halo"]["width"] > 0
    assert pointer["halo"]["height"] > 0
    assert page.locator("#kg_tutorial_target_description").inner_text().startswith("Target:")

    page.evaluate("network.moveTo({scale: network.getScale() * 1.1, animation: false})")
    page.wait_for_timeout(50)
    moved = page.evaluate("window.kgTutorialPointerSnapshot()")
    assert moved["target"] == pointer["target"]
    assert moved["visible"] is True


def test_guided_playback_blocks_viewer_interaction_centrally(browser_graph):
    page = _open_tutorial(browser_graph)
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )
    before = page.evaluate("window.kgCaptureTutorialPresentation()")

    page.locator(".kg-module-corner-control:visible").first.click(force=True)
    page.locator("#kg_view_select").click(force=True)

    after = page.evaluate("window.kgCaptureTutorialPresentation()")
    assert after["selection"] == before["selection"]
    assert after["moduleRepresentation"] == before["moduleRepresentation"]
    assert page.locator("#kg_view_select").evaluate(
        "el => getComputedStyle(el).cursor"
    ) == "not-allowed"
    assert page.locator("#kg_tutorial_next").evaluate(
        "el => getComputedStyle(el).cursor"
    ) == "pointer"


@pytest.fixture(params=[False, True], ids=["mouse", "touch"])
def tutorial_inspection_graph(request, playwright_browser, fast_browser_fixture_output):
    playwright_api, browser = playwright_browser
    touch = request.param
    options = {
        "viewport": {"width": 430, "height": 932}, "has_touch": True, "is_mobile": True,
    } if touch else {}
    with _open_browser_graph(playwright_api, browser, fast_browser_fixture_output, context_options=options) as graph:
        yield graph, touch


def test_guided_graph_inspection_preserves_the_card_and_view(tutorial_inspection_graph):
    graph, touch = tutorial_inspection_graph
    page = graph.page
    page.evaluate("""touch => {
      const steps = tutorialData.find(route => route.tutorial_id === 'viewer-tour').steps;
      steps[0].prepare = [{command:'set-module-representation', target:'module:test.m01_foundations', value:'folded'}];
      if (touch) steps[0].prepare.push({command:'set-view', value:'graph'});
      steps[1].action = {command:'show-graph-concept-hover', target:'concept:2.1'};
      delete steps[1].pointer;
    }""", touch)
    _open_tutorial(graph)
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function("!kgTutorialPlaybackSnapshot().transitioning")
    # Frame the fixture's two targets above the narration before testing the lock.
    page.evaluate("""() => {
      const [a, b] = Object.values(network.getPositions(['2.1', 'module::test.m01_foundations']));
      network.moveTo({position: {x:(a.x+b.x)/2, y:(a.y+b.y)/2},
        scale: network.getScale()*0.55, offset:{x:0,y:-100}, animation:false});
    }""")
    before = _tutorial_state(page)
    pointer_before = page.evaluate("kgTutorialPointerSnapshot()")

    def node_point(node_id):
        point = page.evaluate("""id => {
          const canvas = document.querySelector('#mynetwork canvas').getBoundingClientRect();
          const point = network.canvasToDOM(network.getPositions([id])[id]);
          const x = canvas.left + point.x, y = canvas.top + point.y;
          const hit = document.elementFromPoint(x, y);
          return {x, y, hit: hit?.id, hitClass: hit?.className};
        }""", node_id)
        assert point["hit"] == "kg_graph_surface", (node_id, point)
        return point

    tooltip = page.locator("#kg_node_tooltip")
    module_point = node_point("module::test.m01_foundations")
    if touch:
        client = page.context.new_cdp_session(page)
        try:
            client.send("Input.dispatchTouchEvent", {
                "type": "touchStart",
                "touchPoints": [{"x": module_point["x"], "y": module_point["y"], "id": 1}],
            })
            for x in [module_point["x"] + 40, module_point["x"]]:
                client.send("Input.dispatchTouchEvent", {
                    "type": "touchMove",
                    "touchPoints": [{"x": x, "y": module_point["y"], "id": 1}],
                })
            client.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        finally:
            client.detach()
        expect(tooltip).to_be_hidden()
    inspect = page.touchscreen.tap if touch else page.mouse.move
    for point, title in [(node_point("2.1"), "Beta"), (module_point, "Foundations")]:
        inspect(point["x"], point["y"])
        expect(tooltip.locator(".kg-tooltip-title")).to_contain_text(title)
    edge_point = page.evaluate("""() => {
      const canvas = document.querySelector('#mynetwork canvas').getBoundingClientRect();
      for (const edge of edges.get().filter(edge => !edge.hidden && edge.kgHoverable !== false)) {
        for (const fraction of [0.5, 0.35, 0.65]) {
          const point = network.canvasToDOM(network.body.edges[edge.id].edgeType.getPoint(fraction));
          const x = canvas.left + point.x, y = canvas.top + point.y;
          if (network.getNodeAt(point) == null && network.getEdgeAt(point) === edge.id &&
              document.elementFromPoint(x, y)?.id === 'kg_graph_surface') {
            return {x, y};
          }
        }
      }
      return null;
    }""")
    assert edge_point is not None
    inspect(edge_point["x"], edge_point["y"])
    expect(tooltip.locator(".kg-edge-tooltip-title")).to_be_visible()
    if touch:
        _assert_elements_do_not_overlap(page, "#kg_node_tooltip", "#kg_tutorial_narration")
        inspect(edge_point["x"], edge_point["y"])
        expect(tooltip).to_be_hidden()
    else:
        assert page.locator("#kg_graph_surface").evaluate("el => getComputedStyle(el).cursor") == "help"
        page.mouse.click(edge_point["x"], edge_point["y"])
        page.mouse.wheel(0, 300)
        page.mouse.down()
        page.mouse.move(module_point["x"] + 60, module_point["y"] + 35, steps=5)
        page.mouse.up()
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    assert _tutorial_state(page) == before
    assert page.evaluate("kgTutorialPointerSnapshot()") == pointer_before

    page.locator("#kg_tutorial_next").click()
    page.wait_for_function("!kgTutorialPlaybackSnapshot().transitioning && kgTutorialPlaybackSnapshot().stepIndex === 1")
    expect(tooltip.locator(".kg-tooltip-title")).to_contain_text("Beta")
    module_point = node_point("module::test.m01_foundations")
    inspect(module_point["x"], module_point["y"])
    expect(tooltip.locator(".kg-tooltip-title")).to_contain_text("Beta")
    page.locator("#kg_tutorial_next").click()
    page.wait_for_function("!kgTutorialPlaybackSnapshot().transitioning && kgTutorialPlaybackSnapshot().stepIndex === 2")
    expect(tooltip).to_be_hidden()


@pytest.mark.parametrize("fixture_name", ["repo_browser_graph", "mobile_repo_browser_graph"])
def test_guided_block_symbol_preview_is_read_only(request, fixture_name):
    graph = request.getfixturevalue(fixture_name)
    touch = fixture_name == "mobile_repo_browser_graph"
    page = graph.page
    page.evaluate("""() => {
      const step = tutorialData.find(route => route.tutorial_id === 'using-physicskg').steps[0];
      step.prepare = [{command:'set-view', value:'details'}];
      step.action = {command:'select', target:'concept:sr.vector_potential'};
      delete step.pointer;
    }""")
    _open_tutorial(graph, "using-physicskg")
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function("!kgTutorialPlaybackSnapshot().transitioning")
    block = page.locator('#info_panel [data-content-block-id="sr.vector_potential.definition"]')
    block.evaluate("el => el.open = true")
    symbol = block.locator('.kg-block-symbol[data-symbol-id="sr.raised_four_potential"]')
    symbol.scroll_into_view_if_needed()
    before = _tutorial_state(page)
    preview = page.locator("#kg_concept_preview")

    symbol.dispatch_event("pointerover", {"pointerType": "touch"})
    expect(preview).to_be_hidden()
    if touch:
        symbol.tap(force=True)
    else:
        symbol.hover()
    expect(preview.locator(".concept-preview-title")).to_have_text(
        "Electromagnetic four-potential (raised index)"
    )
    expect(preview.locator(".concept-preview-excerpt")).to_contain_text(
        "The contravariant electromagnetic potential"
    )
    assert preview.evaluate("el => el.inert")
    expect(preview.locator("button, summary")).to_have_count(0)
    if touch:
        _assert_elements_do_not_overlap(page, "#kg_concept_preview", "#kg_tutorial_narration")
        symbol.tap(force=True)
        expect(preview).to_be_hidden()
        symbol.tap(force=True)
        expect(preview).to_be_visible()
    else:
        assert symbol.evaluate("el => getComputedStyle(el).cursor") == "help"
        symbol.click(force=True)
    assert _tutorial_state(page) == before
    assert preview.evaluate("el => el.inert")

    page.locator("#kg_tutorial_explore").click()
    expect(preview).to_be_hidden()


@pytest.mark.parametrize("viewport", [(1280, 900), (390, 844)])
def test_explore_here_releases_interaction_and_resume_restores_the_step(browser_graph, viewport):
    browser_graph.page.set_viewport_size({"width": viewport[0], "height": viewport[1]})
    page = _open_tutorial(browser_graph)
    workspace_bottom = page.locator("#kg_workspace").bounding_box()["y"] + page.locator("#kg_workspace").bounding_box()["height"]
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 0"
    )
    checkpoint = page.evaluate("window.kgCaptureTutorialPresentation()")
    pointer_target = page.evaluate("window.kgTutorialPointerSnapshot().target")

    page.locator("#kg_tutorial_explore").click()
    assert page.evaluate("kgTutorialPlaybackSnapshot().exploring") is True
    assert page.locator("#kg_tutorial_explore").is_visible()
    for selector in ["#kg_tutorial_commentary", "#kg_tutorial_back", "#kg_tutorial_next", "#kg_tutorial_exit"]:
        assert page.locator(selector).is_hidden()
    assert not page.locator("body").evaluate("el => el.classList.contains('kg-tutorial-phone-docked')")
    page.wait_for_function("bottom => Math.abs(document.querySelector('#kg_workspace').getBoundingClientRect().bottom - bottom) < 2", arg=workspace_bottom)
    assert not page.locator("#kg_app_header").evaluate("el => el.inert")
    assert page.locator("#kg_tutorial_pointer").is_hidden()

    page.evaluate(
        """() => kgExecuteViewerCommand(
          {command: "select", target: "concept:1.1"}, {origin: "user"}
        )"""
    )
    assert page.evaluate("kgViewerStateSnapshot().selection.id") == "1.1"

    page.locator("#kg_tutorial_explore").click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "!kgTutorialPlaybackSnapshot().exploring"
    )
    restored = page.evaluate("window.kgCaptureTutorialPresentation()")
    assert restored["selection"] == checkpoint["selection"]
    assert restored["contextRule"] == checkpoint["contextRule"]
    assert restored["displayScope"] == checkpoint["displayScope"]
    assert page.evaluate("window.kgTutorialPointerSnapshot().target") == pointer_target
    assert page.locator("#kg_app_header").evaluate("el => el.inert")


def test_details_step_spotlights_the_whole_authored_block(browser_graph):
    page = _open_tutorial(browser_graph)
    page.locator("#kg_tutorial_start").click()
    for step_index in range(1, 6):
        page.locator("#kg_tutorial_next").click()
        page.wait_for_function(
            "index => !kgTutorialPlaybackSnapshot().transitioning && "
            "kgTutorialPlaybackSnapshot().stepIndex === index",
            arg=step_index,
        )

    block = page.locator('[data-content-block-id="1.1.definition"]')
    assert block.evaluate("el => el.classList.contains('kg-tutorial-block-spotlight')")
    assert page.locator(".kg-tutorial-block-spotlight").count() == 1
    page.wait_for_function("() => Number(getComputedStyle(document.querySelector('#kg_tutorial_pointer')).opacity) <= 0.15")

    page.locator("#kg_tutorial_explore").click()
    assert page.locator(".kg-tutorial-block-spotlight").count() == 0


def test_tutorial_card_remains_operable_above_mobile_search(browser_graph):
    page = browser_graph.page
    page.set_viewport_size({"width": 390, "height": 844})
    _open_tutorial(browser_graph)
    page.locator("#kg_tutorial_start").click()

    for index in range(4):
        page.wait_for_function(
            "index => !kgTutorialPlaybackSnapshot().transitioning && "
            "kgTutorialPlaybackSnapshot().stepIndex === index",
            arg=index,
        )
        if index < 3:
            page.locator("#kg_tutorial_next").click()

    assert page.locator("#kg_search_section").evaluate("el => el.open")
    next_button = page.locator("#kg_tutorial_next")
    box = next_button.bounding_box()
    assert box is not None
    receiving_element = page.evaluate(
        """point => {
          const element = document.elementFromPoint(point.x, point.y);
          return element && element.closest('#kg_tutorial_next')
            ? 'tutorial-next'
            : element && (element.id || element.className || element.tagName);
        }""",
        {"x": box["x"] + box["width"] / 2, "y": box["y"] + box["height"] / 2},
    )
    assert receiving_element == "tutorial-next"
    next_button.click()
    page.wait_for_function(
        "() => !kgTutorialPlaybackSnapshot().transitioning && "
        "kgTutorialPlaybackSnapshot().stepIndex === 4"
    )






def test_revised_physics_equations_render_with_real_mathjax(repo_browser_graph, repo_browser_output):
    page = repo_browser_graph.page
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(repo_browser_output.as_uri(), wait_until="domcontentloaded")
    page.wait_for_function("() => typeof kgExecuteViewerCommand === 'function'")
    page.evaluate("kgExecuteViewerCommand({command:'set-view',value:'details'})")
    for concept, blocks in {
        "sr.momentum_four_vector": ["work_energy", "kinetic_limit"],
        "sr.mass_energy_equivalence": ["three_energies", "systems", "heated_box", "heating_calculation", "light_emission", "light_inertia"],
        "sr.time_dilation": ["light_clock_setup", "light_clock_derivation", "worked_comparison", "interval_derivation", "reciprocal"],
        "sr.proper_time": ["rate"],
        "sr.lorentz_transformations": ["boost_formula", "interval_condition", "interval_check"],
    }.items():
        page.evaluate(
            "id => kgExecuteViewerCommand({command: 'select', target: 'concept:' + id})",
            concept,
        )
        for block_id in blocks:
            block = page.locator(f'[data-content-block-id="{concept}.{block_id}"]')
            block.locator("mjx-container").first.wait_for(state="attached")
            assert block.locator("mjx-merror, [data-mjx-error]").count() == 0
            assert block.locator('mjx-container[display="true"]').evaluate_all(
                "elements => elements.every(e => !e.clientWidth || e.scrollWidth <= e.clientWidth + 2)"
            ), block_id


@pytest.mark.browser_full  # Dynamic fixture lookup bypasses automatic fixture classification.
@pytest.mark.parametrize("graph_fixture", ["repo_browser_graph", "mobile_repo_browser_graph"])
@pytest.mark.parametrize(
    "tutorial_id", [
        "using-physicskg", "time-dilation-short", "mass-energy-short",
    ]
)
def test_authored_route_walkthrough(request, graph_fixture, tutorial_id):
    graph = request.getfixturevalue(graph_fixture)
    page = _open_tutorial(graph, tutorial_id)
    baseline = page.evaluate("kgCaptureTutorialPresentation()")
    personal = page.evaluate("kgPersonalData.getSnapshot()")
    steps = page.evaluate("id => tutorialData.find(t => t.tutorial_id === id).steps", tutorial_id)
    short_routes = {
        "time-dilation-short": (10, "sr.reading_spacetime", "sr.time_dilation", "two-hops"),
        "mass-energy-short": (14, "sr.relativistic_mechanics", "sr.mass_energy_equivalence", "three-hops"),
    }
    short_route = short_routes.get(tutorial_id)
    if short_route:
        card_count, module, root, depth = short_route
        assert len(steps) == card_count
    interface_tour = tutorial_id == "using-physicskg"
    if interface_tour:
        assert len(steps) == 14
    page.locator("#kg_tutorial_start").click()
    for index, step in enumerate(steps):
        step_id = step["step_id"]
        if interface_tour and step_id == "choose-the-pane":
            actions = step["actions"]
            assert [item["action"]["value"] for item in actions] == ["both", "graph", "details"]
            assert [item["pause_ms"] for item in actions[:2]] == [2000, 2000]
            for view in ("both", "graph", "details"):
                page.wait_for_function("mode => kgViewerStateSnapshot().view === mode", arg=view)
        if interface_tour and step_id == "preview-a-concept":
            page.locator("#kg_node_tooltip").wait_for(state="visible")
            assert page.evaluate("kgViewerStateSnapshot().selection.type") == "module"
        page.wait_for_function("i => !kgTutorialPlaybackSnapshot().transitioning && kgTutorialPlaybackSnapshot().stepIndex === i", arg=index, timeout=30000)
        assert page.locator("#kg_tutorial_error").is_hidden(), (step["step_id"], page.locator("#kg_tutorial_error").inner_text())
        assert page.evaluate("kgViewerStateSnapshot().selection.type") != "none"
        selection = page.evaluate("kgViewerStateSnapshot().selection")
        if step_id in {"synchronise-teaching-tree", "open-a-reading-tree"}:
            # Both the heading and sync control should be in the readable
            # area after the graph opens and resizes the Details pane.
            assert page.locator("#info_panel .kg-reading-teaching").evaluate("""tree => {
                const panel = document.getElementById('info_panel');
                const header = panel.querySelector('.concept-sticky-header').getBoundingClientRect();
                const heading = tree.querySelector(':scope > summary').getBoundingClientRect();
                const sync = tree.querySelector('.kg-reading-sync').getBoundingClientRect();
                return tree.open && heading.top >= header.bottom - 1 &&
                    sync.bottom <= panel.getBoundingClientRect().bottom + 1;
            }"""), step_id
        if short_route:
            presentation = page.evaluate("kgCaptureTutorialPresentation()")
            assert presentation["view"] == "both"
            if index < 2:
                assert selection == {"type": "module", "id": module}
                assert presentation["moduleRepresentation"][module] == ("folded" if index == 0 else "expanded")
            else:
                assert selection == {"type": "concept", "id": root}
            if index >= 3:
                assert presentation["reading"]["synchronised"] == "teaching"
                assert presentation["contextRule"]["preset"] == "foundations"
                assert presentation["contextRule"]["depth"] == depth
                assert presentation["displayScope"] == "auto"
                assert page.evaluate("kgContextContractionSnapshot().active")
            action = step.get("action", {})
            if "block" in action:
                block_id = action["block"].removeprefix("block:")
                block = page.locator(f'.kg-reading-teaching [data-content-block-id="{block_id}"]').first
                assert block.evaluate("el => el.open"), block_id
                assert block.evaluate("""el => {
                    const panel = document.getElementById('info_panel');
                    const y = el.getBoundingClientRect().top;
                    return y >= panel.getBoundingClientRect().top && y < panel.getBoundingClientRect().bottom;
                }"""), block_id
                expected_position = action.get("target", f"concept:{root}").removeprefix("concept:")
                assert presentation["reading"]["position"] == expected_position
                assert page.evaluate("kgReadingMarkerSnapshot().conceptId") == expected_position
        if interface_tour:
            presentation = page.evaluate("kgCaptureTutorialPresentation()")
            if step_id == "see-the-whole-map":
                assert presentation["displayScope"] == "overview"
                assert presentation["view"] == "both"
            if step_id == "reveal-the-concepts":
                module = "sr.relativistic_mechanics"
                assert selection == {"type": "module", "id": module}
                assert presentation["moduleRepresentation"][module] == "expanded"
            if step_id == "preview-a-relationship":
                assert page.locator("#kg_node_tooltip").is_visible()
                assert selection["id"] == "sr.momentum_four_vector"
            if step_id == "grow-the-context":
                assert presentation["contextRule"]["depth"] == "two-hops"
                assert presentation["displayScope"] == "auto"
                assert any(node.startswith("module::") for node in page.evaluate("kgContextContractionSnapshot().nodeIds"))
            if step_id == "expand-and-arrange":
                assert not page.evaluate("kgExpandedModuleOutlineSnapshot()")
                assert not any(node.startswith("module::") for node in page.evaluate("kgContextContractionSnapshot().nodeIds"))
            if step_id == "find-by-search":
                assert selection["id"] == "sr.mass_energy_equivalence"
            if step_id in {"preview-a-relationship", "find-by-search"}:
                assert presentation["contextRule"]["preset"] == "foundations"
                depth = "one-hop" if step_id == "preview-a-relationship" else "two-hops"
                assert presentation["contextRule"]["depth"] == depth
                fit = page.evaluate("kgContextContractionSnapshot()")
                assert fit["active"]
                assert len(fit["nodeIds"]) > 2
                page.wait_for_function("network.getScale() >= 0.3", timeout=2000)
            if step_id == "inspect-details":
                graphic = page.locator("#info_panel > .content-block-graphic, #info_panel > .concept-figure").first
                assert graphic.evaluate("el => el.open")
                assert graphic.locator("svg, img").first.is_visible()
                clarification = page.locator(
                    '[data-content-block-id="sr.mass_energy_equivalence.light_emission"] details.optional-detail'
                ).first
                assert clarification.evaluate("el => el.open")
                assert clarification.locator("summary").first.is_visible()
            if step_id in {"open-a-reading-tree", "open-a-reading-support"}:
                assert presentation["view"] == "both"
                assert presentation["reading"]["synchronised"] == "teaching"
                assert presentation["contextRule"]["depth"] == "three-hops"
                assert page.evaluate("kgContextContractionSnapshot().active")
            if step_id == "open-a-reading-support":
                assert selection["id"] == "sr.mass_energy_equivalence"
                assert page.evaluate("kgReadingMarkerSnapshot().conceptId") == "sr.momentum_four_vector"
                page.locator("#kg_tutorial_explore").click()
                page.evaluate("kgExecuteViewerCommand({command:'select',target:'concept:sr.proper_time'})")
                page.locator("#kg_tutorial_explore").click()
                page.wait_for_function("!kgTutorialPlaybackSnapshot().transitioning")
                restored = page.evaluate("kgCaptureTutorialPresentation()")
                for key in ("selection", "contextRule", "view", "displayScope",
                            "contextFit", "moduleRepresentation", "reading"):
                    assert restored[key] == presentation[key], key
            if step_id == "try-study-questions":
                assert page.locator("#info_panel .study-questions").evaluate("el => el.open")
        pointer = (step.get("actions") or [step])[-1].get("pointer", {}).get("target")
        if step.get("demonstrate", True):
            if pointer:
                assert page.evaluate("kgTutorialPointerSnapshot().target") == pointer, step["step_id"]
                _assert_block_pointer_matches(page, pointer, step["step_id"])
            elif short_route and index == 2:
                assert page.evaluate("kgTutorialPointerSnapshot().target") == f"graph:concept:{root}"
                assert page.evaluate("kgTutorialPointerSnapshot().visible")
            elif short_route and "block" in step.get("action", {}):
                assert page.evaluate("kgTutorialPointerSnapshot().target") == f"details:reading-block:teaching:{block_id}"
                assert page.locator("#kg_tutorial_pointer").is_visible()
        else:
            assert not page.evaluate("kgTutorialPointerSnapshot().visible"), step["step_id"]
        if index + 1 < len(steps):
            page.locator("#kg_tutorial_next").click()
    assert page.locator("#kg_tutorial_next").is_disabled()
    assert page.evaluate("kgPersonalData.getSnapshot()") == personal
    page.locator("#kg_tutorial_exit").click()
    page.wait_for_function("!kgTutorialPlaybackSnapshot().active")
    restored = page.evaluate("kgCaptureTutorialPresentation()")
    for key in ("selection", "contextRule", "displayScope", "view", "moduleRepresentation", "details"):
        assert restored[key] == baseline[key], key


@pytest.fixture
def tutorial_copy_graph(fast_repo_browser_output, playwright_browser):
    # Copying a voiced tutorial fetches the recordings before saving to IndexedDB.
    # Chromium blocks those requests from file URLs.
    from functools import partial
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
    from threading import Thread

    api, browser = playwright_browser
    viewer = fast_repo_browser_output
    handler = partial(SimpleHTTPRequestHandler, directory=viewer.parent)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, browser.new_context() as context:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/{viewer.name}"
            with _open_browser_graph_page(api, context, viewer, url=url) as graph:
                yield graph
        finally:
            server.shutdown()
            thread.join()


@pytest.mark.browser_full
@pytest.mark.parametrize("width", [390, 1280])
def test_show_on_copy_points_to_selection_without_an_explicit_target(tutorial_copy_graph, width):
    page = tutorial_copy_graph.page
    page.set_viewport_size({"width": width, "height": 900})
    page.emulate_media(reduced_motion="reduce")
    page.evaluate("""() => {
        const card = tutorialData.find(route => route.tutorial_id === 'time-dilation-short').steps[2];
        card.demonstrate = false;
        delete card.pointer;
    }""")
    _open_tutorial(tutorial_copy_graph, "time-dilation-short")
    page.locator("#kg_tutorial_intro_copy").click()
    page.locator("#kg_tutorial_editor_card").select_option("2")
    expect(page.locator("#kg_tutorial_editor_voice_remove")).to_be_enabled()
    assert page.locator("#kg_tutorial_editor_demonstrate").input_value() == "hide"
    page.locator("#kg_tutorial_editor_demonstrate").select_option("show")
    page.locator("#kg_tutorial_editor_from").click()
    page.wait_for_function(
        "kgTutorialPlaybackSnapshot().stepIndex === 2 && !kgTutorialPlaybackSnapshot().transitioning",
        timeout=30000,
    )
    assert page.locator("#kg_tutorial_error").is_hidden()
    pointer = page.evaluate("kgTutorialPointerSnapshot()")
    assert pointer["target"] == "graph:concept:sr.time_dilation"
    assert pointer["visible"]
    page.locator("#kg_tutorial_next").click()
    page.wait_for_function("kgTutorialPlaybackSnapshot().stepIndex === 3 && !kgTutorialPlaybackSnapshot().transitioning")
    page.locator("#kg_tutorial_back").click()
    page.wait_for_function("kgTutorialPlaybackSnapshot().stepIndex === 2 && !kgTutorialPlaybackSnapshot().transitioning")
    assert page.evaluate("kgTutorialPointerSnapshot().target") == "graph:concept:sr.time_dilation"


@pytest.mark.browser_full
@pytest.mark.parametrize("graph_fixture", ["repo_browser_graph", "mobile_repo_browser_graph"])
def test_tour_back_from_search_keeps_foundations_on_canvas(request, graph_fixture):
    page = _open_tutorial(request.getfixturevalue(graph_fixture), "using-physicskg")
    wait_for_card = """index => !kgTutorialPlaybackSnapshot().transitioning
        && kgTutorialPlaybackSnapshot().stepIndex === index"""
    page.locator("#kg_tutorial_start").click()
    for index in range(9):
        page.wait_for_function(wait_for_card, arg=index, timeout=30000)
        if index < 8:
            page.locator("#kg_tutorial_next").click()
    for index in (7, 6, 5, 4):
        page.locator("#kg_tutorial_back").click()
        page.wait_for_function(wait_for_card, arg=index, timeout=30000)
    assert page.locator("#kg_tutorial_error").is_hidden()
    # A deferred camera restore can still run after the card has settled.
    page.wait_for_timeout(350)
    state = page.evaluate("""() => {
        const id = 'sr.momentum_four_vector';
        const canvas = document.querySelector('#mynetwork canvas').getBoundingClientRect();
        const point = network.canvasToDOM(network.getPositions([id])[id]);
        return {view:kgViewerStateSnapshot().view, camera:kgCaptureTutorialPresentation().camera,
            visible:!nodes.get(id).hidden && point.x >= 0 && point.y >= 0 &&
                point.x < canvas.width && point.y < canvas.height,
            point, viewport:{width:canvas.width,height:canvas.height}};
    }""")
    assert state["view"] == "graph"
    assert state["visible"], state


@pytest.mark.parametrize('width', [1280, 390])
def test_guided_details_allow_hover_and_reading_without_navigation(browser_graph, width):
    page = browser_graph.page
    page.set_viewport_size({'width': width, 'height': 932})
    _open_tutorial(browser_graph)
    page.locator('#kg_tutorial_start').click()
    page.wait_for_function('!kgTutorialPlaybackSnapshot().transitioning')
    panel = page.locator('#info_panel')
    assert not panel.evaluate('e=>e.inert')
    before = page.evaluate('kgPersonalData.getSnapshot()')
    selection = page.evaluate('kgViewerStateSnapshot().selection')
    clarification = page.locator('#info_panel details.optional-detail').first
    clarification.evaluate("e=>{let p=e.parentElement;while(p){if(p.tagName==='DETAILS')p.open=true;p=p.parentElement;}}")
    clarification.locator(':scope > summary').click()
    assert clarification.evaluate('e=>e.open')
    link = clarification.locator('.concept-link').first
    preview = page.locator('#kg_concept_preview')
    link.dispatch_event('pointerover', {'pointerType': 'touch'})
    expect(preview).to_be_hidden()
    link.hover(force=True)
    expect(preview).to_be_visible()
    expect(preview.locator('.concept-preview-title')).to_contain_text('Alpha')
    expect(preview.locator('button, summary')).to_have_count(0)
    assert link.evaluate('el => getComputedStyle(el).cursor') == 'help'
    link.click(force=True)
    assert page.evaluate('kgViewerStateSnapshot().selection') == selection
    page.locator('#kg_tutorial_narration').hover()
    expect(preview).to_be_hidden()
    checkbox = panel.locator('.content-block-read-toggle').first
    assert checkbox.is_disabled()
    checkbox.click(force=True)
    assert page.evaluate('kgPersonalData.getSnapshot()') == before
    initial_font = panel.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)')
    graph_scale = page.evaluate('network.getScale()')
    panel.evaluate('''e=>e.dispatchEvent(new WheelEvent('wheel', {
      bubbles:true, cancelable:true, ctrlKey:true, deltaY:-100
    }))''')
    assert panel.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)') > initial_font
    wheel_font = panel.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)')
    panel.evaluate('''panel=>{
      function touches(distance) {
        return [0,1].map(i=>new Touch({identifier:i, target:panel,
          clientX:100+i*distance, clientY:200}));
      }
      panel.dispatchEvent(new TouchEvent('touchstart', {
        bubbles:true, cancelable:true, touches:touches(100)}));
      panel.dispatchEvent(new TouchEvent('touchmove', {
        bubbles:true, cancelable:true, touches:touches(150)}));
      panel.dispatchEvent(new TouchEvent('touchend', {
        bubbles:true, cancelable:true, touches:[]}));
    }''')
    assert panel.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)') > wheel_font
    assert page.evaluate('network.getScale()') == pytest.approx(graph_scale)
    panel.evaluate('''e=>{
      e.querySelector('.concept-sticky-header').insertAdjacentHTML('afterend',
        '<p id="tutorial-select-text">Readable tutorial paragraph.</p>' +
        '<mjx-container id="tutorial-wide-equation" display="true"><svg style="width:1400px;height:40px"></svg></mjx-container>');
      window.dispatchEvent(new Event('resize'));
    }''')
    page.locator('#tutorial-select-text').dblclick(position={'x':40,'y':10})
    assert page.evaluate('getSelection().toString().length') > 0
    equation = page.locator('#tutorial-wide-equation')
    equation.scroll_into_view_if_needed()
    box = equation.bounding_box()
    page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
    page.mouse.wheel(160, 0)
    page.wait_for_function('document.querySelector("#tutorial-wide-equation").scrollLeft > 0')
    old_top = panel.evaluate('e=>e.scrollTop')
    page.mouse.wheel(0, 160)
    page.wait_for_function('top=>document.querySelector("#info_panel").scrollTop>top', arg=old_top)
    assert page.evaluate('kgViewerStateSnapshot().selection') == selection
    checkbox.locator('xpath=ancestor::details[1]').evaluate('e=>e.open=true')
    locked_bottom = checkbox.locator('xpath=ancestor::details[1]').locator(
        ':scope > .kg-content-body > .kg-content-footer .content-block-read-toggle')
    locked_bottom.wait_for(state='attached')
    assert locked_bottom.is_disabled()
    page.locator('#kg_tutorial_explore').click()
    checkbox.locator('xpath=ancestor::details[1]').evaluate('e=>e.open=true')
    page.wait_for_function("!document.querySelector('#info_panel .content-block-read-toggle').disabled")
    assert not checkbox.is_disabled()
    bottom = checkbox.locator('xpath=ancestor::details[1]').locator(
        ':scope > .kg-content-body > .kg-content-footer .content-block-read-toggle')
    assert bottom.get_attribute('aria-disabled') != 'true'
    assert bottom.get_attribute('tabindex') != '-1'
    bottom.focus()
    assert bottom.evaluate('e=>e===document.activeElement')

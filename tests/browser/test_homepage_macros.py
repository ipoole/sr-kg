import pytest

from conftest import _open_browser_graph, _prepare_browser_output, _use_stub_mathjax, _write_browser_fixture


@pytest.fixture(scope="session")
def macro_viewer(tmp_path_factory):
    root = tmp_path_factory.mktemp("homepage-macros")
    _write_browser_fixture(root)
    (root / "homepage_macros.yaml").write_text("""schema_version: 1
macros:
  example:
    commands:
      - {command: home}
      - {command: select, target: 'concept:2.2'}
      - {command: set-view, value: both}
      - {command: set-display-scope, value: context}
      - {command: expand-context-modules}
      - {command: open-details-block, target: 'block:2.2.definition'}
      - {command: fit, value: context}
  broken:
    commands:
      - {command: home}
      - {command: select, target: 'concept:1.1'}
      - {command: open-details-block, target: 'block:2.2.definition'}
  reading:
    commands:
      - {command: home}
      - {command: select, target: 'concept:2.2'}
      - {command: set-view, value: details}
      - {command: open-reading-tree, recipe: teaching, depth: two-hops, synchronise: true}
""", encoding="utf-8")
    output = _prepare_browser_output(root, root, "Homepage macros")
    output.write_text(_use_stub_mathjax(output.read_text(encoding="utf-8")), encoding="utf-8")
    return output


@pytest.mark.browser
@pytest.mark.parametrize("width", [390, 1280])
def test_named_macro_opens_an_explorable_view(macro_viewer, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, macro_viewer, {"viewport": {"width": width, "height": 900}}) as graph:
        page = graph.page
        page.evaluate("kgPersonalData.setRead('2.2.definition', true)")
        profile = page.evaluate("kgPersonalData.getSnapshot()")
        initial_history = page.evaluate("history.length")
        page.goto(macro_viewer.as_uri() + "?macro=example#concept-1.1")
        page.wait_for_function("""typeof kgViewerStateSnapshot === 'function' &&
          !document.body.inert && kgViewerStateSnapshot().selection.id === '2.2'""")
        state = page.evaluate("kgViewerStateSnapshot()")
        assert state["view"] == "both"
        assert state["displayScope"] == "context"
        assert page.evaluate("nodes.get('2.2').hidden") is False
        assert page.evaluate("""() => {
          const point = network.canvasToDOM(network.getPosition('2.2'));
          const canvas = document.querySelector('#mynetwork canvas');
          return point.x > 0 && point.x < canvas.clientWidth &&
            point.y > 0 && point.y < canvas.clientHeight;
        }""")
        assert page.locator('#info_panel [data-content-block-id="2.2.definition"]').evaluate("el => el.open")
        assert not page.locator("#kg_splash_dialog").is_visible()
        assert not page.locator("#kg_tutorial_narration").is_visible()
        assert page.evaluate("history.length") == initial_history + 1
        assert page.locator("#kg_history_back").is_disabled()
        assert page.evaluate("kgPersonalData.getSnapshot()") == profile
        assert page.url.endswith("?macro=example#concept-2.2")
        graph.click_concept("2.1")
        assert page.url.endswith("viewer.html#concept-2.1")
        assert not graph.page_errors


@pytest.mark.browser
def test_macro_synchronises_and_leaves_the_reading_tree_attached(macro_viewer, playwright_browser):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, macro_viewer) as graph:
        page = graph.page
        page.goto(macro_viewer.as_uri() + "?macro=reading#concept-2.2")
        page.wait_for_function("""typeof kgViewerStateSnapshot === 'function' &&
            !document.body.inert && kgReadingTrees.snapshot().synchronised === 'teaching'""")
        state = page.evaluate("kgViewerStateSnapshot()")
        assert state["selection"] == {"type": "concept", "id": "2.2"}
        assert state["view"] == "both"
        assert state["displayScope"] == "auto"
        assert state["contextRule"]["preset"] == "foundations"
        assert state["contextRule"]["depth"] == "two-hops"
        assert page.locator('.kg-reading-tree[data-reading-recipe="teaching"] .kg-reading-sync').is_checked()
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.parametrize("macro", ["missing", "broken"])
def test_homepage_macro_failure_opens_the_fragment_fallback(macro_viewer, playwright_browser, macro):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, macro_viewer) as graph:
        page = graph.page
        page.goto(macro_viewer.as_uri() + f"?macro={macro}#concept-2.2")
        page.wait_for_function("""typeof kgViewerStateSnapshot === 'function' &&
          !document.body.inert && kgViewerStateSnapshot().selection.id === '2.2'""")
        assert page.url.endswith(f"?macro={macro}#concept-2.2")
        assert page.locator("#kg_history_back").is_disabled()
        assert not page.locator("#kg_splash_dialog").is_visible()
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.parametrize(
    ("concept", "has_neighbours"),
    [("sr.magnetic_field", True), ("gr.metric_tensor", False)],
)
def test_generic_derivation_focus_uses_auto_layout(
    repo_browser_graph, concept, has_neighbours,
):
    page = repo_browser_graph.page
    repo_browser_graph.click_concept(concept)
    profile = page.evaluate("kgPersonalData.getSnapshot()")
    page.goto(repo_browser_graph.output_path.as_uri() + f"?focus=derivation#concept-{concept}")
    page.wait_for_function("""id => typeof kgViewerStateSnapshot === 'function' &&
      !document.body.inert && kgViewerStateSnapshot().selection.id === id &&
      kgViewerStateSnapshot().displayScope === 'auto'""", arg=concept)
    view = page.evaluate("kgViewerStateSnapshot()")
    assert view["view"] == "both"
    assert view["contextRule"]["preset"] == "derivation"
    assert view["contextRule"]["depth"] == "three-hops"
    assert page.evaluate("kgContextContractionSnapshot().active")
    assert (len(page.evaluate("kgContextContractionSnapshot().nodeIds")) > 1) is has_neighbours
    if not has_neighbours:
        assert page.evaluate("kgDisplayedGraphSnapshot().fitIds") == [concept]
    assert page.evaluate("""id => {
      const point = network.canvasToDOM(network.getPosition(id));
      const canvas = document.querySelector('#mynetwork canvas');
      return !nodes.get(id).hidden && point.x > 0 && point.x < canvas.clientWidth &&
        point.y > 0 && point.y < canvas.clientHeight;
    }""", concept)
    assert page.locator(f'#info_panel > [data-content-block-id="{concept}.graphic"]').evaluate("el => el.open")
    assert page.evaluate("kgPersonalData.getSnapshot()") == profile
    repo_browser_graph.click_concept("sr.time_dilation")
    assert page.url.endswith("viewer-fast.html#concept-sr.time_dilation")
    assert not repo_browser_graph.page_errors


@pytest.mark.browser
@pytest.mark.parametrize("macro,concept,view,preset,depth", [
    ("time-dilation", "sr.time_dilation", "both", "derivation", "three-hops"),
    ("mass-energy-equivalence", "sr.mass_energy_equivalence", "both", "derivation", "three-hops"),
    ("spacetime-metric", "gr.metric_tensor", "graph", "foundations", "two-hops"),
])
def test_homepage_examples_open_an_expanded_auto_layout(repo_browser_graph, macro, concept, view, preset, depth):
    page = repo_browser_graph.page
    page.goto(repo_browser_graph.output_path.as_uri() + f"?macro={macro}#concept-{concept}")
    page.wait_for_function("""typeof kgViewerStateSnapshot === 'function' &&
        !document.body.inert && kgViewerStateSnapshot().displayScope === 'auto'""")
    state = page.evaluate("kgViewerStateSnapshot()")
    assert state["selection"]["id"] == concept
    assert state["view"] == view
    assert state["contextRule"]["preset"] == preset
    assert state["contextRule"]["depth"] == depth
    layout = page.evaluate("kgContextContractionSnapshot()")
    assert layout["anchorId"] == concept
    assert len(layout["nodeIds"]) > 1
    assert not any(node.startswith("module::") for node in layout["nodeIds"])
    assert not repo_browser_graph.page_errors

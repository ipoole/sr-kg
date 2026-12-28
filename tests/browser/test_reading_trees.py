"""Generated reading paths use canonical blocks and the actual Context graph."""
import pandas as pd
import pytest

from conftest import (
    _open_browser_graph, _prepare_browser_output, _use_stub_mathjax,
    _write_browser_fixture,
)


@pytest.fixture(scope="session")
def reading_tree_output(tmp_path_factory):
    root = tmp_path_factory.mktemp("reading-trees")
    _write_browser_fixture(root, include_constructed_from=True)
    (root / "tutorials.yaml").unlink()
    edges = pd.read_csv(root / "edges.csv").fillna("")
    edges.loc[len(edges)] = {"source": "1.1", "target": "3.1",
        "relation": "DERIVES_FROM", "note": "A deliberate ancestor cycle."}
    edges.to_csv(root / "edges.csv", index=False)
    blocks = pd.read_csv(root / "content_blocks.csv").fillna("")
    blocks["statement"] = ""
    blocks.loc[blocks.block_id == "3.1.definition", "statement"] = "A concise root statement."
    blocks.loc[blocks.block_id == "1.1.definition", "statement"] = r"A local result \(x=1\)."
    blocks.loc[blocks.block_id == "1.1.definition", "body"] = (
        "First paragraph.\nSecond paragraph."
        r"\explanation{algebra}{A closer look}{Local reasoning.}")
    # Deliberately interleave native kinds, including two Explanation blocks.
    for suffix, kind, sequence in [('example', 'example', 1), ('intuition', 'intuition', 2),
                                    ('explanation.first', 'explanation', 20),
                                    ('explanation.second', 'explanation', 30)]:
        blocks.loc[len(blocks)] = {'block_id': '3.1.' + suffix, 'concept_id': '3.1',
            'sequence': sequence, 'kind': kind, 'title': suffix,
            'body': 'Fixture teaching content.', 'statement': 'A fixture result.'}
    blocks.to_csv(root / "content_blocks.csv", index=False)
    output = _prepare_browser_output(root, root, "Reading-tree fixture")
    fast = root / "fast.html"
    fast.write_text(_use_stub_mathjax(output.read_text()))
    return fast


@pytest.fixture
def reading_graph(reading_tree_output, playwright_browser):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, reading_tree_output) as graph:
        graph.click_concept("3.1")
        graph.page.locator("#kg_view_select").select_option("details")
        graph.page.locator("#kg_controls_toggle").click()
        yield graph


@pytest.mark.browser
def test_dark_reading_trees_keep_distinct_raised_edges(reading_graph):
    page = reading_graph.page
    page.emulate_media(color_scheme="dark")
    page.wait_for_function("document.documentElement.dataset.kgTheme === 'dark'")
    shadows = page.locator(".kg-reading-tree").evaluate_all(
        "cards => cards.map(card => getComputedStyle(card).boxShadow)"
    )
    assert len(shadows) == 2
    assert len(set(shadows)) == 2
    assert all("0px 4px 0px" in shadow and "0px 9px 16px" in shadow for shadow in shadows)


@pytest.mark.browser
def test_initial_depth_and_session_recipe_choice(reading_graph):
    page = reading_graph.page
    card = page.locator('[data-reading-recipe="teaching"].kg-reading-tree')
    card.locator(':scope > summary').click()
    depth = card.locator('[data-reading-depth]')
    assert depth.input_value() == 'three-hops'
    depth.select_option('one-hop')
    reading_graph.click_concept('2.1')
    reading_graph.click_concept('3.1')
    card.locator(':scope > summary').click()
    assert depth.input_value() == 'one-hop'
    other = page.locator('[data-reading-recipe="derivation"].kg-reading-tree')
    other.locator(':scope > summary').click()
    assert other.locator('[data-reading-depth]').input_value() == 'three-hops'


@pytest.mark.browser
@pytest.mark.parametrize("width", [390, 1280])
def test_blocks_and_graph_generated_routes(reading_graph, width):
    page = reading_graph.page
    page.set_viewport_size({"width": width, "height": 950})
    native = page.locator('#info_panel > [data-content-block-id="3.1.definition"]')
    assert not native.evaluate("e=>e.open")
    assert native.locator(":scope > summary .kg-content-statement").is_visible()
    before = page.evaluate("({state:kgViewerStateSnapshot(),camera:network.getViewPosition(),scale:network.getScale()})")
    for recipe, preset in [("derivation", "derivation"), ("teaching", "foundations")]:
        card = page.locator(f'details.kg-reading-tree[data-reading-recipe="{recipe}"]')
        assert not card.evaluate("e=>e.open")
        card.locator(":scope > summary").click()
        page.wait_for_function("id=>document.getElementById(id).hasAttribute('data-reading-loaded')", arg=card.get_attribute("id"))
        card.locator("[data-reading-depth]").select_option("transitive")
        for _ in range(12):
            closed = card.locator(".kg-reading-concept:not([open])")
            if not closed.count():
                break
            closed.evaluate_all("es=>es.forEach(e=>e.open=true)")
            page.wait_for_function("""selector=>[...document.querySelectorAll(selector)]
                .filter(e=>e.open).every(e=>e.hasAttribute('data-reading-loaded'))""",
                arg=f'[data-reading-recipe="{recipe}"] .kg-reading-concept')
        else:
            pytest.fail("Reading tree failed to terminate")
        expected = page.evaluate("""preset=>kgComputeContext({type:'concept',id:'3.1'},
            {preset,depth:'transitive'})""", preset)
        actual = card.locator("[data-reading-edge]").evaluate_all(
            "es=>[...new Set(es.map(e=>e.dataset.readingEdge))]")
        assert set(actual) == set(expected["edgeIds"])
        if recipe == "derivation":
            assert card.locator(".kg-reading-concept-container > .kg-reading-boundary").count() > 0
        else:
            assert card.locator(".kg-reading-lesson").count() == 4
        assert card.locator(".kg-reading-block[open]").count() == 0
        assert card.locator(".kg-content-statement").count() > 0
    after = page.evaluate(
        "({state:kgViewerStateSnapshot(),camera:network.getViewPosition(),scale:network.getScale()})"
    )
    assert after["state"] == before["state"]
    assert after["camera"] == pytest.approx(before["camera"], rel=0, abs=1e-9)
    assert after["scale"] == pytest.approx(before["scale"], rel=0, abs=1e-9)
    assert page.evaluate("document.getElementById('info_panel').scrollWidth<=document.getElementById('info_panel').clientWidth+1")
    assert not reading_graph.page_errors


@pytest.mark.browser
def test_sync_prepares_context_then_reading_position_leaves_camera_alone(reading_graph):
    page = reading_graph.page
    module_id = "test.m01_foundations"
    page.evaluate("""id => kgExecuteViewerCommand({
        command:'set-module-representation',target:'module:' + id,value:'folded'
    })""", module_id)
    assert page.evaluate("kgCaptureTutorialPresentation().moduleRepresentation")[module_id] == "folded"
    card = page.locator('details.kg-reading-tree[data-reading-recipe="teaching"]')
    card.locator(":scope > summary").click()
    page.wait_for_function("id=>document.getElementById(id).hasAttribute('data-reading-loaded')", arg=card.get_attribute("id"))
    renders = card.locator(".kg-reading-sync").evaluate("""control => {
      let renders = 0;
      const unselectAll = network.unselectAll;
      network.unselectAll = function (...args) {
        renders += 1; return unselectAll.apply(this, args);
      };
      try { control.click(); return renders; }
      finally { network.unselectAll = unselectAll; }
    }""")
    assert renders == 1
    assert page.evaluate("kgCaptureTutorialPresentation().moduleRepresentation")[module_id] == "expanded"
    page.wait_for_function("kgViewerStateSnapshot().displayScope==='auto'")
    assert page.locator("#kg_fit_apply").inner_text() == "Re-layout"
    page.wait_for_timeout(500)
    camera = page.evaluate("({pos:network.getViewPosition(),scale:network.getScale(),folds:kgViewerStateSnapshot().selection})")
    assert page.evaluate("kgViewerStateSnapshot().contextRule.preset") == "foundations"
    assert page.evaluate("kgReadingTrees.snapshot().synchronised") == "teaching"
    assert page.locator("#kg_display_scope_select").input_value() == "auto"
    assert page.locator("#kg_view_select").input_value() == "both"
    concept = card.locator('[data-reading-concept="2.2"]')
    concept.locator(".kg-reading-block > summary").first.click()
    page.wait_for_function("kgReadingTrees.snapshot().position==='2.2'")
    assert page.evaluate("kgViewerStateSnapshot().selection") == {"type": "concept", "id": "3.1"}
    assert page.evaluate("({pos:network.getViewPosition(),scale:network.getScale(),folds:kgViewerStateSnapshot().selection})") == camera
    assert page.evaluate("kgReadingMarkerSnapshot().conceptId") == "2.2"
    page.locator("#kg_view_select").select_option("both")
    page.locator("#kg_context_preset_select").select_option("connections")
    assert page.evaluate("kgReadingTrees.snapshot().synchronised") is None
    assert page.evaluate("kgReadingMarkerSnapshot()") is None
    assert concept.locator(".kg-reading-reason").first.is_visible()
    assert not reading_graph.page_errors


@pytest.mark.browser
def test_reading_occurrences_share_progress_notes_and_preserve_focus(reading_graph):
    page = reading_graph.page
    card = page.locator('details.kg-reading-tree[data-reading-recipe="derivation"]')
    card.locator(":scope > summary").click()
    page.wait_for_function("id=>document.getElementById(id).hasAttribute('data-reading-loaded')",
                           arg=card.get_attribute("id"))
    for _ in range(12):
        closed = card.locator(".kg-reading-concept:not([open])")
        if not closed.count():
            break
        closed.evaluate_all("es=>es.forEach(e=>e.open=true)")
        page.wait_for_function("""() => [...document.querySelectorAll('.kg-reading-concept[open]')]
            .every(e=>e.hasAttribute('data-reading-loaded'))""")
    page.locator(".kg-reading-teaching > summary").click()
    copies = page.locator('.kg-reading-tree [data-content-block-id="1.1.definition"]')
    copies.nth(1).wait_for()
    assert copies.count() == 2
    copies.first.locator(":scope > summary").click()
    copies.first.locator(":scope > summary .content-block-read-toggle").check()
    assert copies.locator(":scope > summary .content-block-read-toggle").evaluate_all(
        "es=>es.every(e=>e.checked)")
    assert page.evaluate("kgContentReadProgress.isRead('1.1.definition')")
    branch = card.locator('.kg-reading-concept-container[data-reading-concept="1.1"]').first
    branch.locator(":scope > details > .kg-reading-concept-body > .kg-reading-focus-button").click()
    assert page.evaluate("kgReadingTrees.snapshot().focusDepth") == 1
    focused = page.locator('#kg-reading-focus [data-content-block-id="1.1.definition"]')
    focused.locator(":scope > summary .kg-note-block-action").click()
    focused.locator(".kg-note-placement-target").first.click()
    page.locator(".user-note-body-input").fill("A canonical reading note.")
    page.locator(".user-note-close").click()
    assert page.evaluate("kgReadingTrees.snapshot().focusDepth") == 1
    assert page.locator("#kg-reading-focus .user-note").count() == 1
    clarification = page.locator("#kg-reading-focus .kg-local-explanation").first
    clarification.locator(":scope > summary").click()
    clarification.locator(":scope > .kg-content-body > .kg-reading-focus-button").click()
    assert page.evaluate("kgReadingTrees.snapshot().position") == "1.1"
    assert page.evaluate("kgReadingTrees.snapshot().focusDepth") == 2
    page.locator(".kg-reading-return").click()
    page.locator(".kg-reading-return").click()
    assert page.evaluate("kgReadingTrees.snapshot().focusDepth") == 0
    assert copies.locator(".user-note").count() == copies.count()
    assert card.locator(".kg-unmatched-notes").count() == 0
    reading_graph.click_concept("1.1")
    native = page.locator('#info_panel > [data-content-block-id="1.1.definition"]')
    assert native.locator(".user-note").count() == 1
    assert native.locator(":scope > summary .content-block-read-toggle").is_checked()
    assert not reading_graph.page_errors


@pytest.mark.browser
def test_recipe_orders_kinds_and_preserves_authored_order_within_kind(reading_graph):
    page = reading_graph.page
    card = page.locator('details.kg-reading-tree[data-reading-recipe="teaching"]')
    card.locator(':scope > summary').click()
    page.wait_for_function("id=>document.getElementById(id).hasAttribute('data-reading-loaded')", arg=card.get_attribute('id'))
    expected = ['3.1.definition', '3.1.explanation.first', '3.1.explanation.second',
                '3.1.intuition', '3.1.example']
    assert page.locator('#info_panel > [data-content-block-id]').evaluate_all(
        'es=>es.map(e=>e.dataset.contentBlockId)') == [
        '3.1.example', '3.1.intuition', '3.1.definition',
        '3.1.explanation.first', '3.1.explanation.second']
    assert card.locator('[data-reading-concept="3.1"] > .kg-reading-block').evaluate_all(
        'es=>es.map(e=>e.dataset.contentBlockId)') == expected


@pytest.mark.browser
def test_tutorial_reading_actions_and_checkpoint_preserve_the_reading_path(reading_graph):
    page = reading_graph.page
    def command(**values):
        return page.evaluate('(c)=>kgExecuteViewerCommand(c,{origin:"tutorial"})', values)
    command(command='open-reading-tree', recipe='teaching', depth='three-hops')
    command(command='open-reading-tree', recipe='teaching', target='concept:2.2')
    assert page.evaluate('kgReadingTrees.snapshot().position') == '2.2'
    saved = page.evaluate('kgCaptureTutorialPresentation()')
    command(command='open-reading-tree', recipe='teaching', synchronise=True)
    assert page.evaluate('kgReadingTrees.snapshot().synchronised') == 'teaching'
    assert page.evaluate('kgViewerStateSnapshot().selection.id') == '3.1'
    assert page.evaluate('kgReadingMarkerSnapshot().conceptId') == '2.2'
    command(command='select', target='concept:1.1')
    page.evaluate('(s)=>kgRestoreTutorialPresentation(s)', saved)
    assert page.evaluate('kgCaptureTutorialPresentation().reading') == saved['reading']
    card = page.locator('.kg-reading-tree[data-reading-recipe="teaching"]')
    assert card.evaluate('e=>e.open')
    assert card.locator('.kg-reading-lesson[data-reading-node="2.2"]').is_visible()
    assert page.evaluate('kgReadingTrees.snapshot().synchronised') is None
    command(command='select', target='concept:2.1')
    command(command='open-reading-tree', recipe='teaching', target='concept:1.1', synchronise=True)
    page.wait_for_timeout(100)
    assert page.evaluate('kgReadingMarkerSnapshot().conceptId') == '1.1'
    assert not reading_graph.page_errors


@pytest.mark.browser
def test_tutorial_checkpoint_restores_full_width_reading(reading_graph):
    from test_maths_reading_trees import _reveal_tree
    page = reading_graph.page
    card = page.locator('.kg-reading-tree[data-reading-recipe="derivation"]')
    _reveal_tree(page, card)
    branch = card.locator('[data-reading-concept="1.1"]').first
    branch.locator(':scope > details > .kg-reading-concept-body > .kg-reading-focus-button').click()
    saved = page.evaluate('kgCaptureTutorialPresentation()')
    assert saved['reading']['focus']
    page.evaluate("kgExecuteViewerCommand({command:'select',target:'concept:2.1'},{origin:'tutorial'})")
    page.evaluate('(s)=>kgRestoreTutorialPresentation(s)', saved)
    assert page.locator('#info_panel').evaluate('e=>e.classList.contains("kg-reading-focus-active")')
    assert page.evaluate('kgCaptureTutorialPresentation().reading') == saved['reading']
    assert not reading_graph.page_errors


@pytest.mark.browser_full
@pytest.mark.parametrize("width", [390, 1280])
def test_tutorial_reading_statements_are_typeset_before_framing(
    reading_tree_output, playwright_browser, width,
):
    """Programmatic expansion must typeset lazy content, including on resume."""
    from playwright.sync_api import expect

    api, browser = playwright_browser
    with _open_browser_graph(api, browser, reading_tree_output.with_name("viewer.html"),
                             context_options={"viewport": {"width": width, "height": 950}}) as graph:
        page = graph.page
        page.evaluate(r"""() => {
            for (const id of ['3.1', '2.1']) {
                conceptData[id].content_blocks.find(b => b.kind === 'definition').statement =
                    String.raw`A mathematical statement \(E_0=mc^2\).`;
            }
        }""")
        graph.click_concept("3.1")
        page.locator("#kg_view_select").select_option("details")
        page.evaluate("MathJax.startup.promise")
        # Finish the initial panel pass before any reading-tree DOM exists.
        page.evaluate("MathJax.typesetPromise([document.getElementById('info_panel')])")
        page.evaluate("""kgExecuteViewerCommand({command:'open-reading-tree',
            recipe:'teaching', depth:'three-hops', target:'concept:2.1'}, {origin:'tutorial'})""")

        def assert_statements_rendered():
            card = page.locator('.kg-reading-tree[data-reading-recipe="teaching"]')
            for node in ['3.1', '2.1']:
                statement = card.locator(
                    f'[data-content-block-id="{node}.definition"] > summary .kg-content-statement'
                ).first
                expect(statement.locator('mjx-container')).to_have_count(1)
                assert statement.locator('[data-mml-node="merror"]').count() == 0

        assert_statements_rendered()
        saved = page.evaluate('kgCaptureTutorialPresentation()')
        page.evaluate("kgExecuteViewerCommand({command:'select',target:'concept:1.1'},{origin:'tutorial'})")
        page.evaluate('(saved)=>kgRestoreTutorialPresentation(saved)', saved)
        assert_statements_rendered()
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.parametrize("recipe", ["teaching", "derivation"])
def test_sync_depth_keeps_adjustments_and_respects_graph_choice(reading_graph, recipe):
    page = reading_graph.page
    scope = page.locator("#kg_display_scope_select")
    previous = scope.input_value()
    tree = page.locator(f'details.kg-reading-tree[data-reading-recipe="{recipe}"]')
    tree.locator(":scope > summary").click()
    sync = tree.locator(".kg-reading-sync")
    depth = tree.locator("[data-reading-depth]")
    depth.select_option("one-hop")
    sync.check()
    page.wait_for_function("kgContextContractionSnapshot().active")
    page.evaluate("""() => {
        network.moveNode('2.2', 870, -2300);
        network.emit('dragEnd', {nodes:['2.2']});
    }""")
    depth.select_option("two-hops")
    page.wait_for_function("kgContextContractionSnapshot().nodeIds.includes('1.1')")
    assert page.evaluate("network.getPosition('2.2')") == {"x": 870, "y": -2300}
    sync.uncheck()
    assert scope.input_value() == previous
    assert not page.evaluate("kgContextContractionSnapshot().active")
    sync.check()
    scope.select_option("full")
    depth.select_option("one-hop")
    assert sync.is_checked()
    assert scope.input_value() == "full"
    sync.uncheck()
    assert scope.input_value() == "full"
    assert not reading_graph.page_errors


@pytest.mark.browser
def test_linear_teaching_sequence_visits_shared_foundations_once(reading_graph):
    page = reading_graph.page
    tree = page.locator(".kg-reading-teaching")
    tree.locator(":scope > summary").click()
    root = tree.locator(".kg-reading-root")
    root.locator(".kg-reading-lesson").first.wait_for()
    assert root.locator(":scope > .kg-reading-lesson").evaluate_all(
        "els => els.map(el => el.dataset.readingNode)") == ["1.1", "2.1", "2.2", "3.1"]
    assert not root.locator(".kg-reading-concept-toggle").count()
    assert root.locator(".kg-reading-preview .kg-reading-statement").first.inner_text() == "A concise root statement."
    assert root.locator('[data-content-block-id="1.1.definition"]').count() == 1
    assert root.locator('[data-reading-edge] .kg-reading-statement').all_inner_texts().count("A concise root statement.") == 1
    tree.locator("[data-reading-depth]").select_option("one-hop")
    assert root.locator(".kg-reading-boundary").count() == 1
    assert root.locator(".kg-reading-preview").count() == 1
    assert root.locator(".kg-reading-recap").count() == 1
    assert not reading_graph.page_errors


@pytest.mark.browser
def test_teaching_recap_uses_direct_statements_and_edge_notes(reading_graph):
    tree = reading_graph.page.locator(".kg-reading-teaching")
    tree.locator(":scope > summary").click()
    recap = tree.locator('[data-reading-concept="3.1"] > .kg-reading-recap')
    recap.wait_for()
    assert recap.evaluate("el => el.open && el.nextElementSibling.matches('.kg-reading-block')")
    notes = recap.locator(".kg-reading-reason")
    assert notes.count() == 3
    assert "Delta derives from gamma" in notes.nth(1).inner_text()
    assert "Delta depends on gamma" in notes.nth(2).inner_text()
    recap.locator("summary").click()
    assert not notes.first.is_visible()
    recap.locator("summary").click()
    assert notes.first.is_visible() and notes.last.is_visible()
    nested = tree.locator('[data-reading-concept="2.2"] > .kg-reading-recap')
    assert "A local result" in nested.locator(".kg-reading-statement").first.inner_text()
    assert not nested.locator(".content-block-read-toggle, .kg-note-block-action").count()
    nested.locator("[data-reading-revisit]").first.click()
    assert reading_graph.page.evaluate("kgReadingTrees.snapshot().position") == "1.1"
    assert not reading_graph.page_errors


@pytest.mark.browser_full
@pytest.mark.parametrize("fixture", ["repo_browser_graph", "mobile_repo_browser_graph"])
def test_shared_foundation_returns_to_the_requesting_recap(request, fixture):
    page = request.getfixturevalue(fixture).page
    page.evaluate("""async () => {
        await kgExecuteViewerCommand({command:'select',target:'concept:gr.einstein_field_equations'});
        await kgExecuteViewerCommand({command:'set-view',value:'details'});
        await kgExecuteViewerCommand({command:'open-reading-tree',recipe:'teaching',depth:'three-hops'});
    }""")
    tree = page.locator(".kg-reading-teaching")

    def lesson(node):
        return tree.locator(f'[data-reading-concept="gr.{node}"]')

    def follow(source, target):
        button = source.locator(f'[data-reading-revisit="{target.get_attribute("id")}"]')
        button.click()
        assert target.locator("h3").first.evaluate("el => el === document.activeElement")
        return button

    scalar = lesson("ricci_scalar")
    assert scalar.count() == 1
    tensor = lesson("ricci_tensor")
    for parent, reason in [("einstein_tensor", "Its trace term uses"),
                           ("einstein_hilbert_action", "The gravitational action integrates")]:
        source = lesson(parent)
        assert reason in source.locator(".kg-reading-recap").inner_text()
        origin = follow(source, scalar)
        nested = follow(scalar, tensor)
        for section, link in [(tensor, nested), (scalar, origin)]:
            section.locator("[data-reading-back]").click(timeout=3000)
            assert link.evaluate("el => el === document.activeElement")
        assert page.evaluate("kgReadingTrees.snapshot().position") == "gr." + parent
        assert not tree.locator("[data-reading-back]").count()

    follow(lesson("einstein_tensor"), scalar)
    tree.locator("[data-reading-depth]").select_option("two-hops")
    assert scalar.count() == 1
    assert not tree.locator("[data-reading-back]").count()


@pytest.mark.browser
@pytest.mark.parametrize("width", [390, 1280])
def test_teaching_scroll_tracks_sequence_without_marking_read(reading_graph, width):
    page = reading_graph.page
    page.set_viewport_size({"width": width, "height": 820})
    card = page.locator(".kg-reading-teaching")
    card.locator(":scope > summary").click()
    card.locator(".kg-reading-sync").check()
    page.wait_for_function("kgContextContractionSnapshot().active")
    page.wait_for_timeout(500)
    before = page.evaluate("({camera:network.getViewPosition(), scale:network.getScale(), data:kgPersonalData.getSnapshot()})")

    def scroll_to(node, step, earlier):
        card.locator(f'[data-reading-concept="{node}"]').evaluate("""section => {
            const panel = document.getElementById('info_panel');
            panel.scrollTop += section.getBoundingClientRect().top - panel.getBoundingClientRect().top - 45;
        }""")
        page.wait_for_function("node => kgReadingMarkerSnapshot()?.conceptId === node", arg=node, timeout=4000)
        assert page.evaluate("kgReadingMarkerSnapshot().progress") == {
            "step": step, "total": 4, "earlier": earlier}

    scroll_to("1.1", 1, [])
    scroll_to("2.2", 3, ["1.1", "2.1"])
    scroll_to("2.1", 2, ["1.1"])
    card.locator(".kg-reading-preview").first.evaluate("""preview => {
        const panel = document.getElementById('info_panel');
        const top = panel.querySelector('.concept-sticky-header').getBoundingClientRect().bottom;
        const line = top + (panel.getBoundingClientRect().bottom - top) / 3;
        panel.scrollTop += preview.getBoundingClientRect().top - line + 10;
    }""")
    page.wait_for_function("kgReadingMarkerSnapshot()?.conceptId === '3.1'", timeout=4000)
    assert page.evaluate("kgReadingMarkerSnapshot().progress") == {
        "step": None, "total": 4, "earlier": []}
    assert page.evaluate("({camera:network.getViewPosition(), scale:network.getScale(), data:kgPersonalData.getSnapshot()})") == before
    card.locator(".kg-reading-sync").uncheck()
    assert page.evaluate("kgReadingMarkerSnapshot()") is None
    assert not reading_graph.page_errors

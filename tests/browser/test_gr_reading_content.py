"""Real GR statements, local explanations and mathematics render in both pane widths."""
import csv
import pytest
from conftest import REPO_ROOT, _prepare_browser_output, _open_browser_graph


@pytest.fixture(scope='session')
def gr_reading_output(tmp_path_factory):
    return _prepare_browser_output(tmp_path_factory.mktemp('gr-reading'),
                                   REPO_ROOT/'data', 'GR teaching revision')


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('number', [1, 2, 3, 4, 5, 6])
@pytest.mark.parametrize('width', [390, 1280], ids=['phone', 'desktop'])
def test_gr_module_math_and_canonical_blocks(gr_reading_output, playwright_browser, number, width):
    with (REPO_ROOT/'domains/gr/data/modules.csv').open() as f:
        module = list(csv.DictReader(f))[number-1]['module_id']
    with (REPO_ROOT/'domains/gr/data/module_members.csv').open() as f:
        owners = [r['concept_id'] for r in csv.DictReader(f) if r['module_id'] == module]
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, gr_reading_output,
                             {'viewport': {'width': width, 'height': 900}}) as graph:
        page = graph.page
        page.locator('#kg_view_select').select_option('details')
        overflows = []
        for owner in owners:
            graph.click_concept(owner)
            blocks = page.locator('#info_panel > .content-block')
            assert blocks.locator(':scope > summary .kg-content-statement').count() == blocks.locator(':scope:not(.content-block-graphic)').count(), owner
            blocks.evaluate_all('es=>es.forEach(e=>e.open=true)')
            page.locator('#info_panel .kg-local-explanation').evaluate_all('es=>es.forEach(e=>e.open=true)')
            page.wait_for_function('window.MathJax && typeof MathJax.typesetPromise==="function"')
            page.evaluate('MathJax.startup.promise')
            page.evaluate('MathJax.typesetPromise([document.getElementById("info_panel")])')
            assert not page.locator('#info_panel mjx-merror,#info_panel [data-mjx-error]').count(), owner
            assert page.locator('#info_panel').evaluate('e=>e.scrollWidth<=e.clientWidth+1'), owner
            overflows.extend((owner, text) for text in blocks.locator('mjx-container[display="true"]').evaluate_all('es=>es.filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+2).map(e=>e.textContent)'))
            assert page.locator('#info_panel > .content-block-graphic .concept-graphic').count() == 1
        assert not overflows, overflows
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('root', ['gr.einstein_field_equations', 'gr.gravitational_waves', 'gr.effective_potential_orbits'])
def test_gr_reading_routes_follow_registered_dependencies(gr_reading_output, playwright_browser, root):
    from test_maths_reading_trees import _reveal_tree
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, gr_reading_output) as graph:
        page = graph.page
        page.locator('#kg_view_select').select_option('details')
        graph.click_concept(root)
        for recipe, preset in [('derivation', 'derivation'), ('teaching', 'foundations')]:
            card = page.locator(f'details.kg-reading-tree[data-reading-recipe="{recipe}"]')
            _reveal_tree(page, card, max_depth=page.evaluate('Object.keys(conceptData).length'),
                         unique_concepts=True)
            expected = page.evaluate('(a)=>kgComputeContext({type:"concept",id:a.root},{preset:a.preset,depth:"transitive"})',
                                    {'root': root, 'preset': preset})
            actual = card.locator('[data-reading-edge]').evaluate_all('es=>[...new Set(es.map(e=>e.dataset.readingEdge))]')
            assert set(actual) == set(expected['edgeIds'])
            assert not card.locator('.kg-reading-block[open]').count()
            card.evaluate('e=>e.open=false')
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('phone', [False, True], ids=['desktop', 'phone'])
def test_gr_metric_determinant_symbol_has_its_own_definition(gr_reading_output, playwright_browser, phone):
    api, browser = playwright_browser
    with _open_browser_graph(
        api, browser, gr_reading_output,
        {'viewport': {'width': 390 if phone else 1280, 'height': 900},
         'has_touch': phone, 'is_mobile': phone},
    ) as graph:
        page = graph.page
        page.locator('#kg_view_select').select_option('details')
        graph.click_concept('gr.volume_element')
        overview = page.locator('[data-content-block-id="gr.volume_element.overview"]')
        assert overview.locator('.kg-block-symbol').evaluate_all(
            'links => links.map(link => link.dataset.symbolId)'
        ) == ['gr.coordinate_four_volume', 'gr.metric_determinant']
        block = page.locator('#info_panel [data-content-block-id="gr.volume_element.definition"]')
        block.locator(':scope > summary').click()
        row = block.locator('.kg-block-symbols')
        assert row.locator('a').evaluate_all('links => links.map(link => link.dataset.symbolId)') == [
            'gr.metric_determinant', 'gr.spacetime_metric',
            'gr.invariant_four_volume', 'gr.coordinate_four_volume',
        ]
        determinant = row.get_by_role('link', name='Metric determinant', exact=True)
        assert determinant.locator('math > mi').text_content() == 'g'
        assert determinant.inner_text() == '𝑔'
        assert row.get_by_role('link', name='Spacetime metric', exact=True).locator('msub').is_visible()
        if phone:
            determinant.tap()
        else:
            determinant.hover()
        preview = page.locator('#kg_concept_preview [data-preview-symbol-id="gr.metric_determinant"]')
        assert preview.locator('.concept-preview-title').inner_text() == 'Metric determinant'
        excerpt = preview.locator('.concept-preview-excerpt')
        excerpt.locator('mjx-container').wait_for()
        assert excerpt.locator('[data-mml-node="merror"]').count() == 0
        preview_text = excerpt.inner_text()
        preview.locator('.kg-block-preview-body > summary').click()
        assert preview.locator('.kg-block-preview-body').get_attribute('open') is not None
        preview.get_by_role('button', name='Close preview').click()

        graph.open_search()
        page.get_by_role('button', name='Symbols', exact=True).click()
        page.get_by_role('textbox', name='Search symbols').fill('det(g)')
        result = page.get_by_role('row').filter(
            has=page.get_by_role('link', name='Metric determinant', exact=True)
        )
        short_definition = result.locator('td').nth(2)
        short_definition.locator('mjx-container').wait_for()
        assert short_definition.inner_text() == preview_text
        assert short_definition.locator('[data-mml-node="merror"]').count() == 0
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.browser_full
def test_gr_glossary_short_definitions_render_without_math_errors(gr_reading_output, playwright_browser):
    with (REPO_ROOT / 'domains/gr/data/symbols.csv').open() as source:
        entries = list(csv.DictReader(source))
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, gr_reading_output) as graph:
        page = graph.page
        graph.open_search()
        page.get_by_role('button', name='Symbols', exact=True).click()
        page.wait_for_function('window.MathJax && typeof MathJax.typesetPromise === "function"')
        page.evaluate('MathJax.startup.promise')
        page.evaluate('MathJax.typesetPromise([document.getElementById("kg_symbol_list")])')
        for entry in entries:
            row = page.locator(f'#kg_symbol_list tr:has([data-symbol-id="{entry["symbol_id"]}"])')
            short_definition = row.locator('td').nth(2)
            assert short_definition.locator('mjx-container').count() == entry['definition'].count(r'\('), entry
            assert short_definition.locator('[data-mml-node="merror"]').count() == 0, entry
        assert not graph.page_errors

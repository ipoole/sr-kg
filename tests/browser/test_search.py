import pytest


@pytest.mark.browser
@pytest.mark.parametrize('width', [900, 1280, 1920])
def test_desktop_header_title_never_overlaps_controls(browser_graph, width):
    page = browser_graph.page
    page.set_viewport_size({'width': width, 'height': 1000})
    title = page.locator('#kg_view_title')
    title.evaluate("e=>e.textContent='PhysicsKG — An Atlas of Physics Knowledge '.repeat(3)")
    box = title.bounding_box()
    controls = page.locator('#kg_app_header .kg-shell-control').all()
    assert all(c.bounding_box()['x'] + c.bounding_box()['width'] <= box['x'] for c in controls)
    assert box['x'] + box['width'] <= width
    assert page.locator('#kg_app_header').evaluate('e=>e.scrollWidth<=e.clientWidth')

pytestmark = pytest.mark.browser


def test_exact_title_search_opens_real_concept_first(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    shared_repo_browser_graph.open_search()
    page.locator('#kg_search').fill('Lorentz transformations')
    page.locator('#kg_search').press('Enter')
    assert page.locator('#kg_concept_list button').first.get_attribute('data-concept-id') == 'sr.lorentz_transformations'
    assert page.locator('#info_panel').get_attribute('data-concept-id') == 'sr.lorentz_transformations'
    assert page.url.endswith('#concept-sr.lorentz_transformations')


def test_symbols_browse_search_and_open_definition(repo_browser_graph):
    page = repo_browser_graph.page
    repo_browser_graph.open_search()
    page.get_by_role('button', name='Symbols', exact=True).click()
    table = page.get_by_role('table', name='Symbols glossary')
    assert table.get_by_role('columnheader').all_text_contents() == ['Symbol', 'Name', 'Short definition']
    assert page.locator('#kg_search_section').bounding_box()['width'] > 420
    rows = table.locator('tbody tr:not([hidden])')
    assert rows.count() > 8
    assert table.evaluate('''async table => {
        const heading = table.tHead;
        const scroll = table.parentElement;
        const initialTop = heading.getBoundingClientRect().top;
        scroll.scrollTop = 75;
        await new Promise(requestAnimationFrame);
        const bounds = heading.getBoundingClientRect();
        const hit = document.elementFromPoint(bounds.right - 20, bounds.top + bounds.height / 2);
        return scroll.scrollTop > 0 && Math.abs(bounds.top - initialTop) <= 1 && heading.contains(hit);
    }''')
    query = page.get_by_role('textbox', name='Search symbols')
    for spelling in ('gamma', 'γ'):
        query.fill(spelling)
        assert set(rows.locator('td:nth-child(2)').all_text_contents()) == {
            'Christoffel symbols', 'Connection coefficients', 'Lorentz factor', 'Worldline',
        }
    worldline = rows.filter(has=page.get_by_role('link', name='Worldline', exact=True))
    assert 'through spacetime, labelled by a parameter' in worldline.locator('td').nth(2).inner_text()
    query.fill('omega')
    frequency = rows.filter(has=page.get_by_role('link', name='Angular frequency', exact=True))
    assert frequency.filter(has_text='Phase advance in radians per unit time').count() == 1
    frequency = frequency.filter(has_text='radians per second')
    assert 'radians per second' in frequency.locator('td').nth(2).inner_text()
    name = frequency.get_by_role('link', name='Angular frequency', exact=True)
    assert name.evaluate('link => getComputedStyle(link).textDecorationLine') == 'none'
    name.hover()
    preview = page.locator('#kg_concept_preview [data-preview-symbol-id="sr.angular_frequency"]')
    assert preview.locator('.concept-preview-title').inner_text() == 'Angular frequency'
    assert 'radians per second' in preview.locator('.concept-preview-excerpt').inner_text()
    query.fill('no matching notation')
    assert not preview.is_visible()
    assert page.locator('#kg_search_status').inner_text() == 'No matching symbols.'
    query.fill('Lorentz factor')
    query.press('ArrowDown')
    assert rows.first.get_by_role('link', name='Lorentz factor').evaluate('link => link === document.activeElement')
    page.keyboard.press('Enter')
    assert not page.locator('#kg_search_section').is_visible()
    assert page.locator('#info_panel [data-content-block-id="sr.lorentz_transformations.boost_formula"]').evaluate('el => el.open')


@pytest.mark.parametrize("width", [390, 1280], ids=["phone", "desktop"])
def test_dark_symbols_glossary_and_block_links_use_the_viewer_palette(repo_browser_graph, width):
    page = repo_browser_graph.page
    page.set_viewport_size({"width": width, "height": 900})
    page.emulate_media(color_scheme="dark")
    page.wait_for_function("document.documentElement.dataset.kgTheme === 'dark'")

    repo_browser_graph.open_search()
    symbols = page.get_by_role("button", name="Symbols", exact=True)
    symbols.click()
    query = page.get_by_role("textbox", name="Search symbols")
    query.fill("Lorentz factor")
    search = page.locator("#kg_search_section")
    table_header = search.locator("thead")
    result = search.get_by_role("link", name="Lorentz factor", exact=True)
    palette = """(element, [property, token]) => {
      const probe = document.createElement('span');
      probe.style[property] = 'var(' + token + ')';
      element.append(probe);
      const expected = getComputedStyle(probe)[property];
      probe.remove();
      return getComputedStyle(element)[property] === expected;
    }"""
    assert table_header.evaluate(palette, ["backgroundColor", "--kg-dark-panel"])
    assert symbols.evaluate(palette, ["backgroundColor", "--kg-dark-hover"])
    assert result.evaluate(palette, ["color", "--kg-dark-link"])
    assert table_header.get_by_role("columnheader", name="Symbol", exact=True).evaluate("""cell => {
      const label = document.createRange();
      label.selectNodeContents(cell);
      return label.getClientRects().length === 1;
    }""")
    assert search.evaluate("el => el.scrollWidth <= el.clientWidth + 1")

    query.press("ArrowDown")
    assert result.evaluate(palette, ["outlineColor", "--kg-dark-focus"])
    page.keyboard.press("Enter")
    page.locator("#kg_view_select").select_option("details")
    block = page.locator('#info_panel [data-content-block-id="sr.lorentz_transformations.boost_formula"]')
    row = block.locator(".kg-block-symbols")
    link = row.get_by_role("link", name="Lorentz factor", exact=True)
    assert row.locator(":scope > span").evaluate(palette, ["color", "--kg-dark-muted"])
    assert link.evaluate(palette, ["color", "--kg-dark-link"])
    link.hover()
    preview = page.locator('#kg_concept_preview [data-preview-symbol-id="sr.lorentz_factor"]')
    preview.wait_for(state="visible")
    assert page.locator("#kg_concept_preview").evaluate(palette, ["backgroundColor", "--kg-dark-panel"])


def test_lorentz_factor_short_definition_renders_in_table_and_block_preview(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    page.emulate_media(color_scheme="light")
    shared_repo_browser_graph.open_search()
    page.get_by_role('button', name='Symbols', exact=True).click()
    page.get_by_role('textbox', name='Search symbols').fill('Lorentz factor')
    row = page.get_by_role('row').filter(
        has=page.get_by_role('link', name='Lorentz factor', exact=True)
    )

    def check_formula(definition):
        definition.locator('mjx-container').first.wait_for()
        nodes = definition.locator('[data-mml-node]').evaluate_all(
            "elements => elements.map(el => el.getAttribute('data-mml-node'))"
        )
        assert 'merror' not in nodes
        assert 'mfrac' in nodes and 'msqrt' in nodes

    check_formula(row.locator('td').nth(2))
    row.get_by_role('link', name='Lorentz factor', exact=True).click()
    block = page.locator('[data-content-block-id="sr.lorentz_transformations.boost_formula"]')
    symbol = block.locator('.kg-block-symbols').get_by_role('link', name='Lorentz factor', exact=True)
    assert symbol.evaluate("el => getComputedStyle(el).color") == "rgb(23, 78, 166)"
    symbol.hover()
    preview = page.locator('#kg_concept_preview [data-preview-symbol-id="sr.lorentz_factor"]')
    check_formula(preview.locator('.concept-preview-excerpt'))


def test_glossary_renders_indices_and_accepts_plain_text_search(repo_browser_graph):
    page = repo_browser_graph.page
    repo_browser_graph.open_search()
    page.get_by_role('button', name='Symbols', exact=True).click()
    query = page.get_by_role('textbox', name='Search symbols')
    for spelling, symbol_id, tag, expected in [
        ('x^mu', 'sr.position_four_vector_symbol', 'msup', ['x', 'μ']),
        ('eta_munu', 'sr.minkowski_metric', 'msub', ['η', 'μν']),
        ('T_p^*M', 'math.cotangent_space_symbol', 'msubsup', ['T', 'p', '∗']),
    ]:
        query.fill(spelling)
        row = page.locator(f'#kg_symbol_list tr:not([hidden]):has(a[data-symbol-id="{symbol_id}"])')
        indexes = row.locator(f'td:first-child math > {tag}')
        assert indexes.is_visible()
        assert indexes.locator(':scope > *').all_text_contents() == expected
        assert indexes.evaluate('el => el.namespaceURI') == 'http://www.w3.org/1998/Math/MathML'
        centres = indexes.evaluate('''el => Array.from(el.children, child => {
            const box = child.getBoundingClientRect();
            return box.top + box.height / 2;
        })''')
        if tag in {'msub', 'msubsup'}:
            assert centres[1] > centres[0]
        if tag in {'msup', 'msubsup'}:
            assert centres[-1] < centres[0]
        if tag == 'msubsup':
            assert page.locator('#kg_symbol_list tr:not([hidden]) td:first-child math > mi').text_content() == 'M'


def test_glossary_uses_math_identifiers_for_unindexed_symbols(repo_browser_graph):
    page = repo_browser_graph.page
    graph = repo_browser_graph
    graph.click_concept('sr.lorentz_transformations')
    block = page.locator('#info_panel [data-content-block-id="sr.lorentz_transformations.boost_formula"]')
    block.evaluate('el => el.open = true')
    symbols = [('sr.light_speed', 'Speed of light in vacuum', 'c', '𝑐'),
               ('sr.coordinate_time_symbol', 'Coordinate time', 't', '𝑡')]
    for symbol_id, _, glyph, italic in symbols:
        symbol = block.locator(f'a[data-symbol-id="{symbol_id}"]')
        assert symbol.locator('math > mi').text_content() == glyph
        assert symbol.inner_text() == italic

    graph.open_search()
    page.get_by_role('button', name='Symbols', exact=True).click()
    for _, name, glyph, italic in symbols:
        page.get_by_role('textbox', name='Search symbols').fill(name)
        row = page.get_by_role('row').filter(has=page.get_by_role('link', name=name, exact=True))
        symbol = row.locator('td:first-child')
        assert symbol.locator('math > mi').text_content() == glyph
        assert symbol.inner_text() == italic


def test_exact_module_beats_partial_concept_title(browser_graph):
    page = browser_graph.page
    page.evaluate("conceptData['1.1'].label = 'Applications overview'")
    browser_graph.open_search()
    page.locator('#kg_search').fill('Applications')
    page.locator('#kg_search').press('Enter')
    assert page.locator('#kg_concept_list button').first.get_attribute('data-module-id') == 'test.m02_applications'
    assert page.locator('#info_panel').get_attribute('data-module-id') == 'test.m02_applications'


def test_search_ties_empty_and_no_results(browser_graph):
    page = browser_graph.page
    browser_graph.open_search()
    page.locator('#kg_search').fill('definition')
    assert page.locator('#kg_concept_list .kg-concept-item').evaluate_all(
        "els => els.map(el => el.dataset.conceptId)"
    ) == ['1.1', '2.1', '2.2', '3.1']
    page.locator('#kg_search').fill('2.2')
    page.locator('#kg_search').press('Enter')
    assert page.url.endswith('#concept-2.2')
    page.locator('#kg_search').fill('unmatchedxyz')
    page.locator('#kg_search').press('Enter')
    assert page.locator('#kg_concept_list .kg-concept-item').count() == 0
    assert page.locator('#kg_concept_list .kg-module-search-item').count() == 0
    assert page.url.endswith('#concept-2.2')
    page.locator('#kg_search').fill('')
    assert page.locator('#kg_concept_list .kg-concept-item').count() == 4


@pytest.mark.parametrize('width', [1024, 390])
def test_header_search_keyboard_and_panel_fit(browser_graph, width):
    page = browser_graph.page
    page.set_viewport_size({'width': width, 'height': 844})
    assert page.evaluate("""() => {
      const search = document.getElementById('kg_search_toggle').getBoundingClientRect();
      return [...document.querySelectorAll('#kg_app_header button, #kg_app_header select')]
        .filter(el => el.id !== 'kg_search_toggle').every(el => {
          const r = el.getBoundingClientRect();
          return Math.max(r.left, search.left) >= Math.min(r.right, search.right) ||
            Math.max(r.top, search.top) >= Math.min(r.bottom, search.bottom);
        });
    }""")
    page.locator('#kg_search_toggle').click()
    assert page.locator('#kg_search').evaluate('el => el === document.activeElement')
    assert page.locator('#kg_controls #kg_search').count() == 0
    panel = page.locator('#kg_search_section')
    box = panel.bounding_box()
    assert 0 <= box['x'] and box['x'] + box['width'] <= width
    assert panel.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    page.locator('#kg_search').fill('Beta')
    page.locator('#kg_search').press('ArrowDown')
    assert page.locator('#kg_concept_list button').first.evaluate('el => el === document.activeElement')
    page.keyboard.press('Enter')
    assert page.url.endswith('#concept-2.1')
    page.keyboard.press('Escape')
    assert not panel.is_visible()
    assert page.locator('#kg_search_toggle').evaluate('el => el === document.activeElement')


def test_search_snippets_normalise_nested_markup(browser_graph):
    page = browser_graph.page
    page.evaluate(r"""() => {
      conceptData['2.1'].content_blocks.find(block => block.kind === 'definition').body = String.raw`A ratio \(\frac{1}{\sqrt{1-\beta^2}}\) with \overset{boost}{=} and \cref{Alpha}{1.1}. \optional_details{Extra}{A ratio \(x^2\) <script>alert(1)</script>}`;
    }""")
    browser_graph.open_search()
    page.locator('#kg_search').fill('ratio')
    snippets = page.locator('#kg_concept_list .kg-search-snippets').inner_text()
    assert 'ratio' in snippets and 'Alpha' in snippets
    assert '\\' not in snippets and '{' not in snippets
    assert 'sqrt' in snippets and 'β' in snippets
    assert page.locator('#kg_concept_list script').count() == 0
    assert page.locator('#kg_concept_list .kg-search-mark').count() > 0

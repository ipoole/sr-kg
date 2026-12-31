"""Body artwork and folded previews share assets without new navigation/read state."""
import csv
import pytest
from conftest import _write_browser_fixture, _prepare_browser_output, _open_browser_graph, _use_stub_mathjax
from test_maths_reading_trees import _reveal_tree


@pytest.fixture(scope='session')
def figure_output(tmp_path_factory):
    root = tmp_path_factory.mktemp('body-figures')
    _write_browser_fixture(root)
    (root/'arrow.svg').write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
    <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z"/></marker></defs>
    <path d="M20 50L180 50" stroke="blue" stroke-width="4" marker-end="url(#arrow)"/></svg>''')
    with (root/'figures.csv').open('w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['figure_id', 'svg_path', 'caption', 'alt'])
        w.writeheader(); w.writerow(dict(figure_id='test.figure.arrow', svg_path='arrow.svg',
                                        caption='One physical arrow.', alt='An unchanged rightward arrow.'))
    p = root/'content_blocks.csv'
    with p.open() as f:
        reader = csv.DictReader(f); fields = list(reader.fieldnames)+['statement', 'preview_figure']; rows = list(reader)
    for row in rows:
        if row['block_id'] == '2.1.explanation':
            row.update(statement='The vector is unchanged.', preview_figure='vector',
                       body='First paragraph.\n\nBefore the figure.\n\n'+r'\figure{vector}{test.figure.arrow}'+'\n\nAfter the figure.\n\n'+
                       r'\explanation{local}{A closer look}{Local prose.\figure{local-vector}{test.figure.arrow}}')
    with p.open('w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields); w.writeheader(); w.writerows(rows)
    output = _prepare_browser_output(root, root, 'Body figures')
    output.write_text(_use_stub_mathjax(output.read_text()))
    return output


def block(page):
    return page.locator('#info_panel > [data-content-block-id="2.1.explanation"]')


@pytest.mark.browser
@pytest.mark.parametrize('width', [390, 1280], ids=['phone', 'desktop'])
def test_thumbnail_body_and_reading_tree_share_figure_without_duplicate_svg_ids(figure_output, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, figure_output, {'viewport': {'width': width, 'height': 900}}) as graph:
        page = graph.page; graph.click_concept('2.1'); page.locator('#kg_view_select').select_option('details')
        unit = block(page); thumb = unit.locator(':scope > summary .kg-content-preview')
        assert thumb.is_visible() and thumb.get_attribute('aria-hidden') == 'true'
        rect = thumb.locator('svg').bounding_box()
        assert rect['height'] <= 121 and abs(rect['width']/rect['height']-2) < .02
        assert thumb.locator('figcaption').count() == 0
        assert not unit.locator('.kg-body-figure').first.is_visible()
        thumb.click()
        assert not thumb.is_visible()
        assert unit.locator('.kg-body-figure').first.is_visible()
        assert unit.locator('.kg-body-figure [role="img"]').first.get_attribute('aria-label')
        assert unit.locator('.kg-body-figure').first.locator('figcaption').is_visible()
        # Authored blank lines supply paragraph spacing; figure margins must
        # not add another line on either side of a standalone illustration.
        figure = unit.locator('.kg-body-figure').first
        svg_box = figure.locator('svg').bounding_box()
        available = figure.locator('.concept-graphic').bounding_box()['width']
        assert svg_box['width'] <= available + 1
        if width == 1280:
            font = unit.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)')
            assert svg_box['width'] / font > 26
        before = unit.locator('.concept-line').filter(has_text='Before the figure.').first
        after = unit.locator('.concept-line').filter(has_text='After the figure.').first
        limit = before.evaluate('e=>parseFloat(getComputedStyle(e).lineHeight)') * 1.15
        first = unit.locator('.concept-line').filter(has_text='First paragraph.').first
        assert before.bounding_box()['y'] - (first.bounding_box()['y'] + first.bounding_box()['height']) <= limit
        assert figure.bounding_box()['y'] - (before.bounding_box()['y'] + before.bounding_box()['height']) <= limit
        assert after.bounding_box()['y'] - (figure.bounding_box()['y'] + figure.bounding_box()['height']) <= limit
        unit.locator('.kg-local-explanation > summary').click()
        assert unit.locator('.kg-local-explanation .kg-content-footer').count() == 0
        assert unit.locator('.kg-local-explanation > summary').evaluate('e=>[getComputedStyle(e).fontSize,getComputedStyle(e).fontWeight]') == [unit.evaluate('e=>getComputedStyle(e).fontSize'), '700']
        assert unit.locator('.kg-body-figure').count() == 2
        ids = unit.locator('svg [id]').evaluate_all('es=>es.map(e=>e.id)')
        assert len(ids) == len(set(ids))
        unit.locator(':scope > summary .content-block-read-toggle').check()
        unit.locator(':scope > summary').click()
        assert thumb.is_visible()
        unit.locator(':scope > summary').focus()
        page.keyboard.press('Enter')
        assert not thumb.is_visible()
        assert unit.locator('.kg-body-figure').first.is_visible()
        # Opening a reading-tree occurrence leaves selection and its block identity intact.
        graph.click_concept('3.1')
        tree = page.locator('details[data-reading-recipe="teaching"]')
        _reveal_tree(page, tree)
        copy = tree.locator('[data-content-block-id="2.1.explanation"]')
        assert copy.locator(':scope > summary .kg-content-preview').is_visible()
        assert copy.locator(':scope > summary .content-block-read-toggle').is_checked()
        copy.locator(':scope > summary').click()
        assert copy.locator('.kg-body-figure').first.is_visible()
        assert not page.locator('#info_panel .kg-unmatched-notes').count()
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.parametrize('width', [390, 1280], ids=['phone', 'desktop'])
def test_notes_after_figures_and_existing_paragraphs_survive_figure_insertion(figure_output, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, figure_output, {'viewport': {'width': width, 'height': 900}}) as graph:
        page = graph.page; graph.click_concept('2.1'); page.locator('#kg_view_select').select_option('details')
        if page.locator("#kg_controls").is_visible():
            page.locator("#kg_controls_toggle").click()
        unit = block(page)
        for selector, title in [('.kg-body-figure', 'Figure observation'), ('.concept-line', 'Passage observation')]:
            unit.locator(':scope > summary .kg-note-block-action').click()
            line = (unit.locator('.kg-body-figure').first.locator('xpath=ancestor::div[contains(@class,"concept-line")][1]')
                    if selector == '.kg-body-figure' else unit.locator('.concept-line').filter(has_text='After the figure.').first)
            line.click(position={'x': 3, 'y': 3})
            unit.locator('.user-note-title-input').fill(title)
            unit.locator('.user-note-body-input').fill('Saved observation.')
            unit.locator('.user-note-close').click()
        page.evaluate("""addition => {
          const source=conceptData['2.1'].content_blocks.find(b=>b.block_id==='2.1.explanation');
          source.body=source.body.replace('Before the figure.', 'Before the figure.'+addition);
        }""", "\n\n"+r"\figure{inserted}{test.figure.arrow}"+"\n\n")
        graph.click_concept('1.1'); graph.click_concept('2.1')
        unit = block(page); unit.locator(':scope > summary').click()
        assert unit.locator('.kg-body-figure').count() == 3
        assert unit.locator('.user-note').count() == 2
        assert not page.locator('#info_panel .kg-unmatched-notes').count()
        paragraph = unit.locator('.concept-line').filter(has_text='After the figure.').first
        assert paragraph.evaluate("e=>e.nextElementSibling.matches('.user-note') && e.nextElementSibling.textContent.includes('Passage observation')")
        figure_line = unit.locator('.kg-body-figure[data-figure-slot="vector"]').first.locator('xpath=ancestor::div[contains(@class,"concept-line")][1]')
        assert figure_line.evaluate("e=>e.nextElementSibling.matches('.user-note') && e.nextElementSibling.textContent.includes('Figure observation')")
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('width', [390, 1280], ids=['phone', 'desktop'])
def test_minkowski_figure(fast_repo_browser_output, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, fast_repo_browser_output,
                             {'viewport': {'width': width, 'height': 900}}) as graph:
        page = graph.page
        graph.click_concept('sr.minkowski_diagram')
        page.locator('#kg_view_select').select_option('details')
        unit = page.locator('#info_panel > [data-content-block-id="sr.minkowski_diagram.boost"]')
        summary = unit.locator(':scope > summary')
        assert summary.locator('.kg-content-preview svg').is_visible()
        host = unit.locator('kg-interactive-figure')
        slider = host.locator('input')
        assert slider.count() == 0
        summary.click()
        slider.wait_for()
        assert host.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        assert not unit.locator('.kg-body-figure .concept-graphic').is_visible()
        cells = host.locator('tbody tr:last-child td')
        assert cells.all_text_contents() == ['0.00', '4.00', '16.00']
        host.locator('button').first.click()
        assert cells.all_text_contents() == ['3.00', '5.00', '16.00']
        slider.press('Home')
        assert cells.all_text_contents() == ['17.21', '17.67', '16.00']
        slider.press('End')
        assert cells.first.inner_text().startswith('-')
        host.get_by_text('Reset').click()
        assert slider.input_value() == '0.6'
        summary.click()
        slider.wait_for(state='detached')
        summary.click()
        slider.wait_for()
        assert slider.count() == 1


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('width', [320, 390, 1280], ids=["narrow", "phone", "desktop"])
def test_shear_keeps_arrow_and_reading_fixed(fast_repo_browser_output, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, fast_repo_browser_output,
                             {'viewport': {'width': width, 'height': 900}}) as graph:
        page = graph.page
        graph.click_concept('math.tensor_transformation_law')
        page.locator('#kg_view_select').select_option('details')
        unit = page.locator('#info_panel > [data-content-block-id="math.tensor_transformation_law.shear"]')
        unit.locator(':scope > summary').click()
        host = unit.locator('kg-interactive-figure')
        slider = host.locator('input')
        slider.wait_for()
        arrow = host.locator('svg path[transform]')
        initial = arrow.get_attribute('transform')
        cells = host.locator('tbody td:last-child')
        for k, x, weight in [('1', '5', '2'), ('1.5', '6', '0'), ('2', '7', '−2'), ('-2', '−1', '14')]:
            slider.fill(k)
            assert cells.all_text_contents() == [x, '2', '4', weight, '24']
            assert arrow.get_attribute('transform') == initial
            assert host.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        host.get_by_text('Reset').click()
        assert cells.all_text_contents() == ['3', '2', '4', '6', '24']
        units = host.locator('tbody tr > td:nth-child(2)')
        assert units.all_text_contents() == ['L₁', 'L₂', '°C/L₁', '°C/L₂', '°C']
        slider.fill('1')
        host.get_by_role('button', name='Metric tensor').click()
        assert slider.input_value() == '1'
        assert arrow.get_attribute('transform') == initial
        matrix = host.locator('.shear-matrix').last.locator('span')
        assert matrix.all_text_contents() == ['1', '−1', '−1', '2']
        assert cells.last.inner_text() == '25 − 20 + 8 = 13 cm²'
        assert units.all_text_contents() == ['L₁', 'L₂', 'cm²/(LᵢLⱼ)', 'cm²']
        slider.fill('1.95')
        assert matrix.all_text_contents() == ['1', '−1.95', '−1.95', '4.8025']
        assert host.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        host.get_by_role('button', name='Reset').click()
        assert matrix.all_text_contents() == ['1', '0', '0', '1']
        host.get_by_role('button', name='Vector & covector').click()
        assert cells.all_text_contents() == ['3', '2', '4', '6', '24']
        assert units.all_text_contents() == ['L₁', 'L₂', '°C/L₁', '°C/L₂', '°C']


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('width', [320, 1280], ids=['phone', 'desktop'])
def test_travelling_clock(fast_repo_browser_output, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, fast_repo_browser_output,
                             {'viewport': {'width': width, 'height': 900}}) as graph:
        page = graph.page
        graph.click_concept('sr.time_dilation')
        page.locator('#kg_view_select').select_option('details')
        unit = page.locator('#info_panel > [data-content-block-id="sr.time_dilation.travelling_clock"]')
        summary = unit.locator(':scope > summary')
        summary.click()
        host = unit.locator('kg-interactive-figure')
        speed = host.get_by_role('slider', name='Ship speed β')
        scrub = host.get_by_role('slider', name='Earth time in seconds')
        play = host.locator('[data-play]')
        values = host.locator('[data-value]')
        scrub.wait_for()
        assert host.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        assert values.all_text_contents() == ['10.00 s', '5.00 s', '8.00 s']
        assert host.locator('[data-pulses] path').count() == 3
        energy = host.locator('[data-energy]')
        assert energy.is_visible()
        assert '6,241 TWh' in energy.inner_text()
        speed.fill('0.01')
        assert '1.43 days' in energy.inner_text()
        speed.fill('0')
        assert energy.inner_text() == "0 TWh"
        assert values.all_text_contents() == ['10.00 s'] * 3
        assert host.locator('[data-pulses] path').count() == 0
        speed.fill('0.99')
        assert values.all_text_contents() == ['10.00 s', '0.71 s', '1.41 s']
        speed.fill('0.6')
        host.get_by_role('button', name='Reset').click()
        assert values.all_text_contents() == ['0.00 s'] * 3
        play.click()
        page.wait_for_function('() => document.querySelector("[data-clock=time] [data-value]").textContent !== "0.00 s"')
        play.click()
        assert play.inner_text() == 'Play'
        scrub.fill('5')
        assert values.all_text_contents() == ['5.00 s', '2.50 s', '4.00 s']
        summary.click()
        scrub.wait_for(state='detached')
        summary.click()
        scrub.wait_for()
        assert scrub.input_value() == '5'
        route = host.get_by_role('checkbox', name='Round trip')
        route.check()
        hulls = host.locator('[data-hull]')
        def scales():
            return hulls.evaluate_all('els => els.map(e => e.transform.baseVal[0].matrix.a)')
        scrub.fill('20')
        assert values.all_text_contents() == ['20.00 s', '10.00 s', '16.00 s']
        assert scales() == [-1, 1]
        speed.fill("0.95")
        assert scales() == [-1, 1]
        speed.fill("0.6")
        scrub.fill('26')
        assert host.locator('[data-now]').text_content().endswith('8.40')
        assert host.locator('[data-then]').text_content().endswith('9.75')
        scrub.fill('32')
        assert scales() == [-1, -1]
        assert values.all_text_contents() == ['32.00 s', '16.00 s', '25.60 s']
        scrub.fill('40')
        assert values.all_text_contents() == ['40.00 s', '32.00 s', '32.00 s']
        assert host.locator('[data-pulses] path').count() == 0
        speed.fill('0')
        assert energy.inner_text() == "0 TWh"
        assert scales() == [1, 1]
        speed.fill('0.6')
        route.uncheck()
        scrub.fill('39.95')
        play.click()
        host.get_by_role('button', name='Play').wait_for()
        assert values.all_text_contents() == ['40.00 s', '20.00 s', '32.00 s']
        assert play.inner_text() == 'Play'
        play.click()
        host.get_by_role('button', name='Pause').wait_for()
        page.locator('#info_panel').evaluate('e => e.scrollTop = 0')
        host.get_by_role('button', name='Play').wait_for()
        assert not graph.page_errors


@pytest.mark.browser
@pytest.mark.browser_full
@pytest.mark.parametrize('width', [320, 1280], ids=['phone', 'desktop'])
def test_two_pulse_experiment(fast_repo_browser_output, playwright_browser, width):
    api, browser = playwright_browser
    with _open_browser_graph(api, browser, fast_repo_browser_output,
                             {'viewport': {'width': width, 'height': 920}}) as graph:
        page = graph.page
        graph.click_concept('sr.mass_energy_equivalence')
        page.locator('#kg_view_select').select_option('details')

        def experiment(name):
            unit = page.locator(f'#info_panel > [data-content-block-id="sr.mass_energy_equivalence.{name}"]')
            unit.locator(':scope > summary').click()
            return unit.locator('kg-interactive-figure')

        pulse = experiment('light_emission')
        speed = pulse.get_by_role('slider')
        speed.wait_for()
        # At a common elapsed time the emitter covers β times the distance light travels.
        origin, moving = pulse.locator("[data-emitter]").evaluate_all(
            "es => es.map(e => e.transform.baseVal[0].matrix.e)")
        front = pulse.locator("[data-light]").last.evaluate("e => e.transform.baseVal[0].matrix.e")
        assert origin < moving < front
        assert (moving - origin) / (front - origin) == pytest.approx(0.6)
        assert pulse.locator('[data-total]').all_text_contents() == ['Total 100 J', 'Total 125 J']
        assert pulse.locator('[data-left]').last.text_content() == '← 25 J'
        assert pulse.locator('[data-right]').last.text_content() == '100 J →'
        speed.fill('0')
        assert pulse.locator('[data-emitter]').evaluate_all(
            'es => es[0].getAttribute("transform") === es[1].getAttribute("transform")')
        speed.fill('0.9')
        assert pulse.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        pulse.get_by_role('button', name='Play').click()
        pulse.get_by_role('button', name='Pause').click()
        left, right, left_prime, right_prime = pulse.locator("[data-light]").evaluate_all(
            "es => es.map(e => e.transform.baseVal[0].matrix.e)")
        assert (left, right) == (left_prime, right_prime)
        assert right < front
        ledger = experiment('light_inertia')
        ledger_speed = ledger.get_by_role('slider')
        assert ledger_speed.input_value() == '0.9'
        assert ledger.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        ledger_speed.fill('0.6')
        assert speed.input_value() == '0.6'
        assert ledger.locator('[data-result]').text_content().endswith('125 J − 100 J = 25 J')
        speed.fill('0')
        assert ledger.locator('[data-result]').text_content().endswith('100 J − 100 J = 0 J')
        ledger_speed.fill('0.8')
        assert pulse.locator('[data-result]').text_content().endswith('66.67 J')
        assert ledger.locator('svg').get_attribute('aria-label').endswith('66.67 J')

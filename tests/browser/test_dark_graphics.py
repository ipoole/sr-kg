from pathlib import Path

import pytest
from playwright.sync_api import expect

from tools.show_dark_graphics import render_review


@pytest.mark.browser
def test_dark_review_preserves_graphics_and_renders_both_paths(playwright_browser, tmp_path):
    _, browser = playwright_browser
    path = tmp_path / "dark-review.html"
    path.write_text(render_review(Path("data")), encoding="utf-8")
    page = browser.new_page(viewport={"width": 1200, "height": 850})
    try:
        page.goto(path.as_uri())
        expect(page.locator('canvas[data-loaded="true"]')).to_have_count(6)
        clock = page.locator("section").nth(0)
        field = page.locator("section").nth(1)
        black_hole = page.locator("section").nth(2)

        light_clock = clock.locator(".light .artwork svg")
        dark_clock = clock.locator(".dark .artwork svg")
        assert light_clock.locator("text").all_text_contents() == dark_clock.locator("text").all_text_contents()
        assert light_clock.locator("marker").first.get_attribute("id") == dark_clock.locator("marker").first.get_attribute("id")
        assert light_clock.locator("text").first.get_attribute("fill") != dark_clock.locator("text").first.get_attribute("fill")
        assert field.locator(".dark .artwork [data-dark-paint=surface]").first.get_attribute("fill") != "#fbfcff"
        dark_icon_svg = page.evaluate(
            """() => kgDarkenSvgArtwork(samples[1].icon)"""
        )
        assert 'fill="url(#sr4-core)"' in dark_icon_svg
        assert 'stop-color="#fff7cf"' not in dark_icon_svg
        for sample in (clock, field):
            assert sample.locator(".light canvas").evaluate("canvas => canvas.toDataURL()") != (
                sample.locator(".dark canvas").evaluate("canvas => canvas.toDataURL()")
            )
        motif = ".artwork [data-dark-paint=preserve]"
        assert black_hole.locator(f".light {motif}").evaluate("motif => motif.outerHTML") == (
            black_hole.locator(f".dark {motif}").evaluate("motif => motif.outerHTML")
        )
        icon_centre = """canvas => [...canvas.getContext('2d').getImageData(
          canvas.width / 2 - 12, canvas.height / 2 - 12, 24, 24
        ).data]"""
        assert black_hole.locator(".light canvas").evaluate(icon_centre) == (
            black_hole.locator(".dark canvas").evaluate(icon_centre)
        )
        assert black_hole.locator(".dark .artwork [data-dark-paint=surface]").get_attribute("fill") != (
            "#fbfcff"
        )

        light = clock.locator(".light")
        dark = clock.locator(".dark")
        assert light.bounding_box()["y"] == dark.bounding_box()["y"]
        page.set_viewport_size({"width": 390, "height": 844})
        assert light.bounding_box()["y"] < dark.bounding_box()["y"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    finally:
        page.close()


@pytest.mark.browser
def test_viewer_recolours_inline_graphics_in_place_and_refreshes_canvas_images(repo_browser_graph):
    page = repo_browser_graph.page
    page.emulate_media(color_scheme="light")
    repo_browser_graph.click_concept("sr.time_dilation")
    block = page.locator('#info_panel [data-content-block-id="sr.time_dilation.graphic"]').first
    graphic = block.locator(".concept-graphic > svg")
    light = graphic.evaluate("svg => svg.outerHTML")
    graphic.evaluate("svg => { window.originalClock = svg; }")
    was_open = block.evaluate("block => block.open")
    module_image = """() => kgModuleGraphicImage('sr.electromagnetic_structure_gauge_and_stress_energy').src"""
    light_icon = page.evaluate(module_image)

    page.emulate_media(color_scheme="dark")
    expect(page.locator("html")).to_have_attribute("data-kg-theme", "dark")
    assert graphic.evaluate("svg => svg === window.originalClock")
    assert graphic.evaluate("svg => svg.outerHTML") != light
    assert block.evaluate("block => block.open") == was_open
    assert page.evaluate(module_image) != light_icon

    page.emulate_media(color_scheme="light")
    expect(page.locator("html")).to_have_attribute("data-kg-theme", "light")
    assert graphic.evaluate("svg => svg.outerHTML") == light
    assert page.evaluate(module_image) == light_icon

    page.emulate_media(color_scheme="dark")
    expect(page.locator("html")).to_have_attribute("data-kg-theme", "dark")
    page.evaluate("""() => kgExecuteViewerCommand({
      command: "select", target: "module:gr.schwarzschild_geometry_and_black_holes"
    })""")
    frame = page.locator("#info_panel .module-figure svg > [data-dark-paint=surface]")
    expect(frame).not_to_have_attribute("fill", "#fbfcff")
    assert page.locator("#info_panel .module-figure [data-dark-paint=preserve]").count() == 1

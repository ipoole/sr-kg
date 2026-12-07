import pytest
from playwright.sync_api import expect


@pytest.mark.browser
def test_appearance_follows_system_and_remembers_only_the_local_choice(browser_graph):
    page = browser_graph.page
    page.emulate_media(color_scheme="light")
    browser_graph.click_concept("2.2")
    browser_graph.open_control_section("kg_appearance_section")
    appearance = page.locator("#kg_appearance_select")
    root = page.locator("html")
    expect(appearance).to_have_value("system")
    expect(root).to_have_attribute("data-kg-theme", "light")
    profile = page.evaluate("kgPersonalData.getSnapshot()")
    view = page.evaluate("kgViewerStateSnapshot()")
    camera = page.evaluate("({position: network.getViewPosition(), scale: network.getScale()})")

    page.emulate_media(color_scheme="dark")
    expect(root).to_have_attribute("data-kg-theme", "dark")
    appearance.select_option("light")
    expect(root).to_have_attribute("data-kg-theme", "light")
    assert page.evaluate("kgPersonalData.getSnapshot()") == profile
    assert page.evaluate("kgViewerStateSnapshot()") == view
    assert page.evaluate("({position: network.getViewPosition(), scale: network.getScale()})") == camera

    page.reload()
    expect(root).to_have_attribute("data-kg-theme", "light")
    browser_graph.open_control_section("kg_appearance_section")
    expect(appearance).to_have_value("light")
    appearance.select_option("dark")
    page.emulate_media(color_scheme="light")
    expect(root).to_have_attribute("data-kg-theme", "dark")
    appearance.select_option("system")
    expect(root).to_have_attribute("data-kg-theme", "light")


@pytest.mark.browser
def test_dark_palette_recolours_graph_and_an_active_tutorial(browser_graph):
    page = browser_graph.page
    page.emulate_media(color_scheme="light")
    browser_graph.open_control_section("kg_tutorials_section")
    page.locator('[data-tutorial-id="viewer-tour"]').click()
    page.locator("#kg_tutorial_start").click()
    page.wait_for_function("!kgTutorialPlaybackSnapshot().transitioning")
    step = page.evaluate("kgTutorialPlaybackSnapshot().stepIndex")
    narration = page.locator("#kg_tutorial_narration")
    expect(narration).to_be_visible()
    narration_background = narration.evaluate("el => getComputedStyle(el).backgroundColor")
    graph_colours = "edges.get().filter(edge => !edge.hidden).map(edge => edge.color.color).sort()"
    light_edge_colours = page.evaluate(graph_colours)
    assert light_edge_colours
    graph = page.locator("#mynetwork")
    light_background = graph.evaluate("el => getComputedStyle(el).backgroundColor")

    page.emulate_media(color_scheme="dark")
    expect(page.locator("html")).to_have_attribute("data-kg-theme", "dark")
    assert graph.evaluate("el => getComputedStyle(el).backgroundColor") != light_background
    assert narration.evaluate("el => getComputedStyle(el).backgroundColor") != narration_background
    assert page.evaluate(graph_colours) != light_edge_colours
    assert page.evaluate("kgTutorialPlaybackSnapshot().stepIndex") == step
    expect(narration).to_be_visible()

    page.emulate_media(color_scheme="light")
    expect(page.locator("html")).to_have_attribute("data-kg-theme", "light")
    assert page.evaluate(graph_colours) == light_edge_colours

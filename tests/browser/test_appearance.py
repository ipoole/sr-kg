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

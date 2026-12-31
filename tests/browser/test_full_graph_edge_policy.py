import pytest


KEY_RELATIONS = {'REQUIRES', 'DERIVES_FROM', 'CONSTRUCTED_FROM'}


def visible_relations(page):
    return set(page.evaluate("""() => edges.get().filter(e => !e.hidden).flatMap(e =>
      e.isModuleEdge ? Object.keys(e.relationCounts) : [e.relation])"""))


@pytest.mark.browser
@pytest.mark.parametrize('folded', [False, True])
@pytest.mark.parametrize('selection', ['concept', 'module'])
def test_context_relation_filter_survives_scope_and_folding(browser_graph, folded, selection):
    page = browser_graph.page
    before = page.evaluate('() => kgGlobalLayoutSnapshot()')
    assert visible_relations(page) <= KEY_RELATIONS
    page.locator('#kg_context_preset_select').select_option('connections')
    assert 'RELATED' in visible_relations(page)
    browser_graph.open_control_section('kg_modules_section')
    page.locator('.kg-module-item[data-module-id="test.m02_applications"]').click()
    if folded:
        page.locator('#kg_modules_collapse_all').click()
    if selection == 'concept':
        browser_graph.click_concept('2.1')
        assert 'RELATED' in visible_relations(page)
    else:
        assert 'RELATED' in visible_relations(page)
    page.locator('#kg_display_scope_select').select_option('context')
    assert 'RELATED' in visible_relations(page)
    page.locator('#kg_display_scope_select').select_option('full')
    assert 'RELATED' in visible_relations(page)
    assert page.evaluate('() => kgGlobalLayoutSnapshot()') == before
    page.locator('#kg_display_scope_select').select_option('overview')
    assert 'RELATED' in visible_relations(page)


@pytest.mark.browser
def test_real_full_graph_filters_internal_and_projected_edges(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    page.locator("#kg_context_preset_select").select_option("foundations")
    assert visible_relations(page) == KEY_RELATIONS | {'qm.SUPPORTED_BY'}
    page.locator('#kg_context_preset_select').select_option('prerequisites')
    page.locator('#kg_context_depth_select').select_option('one-hop')
    assert visible_relations(page) == {'REQUIRES', 'qm.SUPPORTED_BY'}
    shared_repo_browser_graph.open_control_section('kg_modules_section')
    page.locator('#kg_modules_expand_all').click()
    assert visible_relations(page) == {'REQUIRES', 'qm.SUPPORTED_BY'}
    assert page.evaluate('() => edges.get().some(e => !e.isModuleEdge && e.relation === "RELATED")')
    module_id = 'gr.foundations_and_spacetime_geometry'
    expected = page.evaluate("""id => kgComputeContext(
      {type: 'module', id},
      {preset: 'prerequisites', depth: 'one-hop'}
    ).edgeIds.sort()""", module_id)
    page.locator(f'.kg-module-item[data-module-id="{module_id}"]').click()
    page.locator('#kg_display_scope_select').select_option('context')
    actual = page.evaluate('() => edges.get().filter(e => !e.hidden).map(e => e.id).sort()')
    assert actual == expected


@pytest.mark.browser
def test_projected_module_edge_colour_uses_filtered_foundation_precedence(clean_repo_browser_graph):
    page = clean_repo_browser_graph.page
    page.emulate_media(color_scheme="light")
    context = page.locator("#kg_context_preset_select")

    def curvature_to_connections():
        return page.evaluate("""() => {
            const edge = edges.get().find(item => item.isModuleEdge && !item.hidden &&
              item.from === 'module::gr.curvature_and_gravitational_action' &&
              item.to === 'module::gr.connections_transport_and_motion');
            return {colour: edge.color.color, relations: Object.keys(edge.relationCounts)};
        }""")

    context.select_option("foundations")
    edge = curvature_to_connections()
    assert set(edge["relations"]) == KEY_RELATIONS
    assert edge["colour"] == "#d62728"

    page.evaluate("""() => kgExecuteViewerCommand({
      command: "set-context", preset: "custom", depth: "two-hops",
      customTraversals: ["REQUIRES", "DERIVES_FROM"].map(relation => ({relation, direction: "outgoing"}))
    })""")
    edge = curvature_to_connections()
    assert set(edge["relations"]) == {"REQUIRES", "DERIVES_FROM"}
    assert edge["colour"] == "#2ca02c"

    context.select_option("prerequisites")
    assert curvature_to_connections() == {"colour": "#ff7f0e", "relations": ["REQUIRES"]}

    context.select_option("connections")
    edge = curvature_to_connections()
    assert set(edge["relations"]) >= KEY_RELATIONS | {"RELATED"}
    assert edge["colour"] == "#4b5563"

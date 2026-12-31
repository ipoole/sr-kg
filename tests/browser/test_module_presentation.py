import pytest


@pytest.mark.browser
def test_repeated_folded_projection_reuses_module_label_measurements(repo_browser_graph):
    page = repo_browser_graph.page
    canvases_created = page.evaluate("""() => {
      const original = document.createElement.bind(document);
      let calls = 0;
      document.createElement = function(tagName, options) {
        if (String(tagName).toLowerCase() === "canvas") { calls += 1; }
        return original(tagName, options);
      };
      try {
        kgExecuteViewerCommand({command:'set-display-scope', value:'overview'});
        return calls;
      } finally {
        document.createElement = original;
      }
    }""")

    assert canvases_created == 0


@pytest.mark.browser
def test_stable_redraw_does_not_rescan_edges(repo_browser_graph):
    page = repo_browser_graph.page
    edge_reads = page.evaluate("""async () => {
      const original = edges.get.bind(edges);
      let calls = 0;
      edges.get = function(...args) {
        calls += 1;
        return original(...args);
      };
      try {
        network.redraw();
        await new Promise(resolve => requestAnimationFrame(resolve));
        calls = 0;
        network.redraw();
        await new Promise(resolve => requestAnimationFrame(resolve));
        return calls;
      } finally {
        edges.get = original;
      }
    }""")

    assert edge_reads == 0


@pytest.mark.browser
def test_tangent_space_graphic_caption_typesets_its_math(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    shared_repo_browser_graph.click_concept("math.tangent_space")

    page.locator('#info_panel > [data-content-block-id="math.tangent_space.graphic"]').evaluate("e=>e.open=true")
    caption = page.locator("#info_panel .concept-graphic-caption")
    caption.locator("mjx-container").first.wait_for()
    assert caption.locator("mjx-container").count() == 2
    assert "T_pM" not in caption.inner_text()
    assert "two-dimensional" in caption.inner_text()


@pytest.mark.browser
def test_authored_module_detail_graphic_is_optional_and_captioned(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    shared_repo_browser_graph.open_control_section("kg_modules_section")
    page.locator(
        '.kg-module-item[data-module-id="sr.spacetime_foundations"]'
    ).click()

    figure = page.locator('#info_panel .module-figure')
    assert figure.count() == 1
    assert figure.locator('svg[viewBox="0 0 768 480"]').count() == 1
    graphic_title = "SR-1 Spacetime and Lorentz Symmetry"
    graphic_anchor = "kg-toc-sr-spacetime-foundations-graphic"
    assert figure.locator('summary .kg-noteable-title').inner_text().strip() == graphic_title
    assert figure.get_attribute("id") == graphic_anchor
    assert figure.locator(".kg-note-block-action").get_attribute("data-anchor-section-key") == "graphic"
    caption = figure.locator("figcaption")
    assert "light cone" in caption.inner_text().lower()
    svg_box = figure.locator('svg[viewBox="0 0 768 480"]').bounding_box()
    body_box = figure.locator('.concept-figure-body').bounding_box()
    assert 0.47 <= svg_box['width'] / body_box['width'] <= 0.53
    caption_box = caption.bounding_box()
    assert caption_box['y'] >= svg_box['y'] + svg_box['height'] + 4
    for width in [390, 1280]:
        page.set_viewport_size({'width': width, 'height': 900})
        svg_box = figure.locator('.module-graphic > svg').bounding_box()
        caption_box = caption.bounding_box()
        assert caption_box['y'] >= svg_box['y'] + svg_box['height'] + 4
    graphic_link = page.locator(f'#info_panel .concept-toc a[href="#{graphic_anchor}"]')
    assert graphic_link.text_content().strip() == graphic_title

    page.locator(
        '.kg-module-item[data-module-id="math.m01_manifolds_and_coordinates"]'
    ).click()
    assert page.locator('#info_panel .module-figure').count() == 0
    assert page.locator('#info_panel .concept-toc a[href$="-graphic"]').count() == 0


@pytest.mark.browser
def test_maths_one_module_content_has_no_blank_rendered_lines(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    shared_repo_browser_graph.open_control_section("kg_modules_section")
    page.locator(
        '.kg-module-item[data-module-id="math.m01_manifolds_and_coordinates"]'
    ).click()

    blank_lines = page.locator("#info_panel .concept-line").evaluate_all(
        "lines => lines.filter(line => !line.textContent.trim()).length"
    )
    assert blank_lines == 0


@pytest.mark.browser
def test_real_module_label_ink_stays_inside_boxes(shared_repo_browser_graph):
    page = shared_repo_browser_graph.page
    result = page.evaluate("""() => {
      const ctx = network.canvas.frame.canvas.getContext('2d');
      const original = ctx.fillText, failures = [];
      const modules = nodes.get().filter(n => n.isModuleNode && !n.hidden);
      let painted = 0;
      ctx.fillText = function(text, x, y, ...args) {
        // Module labels use the distinctive foreground colour; ignore edge labels.
        if (this.fillStyle === '#111827' && text.trim()) {
          const metrics = this.measureText(text), matrix = this.getTransform();
          const left = matrix.a * (x-metrics.actualBoundingBoxLeft) + matrix.e;
          const right = matrix.a * (x+metrics.actualBoundingBoxRight) + matrix.e;
          const top = matrix.d * (y-metrics.actualBoundingBoxAscent) + matrix.f;
          const bottom = matrix.d * (y+metrics.actualBoundingBoxDescent) + matrix.f;
          const inside = modules.some(node => {
            const n = network.body.nodes[node.id], s = n.shape;
            const a = network.canvasToDOM({x:s.left,y:n.y+node.moduleGraphicLabelArea.top});
            const b = network.canvasToDOM({x:s.left+s.width,y:n.y+node.moduleGraphicLabelArea.bottom});
            const ratio = network.canvas.frame.canvas.width / network.canvas.frame.canvas.clientWidth;
            return left >= a.x*ratio-1 && right <= b.x*ratio+1 &&
              top >= a.y*ratio-1 && bottom <= b.y*ratio+1;
          });
          painted += 1;
          if (!inside) failures.push({text,left,right,top,bottom});
        }
        return original.call(this, text, x, y, ...args);
      };
      try { network.redraw(); } finally { ctx.fillText = original; }
      return {painted, failures};
    }""")
    assert result['painted'] >= 26
    assert result['failures'] == []


@pytest.mark.browser
def test_graphical_folded_module_places_rounded_landscape_above_smaller_text(
    clean_repo_browser_graph,
):
    # A previous concept selection can replace the Maths label with its proxy.
    page = clean_repo_browser_graph.page
    page.wait_for_function("""() => {
      const image = window.kgModuleGraphicImage &&
        window.kgModuleGraphicImage('sr.spacetime_foundations');
      return image && image.complete && image.naturalWidth === 768;
    }""")
    node = page.evaluate("() => nodes.get('module::sr.spacetime_foundations')")
    maths = page.evaluate("() => nodes.get('module::math.m01_manifolds_and_coordinates')")

    assert node['hasModuleGraphic'] is True
    assert 96 <= node['font']['bold']['size'] <= 128
    assert node['font']['size'] == 52
    assert node['font']['vadjust'] > 0
    assert node['label'].count('<b>') >= 2
    assert node['moduleGraphicLabelArea']['top'] < node['moduleGraphicLabelCenter']
    assert node['moduleGraphicLabelCenter'] < node['moduleGraphicLabelArea']['bottom']
    # vis applies separate baseline corrections to mixed-size title/count lines.
    assert abs(node['font']['vadjust'] - node['moduleGraphicLabelCenter']) < 160
    assert maths.get('hasModuleGraphic') is not True
    assert maths['font']['size'] == 80

    sr4 = page.evaluate(
        "() => nodes.get('module::sr.electromagnetic_fields')"
    )
    assert 72 <= sr4['font']['bold']['size'] <= 128
    assert sr4['font']['size'] == 52

    result = page.evaluate("""() => {
      const ctx = network.canvas.frame.canvas.getContext('2d');
      const original = ctx.drawImage, calls = [];
      ctx.drawImage = function(...args) {
        if (args.length === 5 && args[0].naturalWidth === 768) {
          calls.push({x:args[1], y:args[2], width:args[3], height:args[4]});
        }
        return original.apply(this, args);
      };
      try { network.redraw(); } finally { ctx.drawImage = original; }
      const shape = network.body.nodes['module::sr.spacetime_foundations'].shape;
      return {calls, box:{left:shape.left, top:shape.top, width:shape.width, height:shape.height}};
    }""")
    box = result['box']
    assert len(result['calls']) == page.evaluate("nodes.get().filter(node => node.hasModuleGraphic).length")
    sr1 = next(call for call in result['calls'] if (
        call['x'] >= box['left'] and call['y'] >= box['top'] and
        call['x'] + call['width'] <= box['left'] + box['width'] and
        call['y'] + call['height'] <= box['top'] + box['height']
    ))
    assert sr1['x'] >= box['left']
    assert sr1['y'] >= box['top']
    assert sr1['x'] + sr1['width'] <= box['left'] + box['width']
    assert sr1['y'] + sr1['height'] < box['top'] + box['height'] * 0.72
    assert sr1['width'] / sr1['height'] == pytest.approx(1.6)


def test_graphic_corner_rounding_tracks_the_inset_module_boundary(
    shared_repo_browser_graph,
):
    page = shared_repo_browser_graph.page
    result = page.evaluate("""() => {
      const node = nodes.get('module::gr.schwarzschild_geometry_and_black_holes');
      const layout = kgModuleGraphicLayout(
        node.moduleFootprintWidth, node.moduleFootprintHeight
      );
      const outer = Math.min(
        node.moduleFootprintWidth, node.moduleFootprintHeight
      ) * 0.18;
      return {
        actual: kgModuleGraphicCornerRadius(
          node.moduleFootprintWidth, node.moduleFootprintHeight, layout
        ),
        expected: outer - (layout.graphic.x + layout.graphic.y) / 2,
        oldIndependentRadius: Math.min(
          layout.graphic.width, layout.graphic.height
        ) * 0.11
      };
    }""")
    assert result['actual'] == pytest.approx(result['expected'])
    assert result['actual'] > 0


@pytest.mark.browser
def test_folded_module_represents_selected_concept_with_normal_selected_face(browser_graph):
    page = browser_graph.page
    browser_graph.open_control_section("kg_modules_section")
    page.locator("#kg_modules_collapse_all").click()
    browser_graph.click_concept("2.1")

    node = page.evaluate("() => nodes.get('module::test.m02_applications')")
    proxy = page.evaluate(
        "() => kgFoldedModuleConceptProxy('test.m02_applications')"
    )
    concept_node = page.evaluate("() => nodes.get('2.1')")

    assert node["selectedConceptProxyId"] == "2.1"
    assert node["label"].endswith("\n3 concepts")
    assert proxy["conceptId"] == "2.1"
    assert proxy["radius"] == pytest.approx(concept_node["visualSize"] * 1.4)
    assert proxy["borderWidth"] == 6
    assert proxy["moduleGraphicSuppressed"] is True
    assert page.locator('.kg-node-label[data-node-id="2.1"]').is_visible()
    assert page.locator(
        '.kg-node-label[data-node-id="2.1"]'
    ).inner_text().split() == ["2.1", "Beta"]

    drawn = page.evaluate("""() => {
      const expected = kgFoldedModuleConceptProxy('test.m02_applications');
      const ctx = network.canvas.frame.canvas.getContext('2d');
      const originalArc = ctx.arc, originalStroke = ctx.stroke;
      let activeArc = null, match = null;
      ctx.arc = function(x, y, radius, ...args) {
        activeArc = {x, y, radius};
        return originalArc.call(this, x, y, radius, ...args);
      };
      ctx.stroke = function(...args) {
        if (activeArc && Math.abs(activeArc.x - expected.x) < 0.01 &&
            Math.abs(activeArc.y - expected.y) < 0.01 &&
            Math.abs(activeArc.radius - expected.radius) < 0.01) {
          match = {...activeArc, lineWidth:this.lineWidth, strokeStyle:this.strokeStyle};
        }
        return originalStroke.apply(this, args);
      };
      try { network.redraw(); } finally {
        ctx.arc = originalArc;
        ctx.stroke = originalStroke;
      }
      return match;
    }""")
    assert drawn["lineWidth"] == 6
    assert drawn["strokeStyle"] == "#000000"

    page.evaluate("kgExecuteViewerCommand({command:'select',target:'module:test.m01_foundations'})")
    assert page.evaluate(
        "() => nodes.get('module::test.m02_applications').selectedConceptProxyId"
    ) == ""
    assert not page.locator('.kg-node-label[data-node-id="2.1"]').is_visible()
    assert browser_graph.page_errors == []


@pytest.mark.browser
def test_folded_module_keeps_thick_outline_only_for_module_selection(browser_graph):
    page = browser_graph.page
    browser_graph.open_control_section("kg_modules_section")
    page.locator("#kg_modules_collapse_all").click()

    page.locator(
        '.kg-module-item[data-module-id="test.m02_applications"]'
    ).click()
    selected_module = page.evaluate(
        "() => nodes.get('module::test.m02_applications')"
    )
    assert selected_module["borderWidthSelected"] == 6
    assert page.evaluate("() => network.getSelectedNodes()") == [
        "module::test.m02_applications"
    ]

    browser_graph.click_concept("2.1")
    concept_proxy = page.evaluate(
        "() => nodes.get('module::test.m02_applications')"
    )
    assert concept_proxy["selectedConceptProxyId"] == "2.1"
    assert concept_proxy["borderWidthSelected"] == 2


@pytest.mark.browser
def test_selected_concept_replaces_authored_folded_module_graphic(
    shared_repo_browser_graph,
):
    page = shared_repo_browser_graph.page
    shared_repo_browser_graph.click_concept("sr.four_vectors")

    node = page.evaluate("() => nodes.get('module::sr.relativistic_mechanics')")
    assert node["hasModuleGraphic"] is True
    assert node["selectedConceptProxyId"] == "sr.four_vectors"

    landscape_draws_inside_module = page.evaluate("""() => {
      const nodeId = 'module::sr.relativistic_mechanics';
      const shape = network.body.nodes[nodeId].shape;
      const ctx = network.canvas.frame.canvas.getContext('2d');
      const original = ctx.drawImage, calls = [];
      ctx.drawImage = function(...args) {
        if (args.length === 5) {
          const [image, x, y, width, height] = args;
          if (x >= shape.left && y >= shape.top &&
              x + width <= shape.left + shape.width &&
              y + height <= shape.top + shape.height) {
            calls.push({width, height, sourceWidth:image.naturalWidth});
          }
        }
        return original.apply(this, args);
      };
      try { network.redraw(); } finally { ctx.drawImage = original; }
      return calls;
    }""")
    assert landscape_draws_inside_module == []
    assert page.locator(
        '.kg-node-label[data-node-id="sr.four_vectors"]'
    ).is_visible()
    assert shared_repo_browser_graph.page_errors == []


@pytest.mark.browser
def test_module_corners_and_secondary_count_scale_with_box(browser_graph):
    page = browser_graph.page
    browser_graph.open_control_section('kg_modules_section')
    page.locator('#kg_modules_collapse_all').click()
    node = page.evaluate("() => nodes.get('module::test.m02_applications')")
    shorter_side = min(node['moduleFootprintWidth'], node['moduleFootprintHeight'])
    assert node['shapeProperties']['borderRadius'] == pytest.approx(shorter_side * 0.18)
    assert node['font']['size'] == 80
    assert '<b>Applications</b>' in node['label']
    assert node['label'].endswith('\n3 concepts')
    assert node['scaling']['label']['drawThreshold'] == 0
    assert page.evaluate("""() => {
      network.moveTo({scale:0.01, animation:false});
      network.redraw();
      return network.body.nodes['module::test.m02_applications'].labelModule.visible();
    }""")


@pytest.mark.browser
def test_large_module_title_font_is_capped_without_changing_footprint(browser_graph):
    page = browser_graph.page
    browser_graph.open_control_section('kg_layouts_section')
    page.locator('#kg_layout_edit_toggle').check()
    page.evaluate("""() => {
      network.moveNode('2.1', 15000, 18000);
      network.emit('dragEnd', {nodes:['2.1']});
    }""")
    before = page.evaluate("() => kgGlobalLayoutSnapshot()")
    browser_graph.open_control_section('kg_modules_section')
    page.locator('#kg_modules_collapse_all').click()
    node = page.evaluate("() => nodes.get('module::test.m02_applications')")
    assert node['font']['bold']['size'] <= 160
    assert node['moduleFootprintWidth'] > 10000
    assert page.evaluate("() => kgGlobalLayoutSnapshot()") == before


@pytest.mark.browser
def test_module_counts_keep_fixed_font_size_after_footprint_changes(browser_graph):
    page = browser_graph.page
    browser_graph.open_control_section('kg_modules_section')
    page.locator('#kg_modules_collapse_all').click()
    before = page.evaluate("() => nodes.get().filter(n => n.isModuleNode).map(n => n.font.size)")
    assert before == [80, 80]
    page.locator('#kg_modules_expand_all').click()
    browser_graph.open_control_section('kg_layouts_section')
    page.locator('#kg_layout_edit_toggle').check()
    page.evaluate("""() => {
      network.moveNode('2.1', 15000, 18000);
      network.emit('dragEnd', {nodes:['2.1']});
    }""")
    page.locator('#kg_modules_collapse_all').click()
    assert page.evaluate("() => nodes.get().filter(n => n.isModuleNode).map(n => n.font.size)") == before




@pytest.mark.browser
@pytest.mark.parametrize('folded', [False, True])
def test_edges_remain_visible_at_low_zoom_without_changing_authored_styles(browser_graph, folded):
    page = browser_graph.page
    page.locator('#kg_display_scope_select').select_option('overview')
    if folded:
        browser_graph.open_control_section('kg_modules_section')
        page.locator('#kg_modules_collapse_all').click()
    result = page.evaluate("""() => {
      const edge = edges.get().find(e => !e.hidden && e.kgHoverable);
      const original = JSON.stringify(edges.get(edge.id));
      const samples = [1, 0.05, 0.02, 1].map(scale => {
        network.moveTo({scale, animation:false});
        network.redraw();
        return {scale, width:network.body.edges[edge.id].options.width};
      });
      return {original, after:JSON.stringify(edges.get(edge.id)), samples, base:edge.width};
    }""")
    assert result['original'] == result['after']
    assert result['samples'][0]['width'] == pytest.approx(result['base'])
    assert result['samples'][-1]['width'] == pytest.approx(result['base'])
    for sample in result['samples'][1:3]:
        assert sample['width'] * sample['scale'] >= 1.49


@pytest.mark.browser
@pytest.mark.parametrize('folded', [False, True])
def test_zoomed_out_edge_hover_still_emphasises_and_restores(browser_graph, folded):
    browser_graph.page.locator('#kg_display_scope_select').select_option('overview')
    if folded:
        browser_graph.open_control_section('kg_modules_section')
        browser_graph.page.locator('#kg_modules_collapse_all').click()
    result = browser_graph.page.evaluate("""() => {
      const edge = edges.get().find(e => !e.hidden && e.kgHoverable);
      network.moveTo({scale:0.02, animation:false});
      network.redraw();
      const before = network.body.edges[edge.id].options.width;
      network.emit('hoverEdge', {edge:edge.id});
      network.redraw();
      const hovered = network.body.edges[edge.id].options.width;
      network.emit('blurEdge', {edge:edge.id});
      network.redraw();
      return {before, hovered, after:network.body.edges[edge.id].options.width};
    }""")
    assert result['hovered'] > result['before']
    assert result['after'] == pytest.approx(result['before'])


@pytest.mark.browser
def test_expanded_module_titles_follow_boundaries_and_fit_without_layout_changes(browser_graph):
    page = browser_graph.page
    before = page.evaluate('() => kgGlobalLayoutSnapshot()')
    page.locator('#kg_display_scope_select').select_option('overview')
    labels = page.evaluate('() => kgExpandedModuleLabelSnapshot()')
    outlines = {b['moduleId']: b for b in page.evaluate('() => kgExpandedModuleOutlineSnapshot()')}
    assert len(labels) == 2
    assert len({label['fontSize'] for label in labels}) == 1
    for label in labels:
        box = outlines[label['moduleId']]
        assert label['fontSize'] == 72
        assert len(label['lines']) <= 2
        assert label['top'] >= box['contentBottom']
        assert label['bottom'] <= box['bottom']
        assert label['x'] == pytest.approx((box['left'] + box['right']) / 2)
        assert label['lines'] and label['width'] <= 1000
        assert label['height'] > 0
    page.evaluate("kgExecuteViewerCommand({command:'fit',value:'displayed'})")
    page.wait_for_timeout(700)
    assert page.evaluate("""() => kgExpandedModuleLabelSnapshot().every(label => {
      const p=network.canvasToDOM({x:label.x,y:label.bottom});
      return p.y < document.querySelector('#mynetwork').clientHeight;
    })""")
    browser_graph.open_control_section('kg_modules_section')
    page.locator('.kg-module-item[data-module-id="test.m02_applications"]').click()
    assert page.evaluate("""() => kgExpandedModuleLabelSnapshot()
      .find(label=>label.moduleId==='test.m02_applications').selected""")
    page.locator('#kg_modules_collapse_all').click()
    assert page.evaluate('() => kgExpandedModuleLabelSnapshot()') == []
    page.locator('#kg_modules_expand_all').click()
    page.locator('#kg_display_scope_select').select_option('context')
    assert page.evaluate('() => kgExpandedModuleLabelSnapshot()') == []
    assert page.evaluate('() => kgGlobalLayoutSnapshot()') == before
    assert not browser_graph.page_errors


@pytest.mark.browser
def test_folded_module_text_is_visually_centred_in_available_area(shared_repo_browser_graph):
    result = shared_repo_browser_graph.page.evaluate("""() => {
      const ctx=network.canvas.frame.canvas.getContext('2d'), fill=ctx.fillText;
      const modules=nodes.get().filter(n=>n.isModuleNode && !n.hidden);
      const originals={}, ink={}; let active=null;
      modules.forEach(n=>{
        const live=network.body.nodes[n.id]; originals[n.id]=live.draw;
        live.draw=function(...args){active=n.id;
          try{return originals[n.id].apply(this,args)}finally{active=null}};
      });
      ctx.fillText=function(text,x,y,...args){
        if(active && this.fillStyle==='#111827' && text.trim()){
          const m=this.measureText(text), t=this.getTransform();
          const r=ink[active]||(ink[active]={top:Infinity,bottom:-Infinity});
          r.top=Math.min(r.top,t.d*(y-m.actualBoundingBoxAscent)+t.f);
          r.bottom=Math.max(r.bottom,t.d*(y+m.actualBoundingBoxDescent)+t.f);
        }
        return fill.call(this,text,x,y,...args);
      };
      try{network.redraw()}finally{
        ctx.fillText=fill;
        modules.forEach(n=>network.body.nodes[n.id].draw=originals[n.id]);
      }
      const ratio=ctx.canvas.width/ctx.canvas.clientWidth;
      return modules.map(n=>{
        const p=network.getPositions([n.id])[n.id];
        const target=network.canvasToDOM({x:p.x,y:p.y+n.moduleGraphicLabelCenter});
        return {id:n.moduleId,error:Math.abs((ink[n.id].top+ink[n.id].bottom)/2-target.y*ratio)
          /(network.getScale()*ratio)};
      });
    }""")
    assert result
    assert all(item['error'] < 5 for item in result), result

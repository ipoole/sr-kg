from pathlib import Path
import pytest

ASSETS = Path(__file__).resolve().parents[2] / "srkg/viewer_assets"


@pytest.fixture
def algorithms_page(playwright_browser):
    _, browser = playwright_browser
    page = browser.new_page()
    page.add_script_tag(path=str(ASSETS / "graph_model.js"))
    page.add_script_tag(path=str(ASSETS / "vis_network_adapter.js"))
    yield page
    page.close()


@pytest.mark.browser
@pytest.mark.parametrize("depth,expected", [
    ("one-hop", ["a", "b"]),
    ("two-hops", ["a", "b", "c"]),
    ("three-hops", ["a", "b", "c", "d"]),
    ("transitive", ["a", "b", "c", "d", "e"]),
])
def test_context_depth_handles_cycles_and_invalid_endpoints(algorithms_page, depth, expected):
    result = algorithms_page.evaluate("""depth => {
      const graph = [
        {id:'ab',from:'a',to:'b',relation:'REQUIRES'},
        {id:'bc',from:'b',to:'c',relation:'REQUIRES'},
        {id:'ca',from:'c',to:'a',relation:'REQUIRES'},
        {id:'cd',from:'c',to:'d',relation:'REQUIRES'},
        {id:'de',from:'d',to:'e',relation:'REQUIRES'},
        {id:'bad',from:'a',to:'missing',relation:'REQUIRES'}
      ];
      const before = JSON.stringify(graph);
      const result = kgGraphModel.computeContextSubgraph(['a','a'],
        {preset:'prerequisites',depth}, graph, {REQUIRES:{directed:true}},
        {a:true,b:true,c:true,d:true,e:true});
      return {result,unchanged:before===JSON.stringify(graph)};
    }""", depth)
    assert result["result"]["nodeIds"] == expected
    assert "bad" not in result["result"]["edgeIds"]
    assert result["unchanged"]


@pytest.mark.browser
def test_custom_traversal_supports_reverse_and_undirected_relations(algorithms_page):
    assert algorithms_page.evaluate("""() => kgGraphModel.computeContextSubgraph(['b'],
      {preset:'custom',depth:'one-hop',customTraversals:[
        {relation:'DERIVES_FROM',direction:'incoming'},
        {relation:'RELATED',direction:'undirected'}]},
      [{id:'ab',from:'a',to:'b',relation:'DERIVES_FROM'},
       {id:'bc',from:'b',to:'c',relation:'RELATED'},
       {id:'db',from:'d',to:'b',relation:'REQUIRES'}],
      {DERIVES_FROM:{directed:true},RELATED:{directed:false}}, {})
      .nodeIds""") == ["a", "b", "c"]


@pytest.mark.browser
def test_folded_boundary_groups_preserve_directions_counts_and_flags(algorithms_page):
    groups = algorithms_page.evaluate("""() => {
      const graph = [
        {id:'e2',from:'a',to:'c',relation:'REQUIRES'},
        {id:'e1',from:'b',to:'c',relation:'DERIVES_FROM'},
        {id:'internal',from:'a',to:'b',relation:'REQUIRES'},
        {id:'hidden',from:'a',to:'d',relation:'REQUIRES'},
        {id:'reverse',from:'c',to:'a',relation:'REQUIRES'},
        {id:'ordinary',from:'c',to:'d',relation:'RELATED'}];
      const rendered = Object.fromEntries(graph.map(edge=>[edge.id,{...edge}]));
      rendered.hidden.hidden=true;
      rendered.e2.kgContextEdge=true;
      rendered.e1.kgOverviewEdge=true;
      return kgGraphModel.groupBoundaryEdges(graph,rendered,
        {a:'module::m',b:'module::m',c:'c',d:'d'}, {a:true,b:true},'boundary::');
    }""")
    assert len(groups) == 2
    forward = next(group for group in groups if group["from"] == "module::m")
    reverse = next(group for group in groups if group["from"] == "c")
    assert forward["edgeIds"] == ["e1", "e2"]
    assert forward["relationCounts"] == {"REQUIRES": 1, "DERIVES_FROM": 1}
    assert forward["contextEdge"] and forward["overviewEdge"]
    assert reverse["edgeIds"] == ["reverse"]


@pytest.mark.browser
def test_declared_local_relation_roles_control_context_presets(algorithms_page):
    result = algorithms_page.evaluate("""() => {
      const definitions = {
        'history.INFLUENCED': {directed: true},
        'history.ASSUMES': {directed: true, context_role: 'prerequisite'},
        'history.BUILDS_ON': {directed: true, context_role: 'derivation'},
      };
      return Object.fromEntries(['connections', 'foundations', 'derivation', 'uses'].map(preset => [
        preset, kgGraphModel.contextPresetTraversals({preset}, definitions)
          .map(({relation, direction}) => relation + ':' + direction)
      ]));
    }""")
    assert result == {
        "connections": [
            f"history.{relation}:{direction}"
            for relation in ("ASSUMES", "BUILDS_ON", "INFLUENCED")
            for direction in ("incoming", "outgoing")
        ],
        "foundations": ["history.BUILDS_ON:outgoing", "history.ASSUMES:outgoing"],
        "derivation": ["history.BUILDS_ON:outgoing"],
        "uses": ["history.ASSUMES:incoming", "history.BUILDS_ON:incoming"],
    }


@pytest.mark.browser
def test_contraction_hops_keep_all_shortest_parent_candidates(algorithms_page):
    result = algorithms_page.evaluate("""() => kgGraphModel.contractionGraphPlan({
      anchorId:'a',adjacency:{a:['c','b'],b:['a','d'],c:['a','d'],d:['b','c'],z:[]}
    })""")
    assert result["depthByNode"] == {"a": 0, "b": 1, "c": 1, "d": 2}
    assert result["parentCandidates"]["d"] == ["b", "c"]
    assert result["maximumDepth"] == 2


@pytest.mark.browser
def test_vis_adapter_preserves_precise_positions_and_draw_only_widths(algorithms_page):
    result = algorithms_page.evaluate("""() => {
      const node={x:1.125,y:-2.875,shape:{left:-5,top:-6,width:12,height:14}};
      const edge={options:{width:1},edgeType:{getPoint:t=>({x:t,y:4})}};
      const network={body:{nodes:{a:node},edges:{e:edge}},
        canvas:{frame:{canvas:{id:'surface'}}},getPositions:()=>({fallback:{x:5,y:6}})};
      const adapter=kgCreateVisNetworkAdapter(network);
      adapter.setDrawnEdgeWidth('e',3);
      return {position:adapter.precisePosition('a'),fallback:adapter.precisePosition('fallback'),
        geometry:adapter.nodeGeometry('a'),point:adapter.edgePoint('e',0.5),
        width:edge.options.width,canvas:adapter.canvasElement().id,
        missing:adapter.nodeGeometry('missing'),missingEdge:adapter.edgePoint('missing',0.5)};
    }""")
    assert result["position"] == {"x": 1.125, "y": -2.875}
    assert result["fallback"] == {"x": 5, "y": 6}
    assert result["geometry"] == {"left": -5, "top": -6, "width": 12, "height": 14}
    assert result["point"] == {"x": 0.5, "y": 4}
    assert result["width"] == 3
    assert result["canvas"] == "surface"
    assert result["missing"] is None and result["missingEdge"] is None


@pytest.mark.browser
def test_overview_edges_clip_both_endpoints_and_fade_beneath_expanded_modules(algorithms_page):
    page = algorithms_page
    page.add_script_tag(path=str(ASSETS / 'graph_palette.js'))
    page.add_script_tag(path=str(ASSETS / 'graph_presentation.js'))
    result = page.evaluate("""() => {
      const canvas = document.createElement('canvas');
      canvas.width = 600; canvas.height = 200;
      const ctx = canvas.getContext('2d');
      const box = x => ({left:x,top:50,width:100,height:100,radius:18});
      const bounds = {a:box(0),b:box(500)};
      const edge = {fromId:'a',toId:'b',draw(ctx) {
        ctx.strokeStyle='#ff0000'; ctx.lineWidth=4;
        ctx.beginPath(); ctx.moveTo(50,100); ctx.lineTo(550,100); ctx.stroke();
      },drawArrows() {}};
      const originalDraw = edge.draw;
      const network = {body:{edges:{e:edge}},getScale:()=>1,DOMtoCanvas:p=>p};
      const adapter = kgCreateVisNetworkAdapter(network);
      const palette = kgCreateGraphPalette(false);
      const presentation = kgCreateGraphPresentation({network,
        moduleBoundary:id=>bounds[id],
        expandedOutlines:()=>[box(200)],
        palette:()=>palette});
      adapter.setLayeredEdges(['e']);
      adapter.drawLayeredEdges(ctx,presentation.clipModuleEdgeEndpoints);
      const pixel = x => [...ctx.getImageData(x,100,1,1).data];
      const clipped = [pixel(75),pixel(525)];
      const exposed = pixel(150);
      presentation.drawExpandedModuleBackgrounds(ctx);
      // Normal renderer calls must not paint summary links over the background.
      edge.draw(ctx); edge.drawArrows(ctx);
      const faded = pixel(250);
      adapter.setLayeredEdges([]);
      return {clipped,exposed,faded,restored:edge.draw===originalDraw};
    }""")
    assert result['clipped'] == [[0, 0, 0, 0], [0, 0, 0, 0]]
    assert result['exposed'] == [255, 0, 0, 255]
    assert result['faded'][1] > 200 and result['faded'][2] > 200
    assert result['restored']


@pytest.mark.browser
def test_context_grid_projects_folded_edges_and_scales_workbench_layout(algorithms_page):
    page = algorithms_page
    for asset in ("grid_layout.js", "context_layout.js"):
        page.add_script_tag(path=str(ASSETS / asset))
    result = page.evaluate("""() => {
      const ids = ['anchor', 'a', 'z', 'module::m'];
      const numbers = {anchor:'SR-2.1', a:'SR-1.10', z:'SR-1.9', 'module::m':'GR-1'};
      const graph = kgContextGrid.project(ids, [
        {from:'anchor',to:'a'}, {from:'anchor',to:'z'},
        {from:'a',to:'m1'}, {from:'a',to:'m2'}, {from:'z',to:'m2'},
        {from:'m1',to:'m2'}, {from:'outside',to:'a'}
      ], ids => ids.map(id => id.startsWith('m') ? 'module::m' : id));
      const candidate = {graph, anchorId:'anchor'};
      const run = positions => kgContextGrid.layout(candidate, positions, id => numbers[id]);
      const anchor = {x:123.25,y:-17.75};
      const actual = run({anchor, a:{x:-250,y:0}, z:{x:200,y:0}});
      const workbench = kgGridLayout.sizeAwareGrid({
        graph:{nodes:ids.map(id => ({id:numbers[id]})),
               edges:graph.edges.map(e => ({from:numbers[e.from], to:numbers[e.to]}))},
        anchor:numbers.anchor, positions:{[numbers.anchor]:{x:0,y:0}}
      });
      const expected = Object.fromEntries(ids.map(id => {
        const p = workbench[numbers[id]];
        return [id,{x:anchor.x+p.x*kgContextGrid.scale, y:anchor.y+p.y*kgContextGrid.scale}];
      }));
      return {edges:graph.edges, actual, expected, withoutStart:run({anchor})};
    }""")
    assert result["edges"] == [
        {"from": "anchor", "to": "a"}, {"from": "anchor", "to": "z"},
        {"from": "a", "to": "module::m"}, {"from": "z", "to": "module::m"},
    ]
    assert result["actual"] == result["expected"] == result["withoutStart"]
    assert result["actual"]["z"]["x"] < result["actual"]["a"]["x"]


@pytest.mark.browser
def test_mixed_fit_uses_stable_parent_order_and_full_module_sizes(algorithms_page):
    """GR-1.6 has a shared prerequisite reached through two folded paths."""
    for asset in ("grid_layout.js", "context_layout.js"):
        algorithms_page.add_script_tag(path=str(ASSETS / asset))
    result = algorithms_page.evaluate("""() => {
      const graph = {
        nodes: [
          {id: 'GR-1.1'}, {id: 'GR-1.2'}, {id: 'GR-1.6'},
          {id: 'MATHS-1', roundedBox: {halfWidth:97.125, halfHeight:206.78, radius:34.97}},
          {id: 'MATHS-2', roundedBox: {halfWidth:76.2, halfHeight:129.645, radius:27.43}},
          {id: 'SR-1', roundedBox: {halfWidth:166.99, halfHeight:179.6, radius:60.12}}
        ],
        edges: [
          {from:'GR-1.2', to:'GR-1.1'}, {from:'GR-1.6', to:'GR-1.2'},
          {from:'GR-1.2', to:'MATHS-1'}, {from:'GR-1.2', to:'SR-1'},
          {from:'GR-1.6', to:'MATHS-2'}, {from:'MATHS-2', to:'MATHS-1'}
        ]
      };
      const anchor = 'GR-1.6', positions = {[anchor]: {x:0,y:0}};
      const expected = kgGridLayout.sizeAwareGrid({graph, anchor, positions});
      graph.edges.reverse();
      graph.nodes.reverse();
      const actual = kgContextGrid.layout({graph,anchorId:anchor}, positions, id=>id);
      return Object.keys(actual).map(id => Math.hypot(
        actual[id].x / kgContextGrid.scale - expected[id].x,
        actual[id].y / kgContextGrid.scale - expected[id].y));
    }""")
    assert max(result) < 1e-6

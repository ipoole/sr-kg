# Layout workbench

Open [index.html](index.html) directly in a browser. The workbench runs locally
and needs no viewer build, package install, server, or network access.

1. Pick an example, open a DOT file, or paste DOT and click **Load DOT**.
2. Drag nodes and click a node or use the **Anchor** menu to choose the fixed
   node. Use **Save start** to keep those edits, or **Reset** to restore the last
   saved coordinates and anchor.
3. Choose an algorithm and click **Run layout**. Each run starts from the saved
   coordinates. Use **Start** and **Result** to toggle at the same zoom. **Fit**
   frames both arrangements when a result is available. Use + and − to zoom
   and drag the background to pan.
4. Use **Save case** to download the DOT, saved coordinates and anchor as one
   JSON file. **Open case** restores it for another session.

## Input and measurements

The DOT subset supports a single directed graph, named nodes, directed edge
chains, comments, optional separators, and node or edge attributes. The tool
uses a node's `label` attribute if present and otherwise displays “Node A”
for ID `A`. Styling attributes are ignored. Subgraphs, ports, HTML labels and
self-edges are outside the subset. The PhysicsKG example includes 15 concepts
from SR-1 and SR-2, their prerequisite and derivation edges, and starting positions
scaled from the authored SR layout.

Each algorithm receives the directed graph, the saved positions, the selected
node ID, and rectangular bounds measured from the circle and its label. It
returns a position per node in the same coordinate space. The two reference
algorithms either move nodes toward the anchor in steps that keep their
bounds clear or arrange them in deterministic top-down layers, breaking
cycles in input order.

The comparison shows mean displacement in graph units, bounding-box overlaps,
upward edges, proper edge crossings, and intersections between clipped straight
edges and other node/label bounds. Counts use rectangular footprints as a
conservative approximation. Parallel or coincident edges are visible in the
graph but have no separate score here. Layout width and height include labels.

Add a candidate to the algorithm list in `layout.js`. The page and the
measurements will use it through the same position interface. PhysicsKG's
Fit++ integration is tracked separately in issue #27.

Run the standalone tests from the repository root with a recent Node.js:

```sh
node --test tools/layout_workbench/layout.test.js
```

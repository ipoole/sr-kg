# Dark view and graphics

**Tools → Appearance** offers System, Light and Dark. System follows the running
device preference. The explicit setting is stored in this browser outside the
personal-data store. The choice applies to the viewer shell, Details and the graph.

Build the review page with:

```bash
conda run -n sr-kg python tools/show_dark_graphics.py
```

Open `output/dark-graphics-review.html` to compare the inline teaching graphics
and the canvas graph icons in light and dark. The prototype uses the same
graphics pipeline as the viewer, including the landscape frame around module
artwork. The review page runs independently of the viewer theme.

The transformer reads a copy of the source SVG. It adjusts lightness while
retaining hue and alpha in hexadecimal `fill`, `stroke` and `stop-color` values.
It also accepts named white. Pale shape fills and all-pale gradients are treated
as surfaces automatically. Text and arrowheads keep their foreground role.
Paint server references, geometry and opacity stay in place. Two optional
annotations describe the role of the paint on an element or its descendants.

- `data-dark-paint="surface"` darkens backgrounds and frames, including the
  stops of the field-tensor icon's gradient.
- `data-dark-paint="preserve"` leaves the paint of an already-dark motif alone,
  as in the black-hole graphic. The surrounding module frame can still darken.

The default build's 268 distinct SVGs use those paint forms and gradient
references. Graphics with other paint formats, such as embedded CSS, may need
additional handling. The viewer changes inline paints in place so open blocks
and note editors survive a switch. Graph icons are cached separately per theme.

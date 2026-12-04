# Homepage macros

A link such as `output/PhysicsKG.html?macro=time-dilation#concept-sr.time_dilation`
can name a published sequence. The hash is the fallback for editions without
the macro and for a launch that fails.

Author the sequence with **Record card actions** on a single tutorial card.
Press **Home** as the first action, then choose the concept, graph scope,
context, and detail block. Finish with a fit that adapts to the viewer's
viewport. Rehearse the card on desktop and phone. Export the draft and copy
the ordered `action` objects into `data/homepage_macros.yaml` as illustrated
below. A recorded selection already identifies its concept. Omit the search
commands that led to it and keep a single Home command at the start. The
card's pointers, narration and pauses are for tutorial playback.

```yaml
schema_version: 1
macros:
  time-dilation:
    domains: [sr]
    commands:
      - {command: home}
      # Copy the remaining action objects from the recorded card.
```

The generator validates up to 20 presentation commands per macro using the
tutorial command contract. An edition omits macros whose listed domains are
unavailable. The viewer runs the sequence once on page load and hands over
the resulting view. The URL contains the macro name, while its actions come
from the built-in catalogue. The viewer fits after the layout settles and
adds no playback pauses or intermediate history entries. A subsequent
selection creates an ordinary concept or module link.

A concept link can also opt into the standard view with
`output/PhysicsKG.html?focus=derivation#concept-sr.magnetic_field`.
This starts at Home, shows Both with a three-hop Derivation context, expands
the context modules and fits the graph. It applies Fit++ when the current
graph offers it. A concept with no Derivation neighbours gets a centred
single-node graph. A named macro takes precedence when a URL supplies both.

Quick start is available from **Tools → Quick start**. Explicit tutorial
links retain their own startup flow.

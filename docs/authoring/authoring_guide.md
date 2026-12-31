# Knowledge Base Authoring Guide

Use this guide for consistent teaching content. Read it before an authoring pass
and revisit it between modules. The [technical reference](technical_reference.md)
covers storage, graphics procedures and commands; the [schema](../design/kb_schema.md)
records the current implementation.

## Working method

Work within `domains/<id>/`, using current module membership for authoring batches.
Read each concept's blocks, edges, questions, references and graphic, plus its
neighbours, before changing it. Define its scope and genuine dependencies first.
Complete and check one module at a time; prefer one local commit per module.

Runtime CSV is authoritative. Separate exposition drafts are optional working
notes, not another publication to maintain. Preserve useful scope decisions and
unresolved questions in the domain's review/source worklists. Keep concept, block,
question and clarification identities stable: notes, ticks and tutorials use them.

When consolidating blocks, keep the surviving ID and point each retired ID to
its current replacement in the domain manifest’s `block_redirects` mapping.
Keep the owner and any annotated clarification slots. Update authored references
and voiced tutorial targets too. Redirects support older personal data.

## Teaching style

Aim for **70 on our succinct–expansive scale**. The [20 and 80 examples](exposition_style_scale.md)
calibrate expansiveness, not subject difficulty, prerequisites or word count.
Keep titles and statements concise; let bodies explain the reasoning.

**Give abstract mathematical objects a physical interpretation wherever possible.**
Use units where they clarify what a number measures or help the reader predict
or check a relationship. Carry them through physical examples and answers.
When working with pure numbers or normalised quantities, say so if the choice
might otherwise be unclear.

Use “because”, “so”, “given” and similar connections when they help the reader
follow an argument. Recall symbols and measurement conditions, with brief
parenthetical reminders where useful. Explain technical terms directly (“Affine
means…”). Acknowledge substantial algebra or non-obvious results, but do not hide
the step being taught behind “after some algebra”. Avoid padding, unexplained
symbol changes, patronising language and “obviously”. Formal derivations also
need connective prose.

Keep qualifications that help understand the science: assumptions, limitations,
alternative routes and why a step follows. Put commentary about our authoring
process, graph maintenance or migration decisions in review notes. Avoid repeatedly
telling learners how the KB was constructed.

### Make the provenance of each claim clear

A reader should be able to tell why a statement is justified, in prose as well
as in equations, even when they choose to skip the details. Use ordinary
connective prose. There is no need to label every step.

Use enough words to explain why the next step is needed. When changing from
one argument to another, say what the first has established, what question
it leaves open and how the next argument can answer it. A short summary of
two results can leave the reader to guess the connection.

- Distinguish a definition or convention from a physical assumption, observation
  or result. Recall familiar background briefly when its conditions matter
  (“Since the system is isolated, …”).
- For an established result, state what you need and use a `\cref` to the
  relevant argument, including one in the same concept. A glossary entry
  explains a symbol but may leave the reason for an equation unclear.
- For a direct consequence, “so” or “because” may suffice. If readers need to
  do some work, give them a starting point and an operation (“Substitute the
  two energies and collect the terms in velocity”). Put routine intermediate
  steps in a clarification when useful.
- Give a surprising step room. Invite a prediction, draw attention to the
  observation that upsets it and explain what can now be inferred. Emphasise
  the insight sparingly. Keep the decisive reasoning in the main text.
- A Definition can state the result upfront. In an Explanation, flag a result
  still to be established and say where the argument will come from. If there
  are two routes, use the introduction to distinguish their starting points
  and exactly what each establishes.

When a diagram supports an argument, keep the same quantities, signs and
order in the picture, worked example and algebra. Let the reader trace one
number through all three. Show which inputs are measured, which are inferred
and which remain unknown. Check that a diagram still makes sense if opened
on its own or with a different setting from the worked example.

## Blocks and sequential reading

Order a concept's blocks as a sensible exposition for someone reading them all
in sequence. Usually introduce meaning and motivation before detailed arguments
and applications; place conventions before the calculations that need them.
The first Definition supplies concept-reference previews, so make it the canonical
definition of the concept. Repeated kinds are allowed.

Every block has a stable ID, owner, sequence and kind, plus three authored levels:

| Level | Purpose |
| --- | --- |
| Title | Identify what this particular block contains; its kind badge is not its title. |
| Statement | Give its useful result or interpretation succinctly, visible while folded. |
| Body | Supply reasoning, detail or illustration that makes opening worthwhile. |

Write statements explicitly, as results rather than teasers or outlines. Include
essential conditions; a formula is useful if its symbols are understandable.
Do not automatically extract the first sentence. A body should add substance
rather than merely paraphrase its statement. Definitions can be short.

Aim for bite-sized blocks a learner can digest and mark read in a few minutes,
without imposing a word limit. Split long arguments at meaningful results.
Keep a question with its answer and a short worked example with its interpretation
when separating them would force the reader to reconstruct the argument. Each
part should state its starting result, introduce local notation and reach an
identifiable conclusion.

Treat each block as a **closure**. It should be readable on its own, with
every external dependency explicitly linked, including dependencies on other
blocks in the same concept. State the premises and the form of any result the
argument needs. Link external concepts or results at first use with `\cref` and
list external notation in the block glossary. For example, write
“Given `\cref{the invariant norm}{sr.momentum_four_vector.invariant_norm}`, …”
and state the form of the norm the calculation uses. The linked block can supply
the proof.

For example, a variational argument might have separate Derivation blocks for
forming the first variation, integrating by parts, and using arbitrary variations.
The second restates the first's needed expression, rather than repeating its
proof. A recipe selecting Derivation includes **all** those instances, not just
the first. Reuse the same title, statement and body in every occurrence.

## Block kinds

The agreed consolidated vocabulary is:

| Kind | Purpose |
| --- | --- |
| Definition | Precise meaning. |
| Derivation | An argument that establishes a result or constructs an object. |
| Explanation | Meaning, motivation, interpretation and intermediate reasoning. |
| Intuition | A qualitative mental model, analogy or visual way of thinking. |
| Example | A concrete illustration, including a worked calculation. |
| Graphic | A visual contribution, with an informative caption. |
| Convention | A choice of notation, signs, units, coordinates or gauge. |
| Warning | A limitation, trap or misconception. |
| Historical note | A historical problem, contribution or change of understanding. |
| Advanced | Further treatment for readers ready for greater depth or sophistication. |

Usually provide a Definition, Derivation and Explanation, adding other kinds
when useful. Do not invent proofs for definitions, postulates or primitive
structure. Derivation blocks in particular must explicitly knit together the
results supplied by linked dependent concepts: state the inputs being used and
show the argument that combines them into this block's result. Naming or linking
the dependencies is not enough. Explanation blocks should make those connections
accessible to a less experienced reader; their exposition can differ substantially
even when they use the same dependencies.
Advanced is supplementary to the chosen core treatment: do not hide a necessary
premise there merely because it is difficult. It can contain more technical
reasoning or perhaps an advanced application or consequence of the concept;
its title should identify the subject, not merely say “Advanced”.
Historical notes should explain the scientific contribution, not give detached
biographies; source attribution and treat disputed priority neutrally.

Runtime supports these ten authoring kinds, including `advanced`. Eight legacy
kinds remain loadable while existing modules are converted individually; new
authoring uses the consolidated vocabulary. See the [migration mapping](technical_reference.md#kind-migration).
Do not relabel blocks just to make them appear in a recipe.

## Local clarifications and reading trees

Each block owns its body. Refer to other blocks by ID and use local
clarifications for optional algebra, reminders or “Why exactly?” details:
`\explanation{stable-slot}{Title}{Body}`. They may nest, but have title/body only,
not formal statements or independent read ticks. Keep the main argument readable
without opening them. Preserve named slots and existing anonymous clarification
paths; annotations depend on them. Do not add `\explain` borrowing calls.

Reading trees are generated from graph edges and recipe-selected kinds. They
include every block of each selected kind, preserving authored sequence within
that kind; recipes currently group kinds in their specified order. Thus local
sequential order and recipe presentation need not be identical. Check both.
Never rely on an omitted block to supply an unstated premise.

## References and block glossaries

An **edge** is a formal graph relation. A **prose reference** is an authored
`\cref` and a **Symbols reference** is an entry in a block glossary.
Use **link** for the clickable element in the viewer.

Use `\cref{label}{concept.id}` for terminology or excursions; it previews the
canonical Definition. To point to a particular argument, use its stable block ID,
e.g. `\cref{the boost}{sr.lorentz_transformations.boost_formula}`. A block preview
shows its title, kind, statement and optional full body; “Go to block” opens its
owning concept and reveals the block. Previewing leaves the current reading tree
and selection in place. Neither reference creates a branch or dependency edge:
actual prerequisite supports still belong in the graph.

Use out-of-graph references and references against the direction of an edge
only for tangential material the reader can skip. A reference is out of graph
when its source and destination concepts have no directed path in either
direction and no direct `RELATED` edge. For a block reference, check the concept
that owns the destination block.

Use `\cref` for optional detours. Explain what the reader needs in the source
block first, then offer the reference as a refresher, a worked comparison, or
a later application. If the current argument relies on a premise or derivation
step, state what it uses and represent that dependency in the graph.

Here “concept:block” describes the destination, not literal colon syntax: use
the exact `block_id` from the content table. Refer to the needed result by name
(“Given the invariant norm, …”), rather than “click here”. Prefer a block target
when the reader needs a particular proof or qualification; use a concept target
for a definition. Keep the surrounding argument understandable without opening
the preview, and avoid self-links or links on every occurrence of a term.

Build a **block glossary** from notation the reader can see in that block's
title, statement, body or embedded figures. Include externally defined symbols
in first-use order. Match both the notation and its meaning, checking overloaded
glyphs, index positions and local labels. For example, \(A^\mu\) calls for the
raised four-potential entry. For an external concept or result mentioned only in
words, use `\cref` where the block depends on it. This applies to each block
individually, including prose-only overviews and neighbouring blocks of the same
concept.

Add a row to the owning domain's `block_symbols.csv` with the `block_id` and the
space-separated `symbol_id`s. The viewer renders these as the **Symbols:** row
at the top of the block. Each entry previews its name and short definition and
can expand the full definition in place. Keep equations free of symbol links and
introduce one-off notation locally. Keep Symbols rows off concept graphics and
put their symbol references in the accompanying text blocks.

Consult the domains' `symbols.csv` tables while drafting or revising equations.
Use the established notation for the meaning you intend and reuse the existing
symbol ID, including across domains. If a meaning needs a new entry, add it to
the domain that owns its defining block. Give it a stable ID, a short name, a
succinct definition and a link to that block. Where a glyph has several meanings,
each meaning has its own ID. For example, `gr.metric_determinant` and
`gr.spacetime_metric` distinguish the determinant from the metric. Put the ID
that matches the block's use in its Symbols row.

See the [schema for symbol and block glossary tables](../design/kb_schema.md#symbolscsv).

## Edges and arguments

Use the edge types declared by the edge's source domain. For a new domain,
declare the shared types it uses and describe any new types in its own
[edge key](../design/kb_schema.md#edges_keycsv). Use a Context role only when
the type answers the same question as the corresponding preset.

| Relation | Meaning |
| --- | --- |
| `DERIVES_FROM` | Genuine derivation dependency. |
| `CONSTRUCTED_FROM` | Structural, algebraic or differential construction. |
| `REQUIRES` | Prerequisite understanding. |
| `COMPONENT_OF` | Component or extracted part. |
| `INSTANCE_OF` | Example or special case. |
| `RELATED` | A useful connection without a sharper relation. |

The first three are Foundation edges. Derivation trees follow the first two,
and Teaching also follows `REQUIRES`.
Derivation/construction imply prerequisite understanding, so do not duplicate
these with `REQUIRES`. Taxonomic and Related edges imply no prerequisite, though
an independently justified Requires edge can coexist with taxonomy.

For each Foundation edge, show where the source concept uses the destination
with a forward prose reference or Symbols reference. A Symbols reference is
enough when it identifies the actual input. Use prose when the reader needs
to know which result is applied or how it enters the argument.

Write each justification as a self-contained sentence saying how the source
uses the destination. The viewer supplies the relationship introduction, so
start with the specific use. Keep routes traceable to foundations and distinguish
alternative arguments from jointly necessary premises. Where an indirect path
explains the dependency, use that path. Keep a direct edge when it identifies a
distinct input or proof route used by the source.

Prefer prerequisites earlier in the numbered reading order (Maths, SR, GR,
then module and concept number). Allow a later prerequisite when the argument
needs it. Check that cross-module dependencies leave the module graph acyclic.

## Equations, questions and graphics

State consequential notation and assumptions near their use. Follow the
[notation glossary](notation_glossary.md) and [equality style](equality_annotation_style.md).
Use explicit `c` in early introductions and dimensional checks; announce changes
to natural units. Split long display calculations into meaningful `aligned` rows
for phone widths.

In CSV, use **one** backslash: `\(\nabla_\mu V^\nu\)`,
`\[G_{\mu\nu}=\kappa T_{\mu\nu}\]`, `\cref{label}{gr.metric_tensor}`.
Doubled delimiters/commands do not render correctly. Inside `aligned`, row breaks
are `\\` followed by whitespace or a newline. CSV quoting is separate from TeX.

Write 3–6 progressive questions, normally with at most three calculations:
interpretation, misconception checks, useful numerical/algebraic work and
synthesis. Prefer automatic multiple choice when plausible distractors genuinely
test understanding; use self-assessment when recognition would make the task
shallow. Answers should teach, not just repeat the correct option. Keep question
and option IDs stable. See [technical details](technical_reference.md#study-questions).

Graphics should contribute geometry, comparison or a memorable visual model.
Use them within any suitable block kind: a figure can illustrate a derivation,
explanation or worked example as well as intuition. Choose the kind for the
content's teaching purpose, not to accommodate the artwork.
For a figure within prose, put `\figure{stable-slot}{domain.figure.id}` on its
own paragraph. Register its SVG, caption and descriptive alt text in the domain's
`figures.csv`. Set the block's optional `preview_figure` to that main-body slot
to show the same SVG at reduced scale beneath its folded statement. Choose one
recognisable preview; keep the caption with the full body figure. Figures may
also occur inside local clarifications, but those are not block previews.
Concepts need icons and useful detail variants; module graphics are optional
chapter-like mnemonics. Keep drawings, captions, registry and tests synchronised;
inspect rendering and legibility. See the [graphics workflow](technical_reference.md#graphics).

## Before handing back

Check scope, sequential flow, three-level content, assumptions, graph supports,
references, questions and graphics. Retain source IDs, clarification paths and
tutorial targets. Verify actual MathJax rendering at phone and desktop widths;
review validation warnings, and run appropriate unit/browser checks. Regenerate
ignored `output/PhysicsKG.html` for manual review; do not commit it. Record any
remaining issues. Commands and ownership details are in the [technical reference](technical_reference.md).

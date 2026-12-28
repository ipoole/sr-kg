"""Directory-backed knowledge-base loading and query helpers."""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from pathlib import Path
import re
from typing import Any

import pandas as pd

# Schema names remain re-exported for existing library callers.
from srkg.schema import (
    CONTENT_BLOCK_COLUMNS,
    CONTENT_BLOCK_KIND_DESCRIPTIONS,
    CONTENT_BLOCK_KINDS,
    STUDY_QUESTION_COLUMNS,
    STUDY_QUESTION_TYPES,
    STUDY_QUESTION_MARKING_MODES,
    STUDY_QUESTION_OPTION_COLUMNS,
    REFERENCE_COLUMNS,
    REFERENCE_LINK_COLUMNS,
    REFERENCE_LINK_SOURCE_TYPES,
    MODULE_COLUMNS,
    MODULE_MEMBER_COLUMNS,
    MODULE_SUPPORT_COLUMNS,
    MODULE_SUPPORT_TARGET_TYPES,
    MODULE_CONTENT_BLOCK_COLUMNS,
    MODULE_GRAPHIC_DESIGN_COLUMNS,
    KnowledgeBaseLoadError,
)
from srkg.table_validation import (
    validate_unique_concept_ids,
    validate_display_ids,
    validate_content_blocks,
    validate_study_questions,
    validate_references,
    validate_reference_links,
    validate_module_graphic_designs,
    validate_modules,
)
from srkg.domain_references import BuildWarning
from srkg.content_units import ContentRegistry, build_content_registry
from srkg.figures import load_figures
from srkg.data import (
    build_concepts,
    concept_domain,
    build_modules_from_dfs,
    load_edge_key,
    normalise_edges,
    validate_edge_endpoints,
)
from srkg.layout_persistence import (
    PublishedLayout,
    PublishedLayoutError,
    load_published_layout,
)
from srkg.model import Concept, ConceptSection, ContentBlock, Module, ModuleContentBlock
from srkg.domain_references import domain_namespace
from srkg.tutorials import Tutorial, TutorialLoadError, load_tutorials

DEFAULT_KB_FILES = {
    "figures": "figures.csv",
    "nodes": "nodes.csv",
    "edges": "edges.csv",
    "edge_key": "edges_key.csv",
    "content_blocks": "content_blocks.csv",
    "symbols": "symbols.csv",
    "block_symbols": "block_symbols.csv",
    "study_questions": "study_questions.csv",
    "study_question_options": "study_question_options.csv",
    "references": "references.csv",
    "reference_links": "reference_links.csv",
    "graphic_designs": "concept_graphic_designs.csv",
    "module_graphic_designs": "module_graphic_designs.csv",
    "modules": "modules.csv",
    "module_members": "module_members.csv",
    "module_supports": "module_supports.csv",
    "module_content_blocks": "module_content_blocks.csv",
    "layout": "layout.json",
    "tutorials": "tutorials.yaml",
}
SYMBOL_COLUMNS = ["symbol_id", "symbol", "name", "definition_block_id", "search_terms"]
SYMBOL_OPTIONAL_COLUMNS = ["subscript", "superscript", "suffix", "definition"]


@dataclass(frozen=True)
class KnowledgeBasePaths:
    """Resolved source-file paths for a directory-backed knowledge base."""

    root: Path | None
    nodes: Path
    edges: Path
    edge_key: Path | None = None
    content_blocks: Path | None = None
    study_questions: Path | None = None
    study_question_options: Path | None = None
    references: Path | None = None
    reference_links: Path | None = None
    graphic_designs: Path | None = None
    module_graphic_designs: Path | None = None
    modules: Path | None = None
    module_members: Path | None = None
    module_supports: Path | None = None
    module_content_blocks: Path | None = None
    layout: Path | None = None
    tutorials: Path | None = None
    domains_root: Path | None = None
    layout_revision: str = ""
    figures: Path | None = None
    symbols: Path | None = None
    block_symbols: Path | None = None


@dataclass(frozen=True)
class KnowledgeBase:
    """Loaded knowledge-base data with stable query methods."""

    paths: KnowledgeBasePaths
    nodes_df: pd.DataFrame
    edges_df: pd.DataFrame
    edge_key: dict[str, dict[str, str | bool]]
    concepts: tuple[Concept, ...]
    modules: tuple[Module, ...] = ()
    published_layout: PublishedLayout = field(default_factory=PublishedLayout)
    tutorials: tuple[Tutorial, ...] = ()
    domain_packages: tuple = ()
    build_warnings: tuple[BuildWarning, ...] = ()
    content_units: ContentRegistry = field(default_factory=ContentRegistry)
    symbols: tuple[dict[str, str], ...] = ()
    block_symbols: dict[str, tuple[str, ...]] = field(default_factory=dict)

    def figure_data(self):
        return {key: value.to_viewer_data() for key, value in self.content_units.figures.items()}

    @property
    def missing_domains(self) -> tuple[str, ...]:
        return tuple(sorted({warning.domain for warning in self.build_warnings if warning.domain}))

    def domain_data(self) -> list[dict[str, object]]:
        """Runtime preferences come from content metadata, not subject switches."""
        if self.domain_packages:
            return [{"id": package.id, "title": package.title, "label": package.display_name,
                     "sequence": package.sequence, "initialSelection": package.initial_selection,
                     **({"blockRedirects": dict(package.block_redirects)} if package.block_redirects else {})}
                    for package in self.domain_packages]
        # Legacy fixtures infer order from records and labels from module codes.
        domains = list(dict.fromkeys(concept.domain for concept in self.concepts))
        result = []
        for index, domain in enumerate(domains):
            first_module = next((module for module in self.modules if module.domain == domain), None)
            code = first_module.title.split(" ", 1)[0] if first_module else ""
            match = re.fullmatch(r"([A-Za-z][A-Za-z0-9_]*)-\d+", code)
            label = match.group(1) if match else domain.upper()
            result.append({"id": domain, "label": label, "sequence": index, "initialSelection": ""})
        return result

    @property
    def concept_index(self) -> dict[str, Concept]:
        return {concept.id: concept for concept in self.concepts}

    def concept(self, concept_id: str) -> Concept | None:
        """Return a concept by id, or None if it is not present."""
        return self.concept_index.get(str(concept_id))

    def content_blocks_for(self, concept_id: str) -> tuple[ContentBlock, ...]:
        """Return ordered content blocks for one concept."""
        concept = self.concept(concept_id)
        return tuple(concept.content_blocks) if concept else ()

    def sections_for_viewer(self, concept_id: str) -> tuple[ConceptSection, ...]:
        """Return content grouped into the current viewer section shape."""
        concept = self.concept(concept_id)
        return tuple(concept.sections) if concept else ()

    def neighbours(self, concept_id: str) -> tuple[str, ...]:
        """Return concept ids directly connected to the requested concept."""
        cid = str(concept_id)
        neighbours: set[str] = set()
        for row in self.edges_df.itertuples(index=False):
            source = str(row.source)
            target = str(row.target)
            if source == cid:
                neighbours.add(target)
            if target == cid:
                neighbours.add(source)
        return tuple(sorted(neighbours))

    def concept_data(self) -> dict[str, dict[str, object]]:
        """Return the JSON-compatible concept mapping consumed by the viewer."""
        return self._with_block_symbols({concept.id: concept.to_viewer_data() for concept in self.concepts})

    def _with_block_symbols(self, data):
        if self.block_symbols:
            available = {entry["symbol_id"] for entry in self.symbols}
            for owner in data.values():
                for block in owner["content_blocks"]:
                    symbols = [symbol_id for symbol_id in self.block_symbols.get(block["block_id"], ())
                               if symbol_id in available]
                    if symbols:
                        block["symbol_ids"] = symbols
        return data

    @property
    def module_index(self) -> dict[str, Module]:
        return {module.module_id: module for module in self.modules}

    def module(self, module_id: str) -> Module | None:
        """Return a module by id, or None if it is not present."""
        return self.module_index.get(str(module_id))

    def module_content_blocks_for(self, module_id: str) -> tuple[ModuleContentBlock, ...]:
        """Return ordered content blocks for one module."""
        module = self.module(module_id)
        return tuple(module.content_blocks) if module else ()

    def module_data(self) -> dict[str, dict[str, object]]:
        """Return the JSON-compatible module mapping consumed by the viewer."""
        return self._with_block_symbols({module.module_id: module.to_viewer_data() for module in self.modules})

    def tutorial_data(self) -> list[dict[str, object]]:
        """Return validated tutorial routes in their browser representation."""
        return [tutorial.to_viewer_data() for tutorial in self.tutorials]

    def content_unit_data(self) -> dict[str, dict[str, object]]:
        """Canonical recursive sources; renderer integration follows separately."""
        return self.content_units.to_viewer_data()


def load_knowledge_base(
    data_root: str | Path, *, include_graphics: bool = True,
    domains: list[str] | tuple[str, ...] | None = None,
) -> KnowledgeBase:
    """Load a data root; text/diagnostic callers can skip generated SVGs."""
    return load_knowledge_base_from_paths(
        resolve_knowledge_base_paths(data_root), include_graphics=include_graphics, domains=domains,
    )


def resolve_knowledge_base_paths(data_root: str | Path) -> KnowledgeBasePaths:
    """Resolve source files from a data root and its manifest.yaml file."""
    root = Path(data_root)
    manifest_path = root / "manifest.yaml"
    if not manifest_path.exists():
        raise KnowledgeBaseLoadError(f"Knowledge-base manifest not found: {manifest_path}")

    manifest = _read_manifest(manifest_path)
    return _paths_from_manifest(root, manifest)


def _paths_from_manifest(root: Path, manifest: dict) -> KnowledgeBasePaths:
    declared_files = manifest.get("files", {})
    files = dict(DEFAULT_KB_FILES)
    files.update(declared_files)

    return KnowledgeBasePaths(
        root=root,
        domains_root=_resolve_optional_manifest_path(root, manifest.get("domains_root")),
        layout_revision=str(manifest.get("layout_revision", "")),
        nodes=_resolve_manifest_path(root, files["nodes"]),
        edges=_resolve_manifest_path(root, files["edges"]),
        edge_key=_resolve_existing_optional_manifest_path(root, files.get("edge_key")),
        content_blocks=_resolve_manifest_path(root, files["content_blocks"]),
        study_questions=_resolve_manifest_path(root, files["study_questions"]),
        study_question_options=_resolve_manifest_path(root, files["study_question_options"]),
        references=_resolve_manifest_path(root, files["references"]),
        reference_links=_resolve_manifest_path(root, files["reference_links"]),
        graphic_designs=_resolve_existing_optional_manifest_path(root, files.get("graphic_designs")),
        figures=_resolve_existing_optional_manifest_path(root, files.get("figures")),
        symbols=_resolve_optional_manifest_path(root, declared_files.get("symbols")),
        block_symbols=_resolve_optional_manifest_path(root, declared_files.get("block_symbols")),
        module_graphic_designs=_resolve_existing_optional_manifest_path(root, files.get("module_graphic_designs")),
        modules=_resolve_existing_optional_manifest_path(root, files.get("modules")),
        module_members=_resolve_existing_optional_manifest_path(root, files.get("module_members")),
        module_supports=_resolve_existing_optional_manifest_path(root, files.get("module_supports")),
        module_content_blocks=_resolve_existing_optional_manifest_path(root, files.get("module_content_blocks")),
        layout=_resolve_optional_manifest_path(root, files.get("layout")),
        tutorials=_resolve_optional_manifest_path(root, files.get("tutorials")),
    )


def load_knowledge_base_from_paths(
    paths: KnowledgeBasePaths, *, include_graphics: bool = True,
    domains: list[str] | tuple[str, ...] | None = None,
) -> KnowledgeBase:
    """Load a knowledge base from resolved legacy or collection paths."""
    if paths.domains_root is not None:
        from srkg.domain_sources import load_collection
        return load_collection(paths, domains=domains, include_graphics=include_graphics)
    if domains:
        raise KnowledgeBaseLoadError("Loader domain selection requires a collection manifest")
    _require_file(paths.nodes, "nodes")
    _require_file(paths.edges, "edges")
    _require_file(paths.content_blocks, "content_blocks")
    _require_file(paths.study_questions, "study_questions")
    _require_file(paths.study_question_options, "study_question_options")
    _require_file(paths.references, "references")
    _require_file(paths.reference_links, "reference_links")

    tables = read_source_tables(paths)
    return _assemble_knowledge_base(paths, tables, include_graphics=include_graphics)


def read_source_tables(paths: KnowledgeBasePaths) -> dict[str, pd.DataFrame | None]:
    """Read one source package; also used by authoring/review tools."""
    tables = {
        role: _read_optional_csv(getattr(paths, role))
        for role in DEFAULT_KB_FILES if role not in {"edge_key", "layout", "tutorials", "symbols", "block_symbols"}
    }
    tables["symbols"] = None
    if paths.symbols is not None:
        symbols = _read_csv(paths.symbols)
        missing = set(SYMBOL_COLUMNS) - set(symbols.columns)
        if missing:
            raise KnowledgeBaseLoadError(f"{paths.symbols}: missing columns: {', '.join(sorted(missing))}")
        tables["symbols"] = symbols.reindex(columns=SYMBOL_COLUMNS + SYMBOL_OPTIONAL_COLUMNS, fill_value="")
    tables["block_symbols"] = None
    if paths.block_symbols is not None:
        block_symbols = _read_csv(paths.block_symbols)
        columns = ["block_id", "symbol_ids"]
        missing = set(columns) - set(block_symbols.columns)
        if missing:
            raise KnowledgeBaseLoadError(f"{paths.block_symbols}: missing columns: {', '.join(sorted(missing))}")
        tables["block_symbols"] = block_symbols[columns]
    if tables['figures'] is not None:
        tables['figures']['_asset_root'] = str(paths.root or paths.figures.parent)
    return tables


def _assemble_knowledge_base(
    paths, tables, *, include_graphics=True, reference_scopes=None,
    tutorial_paths=None, published_layout=None, domain_packages=(), reference_warnings=None, figures=None,
    edge_key=None,
):
    """Apply common table contracts and construct one runtime model."""
    nodes_df = tables.get("nodes")
    edges_df = tables.get("edges")
    content_blocks_df = tables.get("content_blocks")
    study_questions_df = tables.get("study_questions")
    study_question_options_df = tables.get("study_question_options")
    references_df = tables.get("references")
    reference_links_df = tables.get("reference_links")
    graphic_designs_df = tables.get("graphic_designs")
    module_graphic_designs_df = tables.get("module_graphic_designs")
    modules_df = tables.get("modules")
    module_members_df = tables.get("module_members")
    module_supports_df = tables.get("module_supports")
    module_content_blocks_df = tables.get("module_content_blocks")
    edges_df = normalise_edges(edges_df)
    if edge_key is None:
        edge_key = load_edge_key(paths.edge_key)

    validate_unique_concept_ids(nodes_df)
    nodes_df["id"] = nodes_df["id"].astype(str).str.strip()
    if "display_id" in nodes_df.columns:
        nodes_df["display_id"] = nodes_df["display_id"].astype(str).str.strip()
    if paths.root is not None:
        validate_display_ids(nodes_df)
    edges_df["source"] = edges_df["source"].astype(str).str.strip()
    edges_df["target"] = edges_df["target"].astype(str).str.strip()
    edges_df["relation"] = edges_df["relation"].astype(str).str.strip()

    validate_edge_endpoints(nodes_df, edges_df)
    validate_content_blocks(nodes_df, content_blocks_df)
    validate_study_questions(nodes_df, study_questions_df, study_question_options_df)
    scopes = reference_scopes if reference_scopes is not None else [(references_df, reference_links_df)]
    for refs, links in scopes:
        validate_references(refs)
        validate_reference_links(nodes_df, content_blocks_df, study_questions_df, refs, links)
    validate_modules(
        nodes_df,
        modules_df,
        module_members_df,
        module_supports_df,
        module_content_blocks_df,
    )
    validate_module_graphic_designs(modules_df, module_graphic_designs_df)

    concepts = tuple(build_concepts(
        nodes_df,
        graphic_designs_df,
        content_blocks_df,
        study_questions_df,
        references_df,
        reference_links_df,
        study_question_options_df,
        include_graphics=include_graphics,
    ))
    if reference_scopes is not None:
        from srkg.data import build_concept_references_from_dfs
        references_by_concept = {}
        blocks = [block for concept in concepts for block in concept.content_blocks]
        questions = [question for concept in concepts for question in concept.study_questions]
        for refs, links in reference_scopes:
            for concept_id, reference in build_concept_references_from_dfs(refs, links, blocks, questions):
                references_by_concept.setdefault(concept_id, []).append(reference)
        concepts = tuple(replace(concept, references=references_by_concept.get(concept.id, []))
                         for concept in concepts)
    modules = tuple(build_modules_from_dfs(
        modules_df,
        module_members_df,
        module_supports_df,
        module_content_blocks_df,
        module_graphic_designs_df,
        include_graphics=include_graphics,
    ))
    content_block_ids = set(content_blocks_df["block_id"].astype(str).str.strip())
    if module_content_blocks_df is not None and "block_id" in module_content_blocks_df.columns:
        content_block_ids.update(
            module_content_blocks_df["block_id"].astype(str).str.strip()
        )
    known_domains = {
        concept_domain(row)
        for _, row in nodes_df.iterrows()
        if concept_domain(row)
    }
    if figures is None:
        figures = load_figures(tables.get('figures'), include_svg=include_graphics)
    content_units = build_content_registry(concepts, modules,
        domains=({package.id for package in domain_packages} or known_domains), figures=figures)
    warnings = reference_warnings if reference_warnings is not None else []
    warnings.extend(content_units.warnings)
    symbols_df = tables.get("symbols")
    symbols = []
    symbol_ids = set()
    if symbols_df is not None:
        blocks = {block.block_id: concept.id for concept in concepts for block in concept.content_blocks}
        for entry in symbols_df.to_dict("records"):
            entry = {key: value.strip() for key, value in entry.items()}
            symbol_id = entry["symbol_id"]
            if not all(entry[key] for key in SYMBOL_COLUMNS[:-1]):
                raise KnowledgeBaseLoadError("symbols.csv requires an ID, symbol, name and definition block for each entry")
            if symbol_id in symbol_ids:
                raise KnowledgeBaseLoadError(f"Duplicate symbol ID: {symbol_id}")
            symbol_ids.add(symbol_id)
            block_id = entry["definition_block_id"]
            if block_id not in blocks:
                raise KnowledgeBaseLoadError(f"{symbol_id}: unknown symbol definition block {block_id}")
            symbols.append({**entry, "concept_id": blocks[block_id]})
    block_symbols = {}
    if (block_symbols_df := tables.get("block_symbols")) is not None:
        loaded_domains = {package.id for package in domain_packages}
        for row in block_symbols_df.itertuples(index=False):
            block_id = row.block_id.strip()
            ids = tuple(row.symbol_ids.split())
            if block_id not in content_block_ids or block_id in block_symbols:
                raise KnowledgeBaseLoadError(f"block_symbols.csv: unknown or duplicate block_id {block_id!r}")
            if not ids or len(ids) != len(set(ids)):
                raise KnowledgeBaseLoadError(f"{block_id}: expected a list of distinct symbol IDs")
            for symbol_id in ids:
                domain = domain_namespace(symbol_id, block_id)
                if symbol_id not in symbol_ids and (not loaded_domains or domain in loaded_domains):
                    raise KnowledgeBaseLoadError(f"{block_id}: unknown symbol {symbol_id}")
            block_symbols[block_id] = ids
    try:
        tutorials = []
        for source in tutorial_paths if tutorial_paths is not None else [paths.tutorials]:
            tutorial_path, optional = source if isinstance(source, tuple) else (source, False)
            tutorials.extend(load_tutorials(
                tutorial_path,
                concept_ids=nodes_df["id"].astype(str),
                module_ids=(module.module_id for module in modules),
                block_ids=content_block_ids,
                domain_ids=known_domains,
                relation_ids=edge_key or None,
                skip_unavailable_domains=optional,
                build_warnings=reference_warnings,
            ))
        if len({route.tutorial_id for route in tutorials}) != len(tutorials):
            raise TutorialLoadError("Duplicate tutorial id across source packages")
        tutorials = tuple(sorted(tutorials, key=lambda route: (route.sequence, route.tutorial_id)))
    except TutorialLoadError as exc:
        raise KnowledgeBaseLoadError(str(exc)) from exc
    try:
        published_layout = published_layout if published_layout is not None else load_published_layout(
            paths.layout,
            concept_ids=nodes_df["id"].astype(str),
            module_ids=(module.module_id for module in modules),
        )
    except PublishedLayoutError as exc:
        raise KnowledgeBaseLoadError(str(exc)) from exc
    return KnowledgeBase(
        paths=paths,
        domain_packages=tuple(domain_packages),
        nodes_df=nodes_df,
        edges_df=edges_df,
        edge_key=edge_key,
        concepts=concepts,
        modules=modules,
        published_layout=published_layout,
        tutorials=tutorials,
        content_units=content_units,
        symbols=tuple(symbols),
        block_symbols=block_symbols,
        build_warnings=tuple(warnings),
    )


def _read_csv(path: Path) -> pd.DataFrame:
    try:
        return pd.read_csv(path, dtype=str).fillna("")
    except Exception as exc:
        raise KnowledgeBaseLoadError(f"Could not read CSV {path}: {exc}") from exc


def _read_optional_csv(path: Path | None) -> pd.DataFrame | None:
    if path is None or not path.exists():
        return None
    return _read_csv(path)


def _require_file(path: Path | None, key: str) -> None:
    if path is None or not path.exists():
        raise KnowledgeBaseLoadError(f"Required KB file '{key}' not found: {path}")


def _resolve_manifest_path(root: Path, value: Any) -> Path:
    path = Path(str(value))
    return path if path.is_absolute() else root / path


def _resolve_optional_manifest_path(root: Path, value: Any) -> Path | None:
    if value is None or str(value).strip() == "":
        return None
    return _resolve_manifest_path(root, value)


def _resolve_existing_optional_manifest_path(root: Path, value: Any) -> Path | None:
    path = _resolve_optional_manifest_path(root, value)
    if path is None or not path.exists():
        return None
    return path


def _read_manifest(path: Path) -> dict[str, Any]:
    """Read the small manifest subset used by the KB loader.

    The project intentionally avoids a YAML dependency for now. This accepts
    simple top-level key/value pairs plus one level of nested mappings.
    """
    data: dict[str, Any] = {}
    current_mapping: str | None = None
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.split("#", 1)[0].rstrip()
        if not line.strip():
            continue
        if not raw_line.startswith((" ", "\t")):
            current_mapping = None
            key, value = _split_manifest_pair(line, path)
            if value == "":
                data[key] = {}
                current_mapping = key
            else:
                data[key] = _unquote_manifest_value(value)
            continue
        if current_mapping is None:
            raise KnowledgeBaseLoadError(f"Unexpected manifest indentation in {path}: {raw_line}")
        key, value = _split_manifest_pair(line.strip(), path)
        mapping = data.setdefault(current_mapping, {})
        if not isinstance(mapping, dict):
            raise KnowledgeBaseLoadError(f"Manifest key is not a mapping: {current_mapping}")
        mapping[key] = _unquote_manifest_value(value)
    return data


def _split_manifest_pair(line: str, path: Path) -> tuple[str, str]:
    if ":" not in line:
        raise KnowledgeBaseLoadError(f"Invalid manifest line in {path}: {line}")
    key, value = line.split(":", 1)
    key = key.strip()
    if not key:
        raise KnowledgeBaseLoadError(f"Invalid manifest key in {path}: {line}")
    return key, value.strip()


def _unquote_manifest_value(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
        return value[1:-1]
    return value

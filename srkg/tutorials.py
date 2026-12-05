"""Authored tutorial-route loading and validation."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

import yaml
from srkg.domain_references import BuildWarning, domain_namespace

from srkg.tutorial_contract import (
    COMMANDS, CONTROL_TARGETS, POINTER_BASE_TARGETS, READING_TREE_RECIPES,
    TOOLS_SECTIONS, TUTORIAL_CATEGORIES, TUTORIAL_COMMANDS, TUTORIAL_EDGE_RELATIONS,
)


TUTORIAL_SCHEMA_VERSION = 1


class TutorialLoadError(ValueError):
    """Raised when authored tutorial data is not safe to load."""


def load_homepage_macros(
    path: Path, *, concept_ids: set[str], module_ids: set[str],
    block_ids: set[str], domain_ids: set[str],
) -> dict[str, list[dict[str, object]]]:
    """Validate named startup sequences against the viewer's tutorial commands."""
    if not path.exists():
        return {}
    try:
        document = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise TutorialLoadError(f"Could not read homepage macros {path}: {exc}") from exc
    document = _mapping(document, str(path))
    if document.get("schema_version") != 1:
        raise TutorialLoadError(f"{path} requires homepage macro schema_version 1")
    macros = {}
    allowed = {
        "home", "select", "set-view", "set-display-scope", "set-context",
        "set-module-representation", "expand-context-modules", "fit",
        "place-context-node", "open-details-block", "open-details-graphic",
        "open-reading-tree",
    }
    for name, row in _mapping(document.get("macros"), f"{path}: macros").items():
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name):
            raise TutorialLoadError(f"{path}: invalid homepage macro ID {name!r}")
        context = f"{path}: macros.{name}"
        row = _mapping(row, context)
        commands = row.get("commands")
        if not isinstance(commands, list) or not 1 <= len(commands) <= 20:
            raise TutorialLoadError(f"{context} requires 1 to 20 commands")
        if not set(_text_list(row.get("domains", []), f"{context}.domains")).issubset(domain_ids):
            continue
        validated = []
        for index, command in enumerate(commands):
            location = f"{context}.commands[{index}]"
            command = _mapping(command, location)
            action = _required_text(command, "command", location)
            if action not in allowed or (action == "home") != (index == 0):
                raise TutorialLoadError(f"{location}: Home must be first and other commands must be presentation actions")
            validated.append(_validate_command(
                {**command, "command": action}, context=location, concept_ids=concept_ids,
                module_ids=module_ids, block_ids=block_ids,
            ))
        macros[name] = validated
    return macros


AUDIO_ID = re.compile(r"[a-f0-9]{64}")
AUDIO_TYPE = re.compile(r"audio/[a-z0-9.+-]+(?:;[a-z0-9=., +_-]+)?", re.I)


def validate_audio_reference(value, context, *, installed=False):
    keys = {"assetId", "duration", "commentaryHash", "actionsHash"}
    if not isinstance(value, dict) or set(value) not in (keys, keys | {"mimeType"}):
        raise TutorialLoadError(f"{context}: invalid voice reference")
    for name in ("assetId", "commentaryHash", "actionsHash"):
        if not isinstance(value[name], str) or not AUDIO_ID.fullmatch(value[name]):
            raise TutorialLoadError(f"{context}: invalid voice checksum")
    duration = value["duration"]
    if type(duration) not in (float, int) or not 0 < duration <= 1e9:
        raise TutorialLoadError(f"{context}: invalid voice duration")
    mime = value.get("mimeType")
    if installed or "mimeType" in value:
        if not isinstance(mime, str) or len(mime) > 128 or not AUDIO_TYPE.fullmatch(mime):
            raise TutorialLoadError(f"{context}: invalid voice MIME type")
    return dict(value)


@dataclass(frozen=True)
class TutorialStep:
    """One narrated semantic action in a tutorial route."""

    step_id: str
    title: str
    commentary: str
    action: dict[str, object] | None = None
    prepare: tuple[dict[str, object], ...] = ()
    pointer_target: str | None = None
    actions: tuple[dict[str, object], ...] = ()
    demonstrate: bool | None = None
    audio: dict | None = None

    def to_viewer_data(self) -> dict[str, object]:
        data: dict[str, object] = {
            "step_id": self.step_id,
            "title": self.title,
            "commentary": self.commentary,
        }
        if self.actions:
            data["actions"] = [dict(item) for item in self.actions]
        else:
            data["action"] = dict(self.action or {})
        if self.prepare:
            data["prepare"] = [dict(command) for command in self.prepare]
        if self.pointer_target:
            data["pointer"] = {"target": self.pointer_target}
        if self.demonstrate is not None:
            data["demonstrate"] = self.demonstrate
        if self.audio is not None:
            data["audio"] = dict(self.audio)
        return data


@dataclass(frozen=True)
class Tutorial:
    """One validated authored tutorial route."""

    tutorial_id: str
    title: str
    category: str
    summary: str
    sequence: int
    domains: tuple[str, ...]
    steps: tuple[TutorialStep, ...]
    author: str = ""
    source: Path | None = None

    def to_viewer_data(self) -> dict[str, object]:
        data = {
            "tutorial_id": self.tutorial_id,
            "title": self.title,
            "category": self.category,
            "summary": self.summary,
            "sequence": self.sequence,
            "domains": list(self.domains),
            "steps": [step.to_viewer_data() for step in self.steps],
        }
        if self.author:
            data["author"] = self.author
        return data


def _optional_author(value: object) -> str:
    if value is None:
        return ""
    if not isinstance(value, str) or len(value) > 300:
        raise TutorialLoadError("Tutorial author must be text up to 300 characters")
    return value.strip()


def load_tutorials(
    path: Path | None,
    *,
    concept_ids: Iterable[str],
    module_ids: Iterable[str],
    block_ids: Iterable[str],
    domain_ids: Iterable[str] | None = None,
    relation_ids: Iterable[str] | None = None,
    skip_unavailable_domains: bool = False,
    build_warnings: list[BuildWarning] | None = None,
) -> tuple[Tutorial, ...]:
    """Load and validate tutorials from one YAML source file."""
    if path is None or not path.exists():
        return ()

    try:
        document = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise TutorialLoadError(f"Could not read tutorial data {path}: {exc}") from exc
    if document is None:
        document = {}
    if not isinstance(document, dict):
        raise TutorialLoadError("tutorials.yaml must contain a mapping")
    if document.get("schema_version") != TUTORIAL_SCHEMA_VERSION:
        raise TutorialLoadError(
            "tutorials.yaml has unsupported schema_version: "
            f"{document.get('schema_version')!r}"
        )
    rows = document.get("tutorials", [])
    if not isinstance(rows, list):
        raise TutorialLoadError("tutorials.yaml tutorials must be a list")

    known_concepts = {str(item) for item in concept_ids}
    known_modules = {str(item) for item in module_ids}
    known_blocks = {str(item) for item in block_ids}
    known_relations = set(relation_ids) if relation_ids is not None else TUTORIAL_EDGE_RELATIONS
    known_domains = {str(item) for item in domain_ids or ()}
    tutorials: list[Tutorial] = []
    tutorial_ids: set[str] = set()
    for index, row in enumerate(rows):
        context = f"tutorials[{index}]"
        mapping = _mapping(row, context)
        tutorial_id = _required_text(mapping, "tutorial_id", context)
        if tutorial_id in tutorial_ids:
            raise TutorialLoadError(f"Duplicate tutorial id in tutorials.yaml: {tutorial_id}")
        tutorial_ids.add(tutorial_id)
        category = _required_text(mapping, "category", context)
        if category not in TUTORIAL_CATEGORIES:
            raise TutorialLoadError(
                f"{context} has invalid category {category!r}"
            )
        sequence = _integer(mapping.get("sequence"), f"{context}.sequence")
        domains = _text_list(mapping.get("domains"), f"{context}.domains")
        if not domains:
            raise TutorialLoadError(f"{context}.domains must not be empty")
        if skip_unavailable_domains and not set(domains).issubset(known_domains):
            continue
        unknown_domains = sorted(set(domains) - known_domains) if known_domains else []
        if unknown_domains and build_warnings is None:
            raise TutorialLoadError(
                f"{context}.domains references unknown domain(s): "
                + ", ".join(unknown_domains)
            )
        external = []
        for missing_domain in unknown_domains if build_warnings is not None else []:
            domain_namespace(missing_domain + ".dependency", str(path))
            external.append(BuildWarning("tutorial", missing_domain, "domain:" + missing_domain,
                                         f"{path}: {context}.domains", tutorial_id))
        def allow_external(identifier, kind, target_context):
            namespace = domain_namespace(identifier, f"{path}: {target_context}")
            if namespace in known_domains:
                return False
            external.append(BuildWarning("tutorial", namespace, identifier,
                                         f"{path}: {target_context}", tutorial_id))
            return True
        references = allow_external if build_warnings is not None else None
        step_rows = mapping.get("steps")
        if not isinstance(step_rows, list) or not step_rows:
            raise TutorialLoadError(f"{context}.steps must be a non-empty list")
        steps = _load_steps(
            step_rows,
            context=context,
            concept_ids=known_concepts,
            module_ids=known_modules,
            block_ids=known_blocks,
            relation_ids=known_relations,
            references=references,
        )
        route = Tutorial(
            tutorial_id=tutorial_id,
            title=_required_text(mapping, "title", context),
            category=category,
            summary=_optional_text(mapping, "summary", context, maximum=10000),
            sequence=sequence,
            domains=tuple(domains),
            steps=steps,
            author=_optional_author(mapping.get("author")),
            source=path,
        )
        if external:
            build_warnings.extend(external)
        else:
            tutorials.append(route)
    return tuple(sorted(tutorials, key=lambda item: (item.sequence, item.tutorial_id)))


def tutorials_for_domains(
    tutorials: Iterable[Tutorial],
    available_domains: Iterable[str],
) -> tuple[Tutorial, ...]:
    """Return tutorials whose declared domain requirements are available."""
    available = {str(domain) for domain in available_domains}
    return tuple(
        tutorial
        for tutorial in tutorials
        if set(tutorial.domains).issubset(available)
    )


def _load_steps(rows: list[object], *, context: str, concept_ids: set[str], module_ids: set[str],
                block_ids: set[str], relation_ids, references=None) -> tuple[TutorialStep, ...]:
    steps: list[TutorialStep] = []
    step_ids: set[str] = set()
    targets = dict(concept_ids=concept_ids, module_ids=module_ids, block_ids=block_ids,
                   relation_ids=relation_ids, references=references)
    for index, row in enumerate(rows):
        step_context = f'{context}.steps[{index}]'
        mapping = _mapping(row, step_context)
        step_id = _required_text(mapping, 'step_id', step_context)
        if step_id in step_ids:
            raise TutorialLoadError(f'Duplicate step id in {context}: {step_id}')
        step_ids.add(step_id)
        demonstrate = mapping.get('demonstrate')
        if 'demonstrate' in mapping and not isinstance(demonstrate, bool):
            raise TutorialLoadError(f'{step_context}.demonstrate must be a boolean')
        prepare_rows = mapping.get('prepare', [])
        if not isinstance(prepare_rows, list):
            raise TutorialLoadError(f'{step_context}.prepare must be a list')
        prepare = tuple(_validate_command(_mapping(command, f'{step_context}.prepare[{command_index}]'),
                                         context=f'{step_context}.prepare[{command_index}]', **targets)
                        for command_index, command in enumerate(prepare_rows))
        actions = []
        if 'actions' in mapping:
            if 'action' in mapping or 'pointer' in mapping:
                raise TutorialLoadError(f'{step_context}: use action/pointer or actions, not both')
            action_rows = mapping['actions']
            if not isinstance(action_rows, list) or not 1 <= len(action_rows) <= 20:
                raise TutorialLoadError(f'{step_context}.actions must contain 1 to 20 items')
            for action_index, action_row in enumerate(action_rows):
                action_context = f'{step_context}.actions[{action_index}]'
                item = _mapping(action_row, action_context)
                command = _validate_command(_mapping(item.get('action'), f'{action_context}.action'),
                                            context=action_context, **targets)
                pause = _integer(item.get('pause_ms', 500), f'{action_context}.pause_ms')
                if not 0 <= pause <= 5000:
                    raise TutorialLoadError(f'{action_context}.pause_ms must be between 0 and 5000')
                entry = {'action': command, 'pause_ms': pause}
                if 'pointer' in item:
                    pointer = _mapping(item['pointer'], f'{action_context}.pointer')
                    target = _required_text(pointer, 'target', action_context)
                    _validate_pointer_target(target, context=action_context, **targets)
                    entry['pointer'] = {'target': target}
                actions.append(entry)
            action = None
        else:
            action = _validate_command(_mapping(mapping.get('action'), f'{step_context}.action'),
                                       context=f'{step_context}.action', **targets)
        pointer_target = None
        if 'pointer' in mapping:
            pointer = _mapping(mapping['pointer'], f'{step_context}.pointer')
            pointer_target = _required_text(pointer, 'target', f'{step_context}.pointer')
            _validate_pointer_target(pointer_target, context=f'{step_context}.pointer target', **targets)
        steps.append(TutorialStep(step_id=step_id, title=_required_text(mapping, 'title', step_context), commentary=_optional_text(mapping, 'commentary', step_context, maximum=100000), action=action, prepare=prepare, pointer_target=pointer_target, actions=tuple(actions), demonstrate=demonstrate, audio=validate_audio_reference(mapping['audio'], step_context, installed=True) if 'audio' in mapping else None))
    return tuple(steps)


def _validate_command(command: dict[str, object], *, context: str, concept_ids: set[str], module_ids: set[str],
                      block_ids: set[str], relation_ids=TUTORIAL_EDGE_RELATIONS, references=None) -> dict[str, object]:
    name = _required_text(command, 'command', context)
    if name not in TUTORIAL_COMMANDS:
        raise TutorialLoadError(f'{context} has unsupported command: {name}')
    for spec in COMMANDS[name]['fields']:
        key, kind = spec['name'], spec['type']
        if spec.get('optional') and key not in command:
            continue
        if kind == 'enum':
            _enum(command, key, spec['choices'], context)
        elif kind == 'boolean':
            if not isinstance(command.get(key), bool):
                raise TutorialLoadError(f'{context}.{key} must be a boolean')
        elif kind == 'number':
            value = command.get(key)
            if (isinstance(value, bool) or not isinstance(value, (int, float))
                    or not spec['min'] <= value <= spec['max'] or not math.isfinite(value)):
                raise TutorialLoadError(f"{context}.{key} must be a finite number between {spec['min']} and {spec['max']}")
        elif kind == 'integer':
            value = _integer(command.get(key), f'{context}.{key}')
            if not spec['min'] <= value <= spec['max']:
                raise TutorialLoadError(f"{context}.{key} must be between {spec['min']} and {spec['max']}")
        else:
            if kind == 'text' and spec.get('allow_empty'):
                value = command.get(key)
                if not isinstance(value, str):
                    raise TutorialLoadError(f'{context}.{key} must be text')
            else:
                value = _required_text(command, key, context)
            if kind == 'object':
                _validate_object_target(value, context, concept_ids, module_ids, references=references)
            elif kind == 'edge':
                _validate_edge_target(value, 'edge:', context, concept_ids, relation_ids, references=references)
            elif kind in {'concept', 'module', 'block'}:
                known = {'concept': concept_ids, 'module': module_ids, 'block': block_ids}[kind]
                _validate_prefixed_known(value, kind + ':', known, kind, context, references=references)
            elif kind == 'text' and len(value) > spec['max_length']:
                raise TutorialLoadError(f"{context}.{key} must be at most {spec['max_length']} characters")
    return {str(key): value for key, value in command.items()}


def _validate_pointer_target(target: str, *, context: str, concept_ids: set[str], module_ids: set[str],
                             block_ids: set[str], relation_ids, references=None) -> None:
    if target in POINTER_BASE_TARGETS:
        return
    if target.startswith('control:module-fold:'):
        module_id = target.removeprefix('control:module-fold:')
        _require_target(module_id, module_ids, 'module', context, references)
        return
    if target.startswith('control:'):
        control = target.removeprefix('control:')
        if control not in CONTROL_TARGETS:
            raise TutorialLoadError(f'{context} has unknown control: {control}')
        return
    if target.startswith('graph:concept:'):
        concept_id = target.removeprefix('graph:concept:')
        _require_target(concept_id, concept_ids, 'concept', context, references)
        return
    if target.startswith('graph:module:'):
        module_id = target.removeprefix('graph:module:')
        _require_target(module_id, module_ids, 'module', context, references)
        return
    if target.startswith('graph:edge:'):
        _validate_edge_target(target, 'graph:edge:', context, concept_ids, relation_ids, references=references)
        return
    if target.startswith('search:concept:'):
        concept_id = target.removeprefix('search:concept:')
        _require_target(concept_id, concept_ids, 'concept', context, references)
        return
    if target.startswith('search:module:'):
        module_id = target.removeprefix('search:module:')
        _require_target(module_id, module_ids, 'module', context, references)
        return
    if target.startswith(('details:reading-tree:', 'details:reading-sync:', 'details:reading-concept:')):
        parts = target.split(':', 3)
        if parts[2] not in READING_TREE_RECIPES:
            raise TutorialLoadError(f'{context} has unknown reading recipe: {parts[2]}')
        if parts[1] == 'reading-concept':
            if len(parts) != 4:
                raise TutorialLoadError(f'{context} requires a reading concept')
            _require_target(parts[3], concept_ids, 'concept', context, references)
        elif len(parts) != 3:
            raise TutorialLoadError(f'{context} has an invalid reading target')
        return
    if target.startswith('details:block:'):
        block_id = target.removeprefix('details:block:')
        _require_target(block_id, block_ids, 'block', context, references)
        return
    if target.startswith('tools:section:'):
        section = target.removeprefix('tools:section:')
        if section not in TOOLS_SECTIONS:
            raise TutorialLoadError(f'{context} has unknown Tools section: {section}')
        return
    raise TutorialLoadError(f'{context} is unsupported: {target}')


def _validate_object_target(target: str, context: str, concept_ids: set[str], module_ids: set[str], *, references=None) -> None:
    if target.startswith('concept:'):
        _validate_prefixed_known(target, 'concept:', concept_ids, 'concept', context, references=references)
        return
    if target.startswith('module:'):
        _validate_prefixed_known(target, 'module:', module_ids, 'module', context, references=references)
        return
    raise TutorialLoadError(f'{context}.target must identify a concept or module')


def _validate_edge_target(target: str, prefix: str, context: str, concept_ids: set[str], relation_ids, *, references=None) -> None:
    if not target.startswith(prefix):
        raise TutorialLoadError(f'{context}.target must start with {prefix}')
    parts = target.removeprefix(prefix).split('|')
    if len(parts) != 3 or any((not part for part in parts)):
        raise TutorialLoadError(f'{context}.target must identify source|RELATION|target')
    source_id, relation, target_id = parts
    _require_target(source_id, concept_ids, 'concept', context, references)
    _require_target(target_id, concept_ids, 'concept', context, references)
    if relation not in relation_ids:
        if references is None or "." not in relation or not references(relation, "relation", context):
            raise TutorialLoadError(f'{context} references unknown relation: {relation}')


def _require_target(identifier, known, kind, context, references=None):
    if identifier in known:
        return
    if references is not None and references(identifier, kind, context):
        return
    raise TutorialLoadError(f"{context} references unknown {kind}: {identifier}")


def _validate_prefixed_known(target: str, prefix: str, known: set[str], kind: str, context: str, *, references=None) -> None:
    if not target.startswith(prefix):
        raise TutorialLoadError(f'{context}.target must start with {prefix}')
    identifier = target.removeprefix(prefix)
    _require_target(identifier, known, kind, context, references)


def _mapping(value: object, context: str) -> dict[str, object]:
    if not isinstance(value, dict):
        raise TutorialLoadError(f"{context} must be a mapping")
    return {str(key): item for key, item in value.items()}


def _optional_text(mapping: dict[str, object], key: str, context: str, *, maximum: int) -> str:
    value = mapping.get(key, "")
    if not isinstance(value, str) or len(value) > maximum:
        raise TutorialLoadError(f"{context}.{key} must be text of at most {maximum} characters")
    return value.strip()


def _required_text(mapping: dict[str, object], key: str, context: str) -> str:
    value = mapping.get(key)
    if not isinstance(value, str) or not value.strip():
        raise TutorialLoadError(f"{context}.{key} must be a non-empty string")
    return value.strip()


def _text_list(value: object, context: str) -> list[str]:
    if not isinstance(value, list):
        raise TutorialLoadError(f"{context} must be a list")
    result = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise TutorialLoadError(f"{context} must contain non-empty strings")
        result.append(item.strip())
    if len(result) != len(set(result)):
        raise TutorialLoadError(f"{context} contains duplicate values")
    return result


def _integer(value: object, context: str) -> int:
    if isinstance(value, bool):
        raise TutorialLoadError(f"{context} must be an integer")
    try:
        integer = int(value)
    except (TypeError, ValueError) as exc:
        raise TutorialLoadError(f"{context} must be an integer") from exc
    if str(value).strip() != str(integer):
        raise TutorialLoadError(f"{context} must be an integer")
    return integer


def _enum(
    mapping: dict[str, object],
    key: str,
    allowed: Iterable[str],
    context: str,
) -> str:
    value = _required_text(mapping, key, context)
    if value not in allowed:
        raise TutorialLoadError(
            f"{context}.{key} has unsupported value {value!r}"
        )
    return value

import pytest

from srkg.tutorials import TutorialLoadError, load_homepage_macros


@pytest.mark.parametrize(("commands", "error"), [
    ("[{command: fit, value: context}]", "Home must be first"),
    ("[{command: home}, {command: wait, milliseconds: 1}]", "presentation actions"),
    ("[{command: home}, {command: select, target: 'concept:missing'}]", "missing"),
    ("[{command: home}, {command: fit, value: invalid}]", "invalid"),
])
def test_homepage_macro_rejects_invalid_commands(tmp_path, commands, error):
    path = tmp_path / "homepage_macros.yaml"
    path.write_text(f"schema_version: 1\nmacros:\n  sample:\n    commands: {commands}\n")
    with pytest.raises(TutorialLoadError, match=error):
        load_homepage_macros(path, concept_ids=set(), module_ids=set(), block_ids=set(), domain_ids=set())

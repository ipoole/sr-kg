"""Deployment invariants: exact bytes, channel isolation, integrity and extraction safety."""
import io
import json
from pathlib import Path
import tarfile

import pytest

from srkg.site_deployment import (
    ACKNOWLEDGMENT_FILES, GUIDE_FILES, HERO_FILES, SITE_FILES, assemble, digest, extract_verified, make_package, read_package, safe_path,
    validate_site,
)
from tools import package_site, publish_site

ROOT = Path(__file__).resolve().parents[1]
SHA = 'a' * 40


@pytest.fixture
def source(tmp_path):
    root = tmp_path / 'repo'
    (root / 'website').mkdir(parents=True)
    for name in SITE_FILES:
        (root / 'website' / name).parent.mkdir(parents=True, exist_ok=True)
        (root / 'website' / name).write_bytes((ROOT / 'website' / name).read_bytes())
    (root / 'output').mkdir()
    (root / 'output/interactive_graph.html').write_bytes((ROOT / 'output/interactive_graph.html').read_bytes())
    (root / 'lib/bindings').mkdir(parents=True)
    (root / 'lib/bindings/utils.js').write_bytes(b'// exact library bytes\n')
    viewer = root / 'output/PhysicsKG.html'
    viewer.write_bytes(b'<html><script src="lib/bindings/utils.js"></script><a href="/privacy.html">Privacy</a></html>')
    return root, viewer


def package(tmp_path, files, tag='site-test', channel='release', base=None):
    path = tmp_path / f'{tag}.tar.gz'
    checksum, _ = make_package(files, path, tag=tag, source_commit=SHA, channel=channel, base=base)
    return path, checksum


def test_packaging_preserves_bytes_and_is_reproducible(source, tmp_path):
    root, viewer = source
    files = assemble(root, viewer, 'release')
    first, checksum = package(tmp_path, files)
    second, again = package(tmp_path, files, tag='site-test')
    assert checksum == again
    actual, manifest = read_package(first, checksum)
    assert actual['output/PhysicsKG.html'] == viewer.read_bytes()
    assert actual['user-guide.html'] == (root / 'website/user-guide.html').read_bytes()
    for name in ACKNOWLEDGMENT_FILES:
        assert actual[name] == (root / 'website' / name).read_bytes()
    for screenshot in (root / 'website/guide').glob('*.png'):
        assert actual[f'guide/{screenshot.name}'] == screenshot.read_bytes()
    assert actual['output/lib/bindings/utils.js'] == (root / 'lib/bindings/utils.js').read_bytes()
    assert manifest['source_commit'] == SHA
    assert manifest['files']['output/PhysicsKG.html'] == digest(viewer.read_bytes())
    assert checksum == digest(second.read_bytes())
    destination = tmp_path / 'extracted'
    extract_verified(first, destination, checksum)
    assert (destination / 'output/PhysicsKG.html').read_bytes() == viewer.read_bytes()
    assert json.loads((destination / 'deployment.json').read_text()) == manifest
    with pytest.raises(ValueError, match='already exist'):
        extract_verified(first, destination, checksum)


def test_alternating_release_and_preview_updates_preserve_other_channel(source, tmp_path):
    root, viewer = source
    original = assemble(root, viewer, 'release')
    viewer.write_bytes(b'<html>experimental preview</html>')
    preview = assemble(root, viewer, 'preview', original)
    assert {k: v for k, v in preview.items() if not k.startswith('preview/')} == original
    path, checksum = package(tmp_path, preview, channel='preview', base='site-original')
    restored, manifest = read_package(path, checksum)
    assert manifest['base'] == 'site-original'
    viewer.write_bytes(b'<html>new release</html>')
    release = assemble(root, viewer, 'release', restored)
    assert release['output/PhysicsKG.html'] == viewer.read_bytes()
    assert {k: v for k, v in release.items() if k.startswith('preview/')} == {
        k: v for k, v in preview.items() if k.startswith('preview/')
    }


def test_homepage_uses_only_index_from_checkout(source):
    root, viewer = source
    live = assemble(root, viewer, 'preview', assemble(root, viewer, 'release'))
    (root / 'website/index.html').write_bytes(b'<html>New homepage</html>')
    (root / 'website/site.css').write_bytes(b'Other changes must stay local')
    viewer.unlink()

    update = assemble(root, None, 'homepage', live)
    assert update == {**live, 'index.html': b'<html>New homepage</html>'}
    with pytest.raises(ValueError, match='previous package'):
        assemble(root, None, 'homepage')
    with pytest.raises(ValueError, match='no viewer input'):
        assemble(root, viewer, 'homepage', live)


@pytest.mark.parametrize('deploy', [False, True])
def test_publish_homepage_tracks_run_and_checks_live_bytes(source, tmp_path, monkeypatch, deploy):
    root, viewer = source
    original = assemble(root, viewer, 'preview', assemble(root, viewer, 'release'))
    previous, previous_checksum = package(tmp_path, original)
    _, base = read_package(previous, previous_checksum)
    homepage = b'<html>New homepage</html>'
    (root / 'website/index.html').write_bytes(homepage)
    events = []
    uploaded = {}

    def upload(archive):
        files, manifest = read_package(archive)
        assert files == {**original, 'index.html': homepage}
        assert manifest['channel'] == 'release'
        assert manifest['base'] == base['tag']
        uploaded.update(manifest)
        events.append('upload')
        return digest(archive.read_bytes()), manifest

    def dispatch(tag, checksum, publish):
        assert tag == uploaded['tag']
        assert publish is deploy
        events.append('workflow')
        return 'https://github.com/ipoole/sr-kg/actions/runs/123'

    def live_manifest():
        return uploaded if 'workflow' in events else base

    def fetch(request, timeout):
        events.append(request.full_url.split('?')[0].removeprefix(publish_site.SITE))
        path = events[-1] or 'index.html'
        return io.BytesIO(homepage if path == 'index.html' else original[path])

    monkeypatch.setattr(package_site, 'ROOT', root)
    monkeypatch.setattr(publish_site, 'source_commit', lambda: SHA)
    monkeypatch.setattr(publish_site, 'gh', lambda *args, **kwargs: 'identical')
    monkeypatch.setattr(publish_site, 'live_manifest', live_manifest)
    monkeypatch.setattr(publish_site, 'download', lambda *_: (previous, previous_checksum, base, original))
    monkeypatch.setattr(publish_site, 'upload', upload)
    monkeypatch.setattr(publish_site, 'dispatch_and_wait', dispatch)
    monkeypatch.setattr(publish_site, 'urlopen', fetch)

    publish_site.publish('homepage', None, deploy)

    assert events == ['upload', 'workflow'] + (
        ['', 'output/PhysicsKG.html', 'preview/PhysicsKG.html'] if deploy else []
    )


def test_dispatch_watches_the_returned_run(monkeypatch):
    calls = []

    def gh(*args, **kwargs):
        calls.append((args, kwargs))
        return '{"workflow_run_id": 123}' if args[0] == 'api' else ''

    monkeypatch.setattr(publish_site, 'gh', gh)
    url = publish_site.dispatch_and_wait('site-example', 'f' * 64, False)
    assert url == 'https://github.com/ipoole/sr-kg/actions/runs/123'
    assert json.loads(calls[0][1]['input']) == {
        'ref': 'main', 'inputs': {'tag': 'site-example', 'sha256': 'f' * 64, 'deploy': False}
    }
    assert calls[1][0][:3] == ('run', 'watch', '123')
    assert '--exit-status' in calls[1][0]


def test_live_verification_rejects_a_wrong_homepage(monkeypatch):
    manifest = {'tag': 'site-test', 'files': {'index.html': digest(b'Expected')}}
    monkeypatch.setattr(publish_site, 'urlopen', lambda *args, **kwargs: io.BytesIO(b'Unexpected'))
    with pytest.raises(ValueError, match='index.html'):
        publish_site.verify_live_files(manifest, manifest)


def test_preview_cannot_accidentally_bootstrap_empty_release(source):
    with pytest.raises(ValueError, match='previous'):
        assemble(*source, 'preview')


def test_preview_preserves_a_release_without_optional_pages(source, tmp_path):
    root, viewer = source
    previous = assemble(root, viewer, 'release')
    for name in (*GUIDE_FILES, *ACKNOWLEDGMENT_FILES, *HERO_FILES):
        previous.pop(name)
    # Earlier pages contain no navigation links to these newer pages.
    for name in previous:
        if name.endswith('.html'):
            previous[name] = b'<html><body>Earlier website</body></html>'
    # Existing deployment archives remain readable as website features grow.
    path, checksum = package(tmp_path, previous)
    previous, _ = read_package(path, checksum)
    preview = assemble(root, viewer, 'preview', previous)
    assert {k: v for k, v in preview.items() if not k.startswith('preview/')} == previous
    for name in (*GUIDE_FILES, *ACKNOWLEDGMENT_FILES, 'site.css', 'physicskg-logo-120.png'):
        assert preview[f'preview/{name}'] == (root / 'website' / name).read_bytes()


def test_guide_preview_requires_its_images(source):
    previous = assemble(*source, 'release')
    preview = assemble(*source, 'preview', previous)
    preview.pop('preview/guide/phone-both.png')
    with pytest.raises(ValueError, match='Broken local link'):
        validate_site(preview)


def test_homepage_capture_requires_both_sizes(source):
    files = assemble(*source, 'release')
    files.pop('hero/time-dilation-phone.png')
    with pytest.raises(ValueError, match='hero/time-dilation-phone.png'):
        validate_site(files)


def test_acknowledgments_cannot_lose_its_licence_texts(source):
    files = assemble(*source, 'release')
    files.pop('third-party-notices.txt')
    with pytest.raises(ValueError, match='Broken local link'):
        validate_site(files)


def test_broken_local_dependencies_fail_packaging(source):
    root, viewer = source
    viewer.write_text('<script src="lib/missing.js"></script>')
    with pytest.raises(ValueError, match='Broken local link'):
        assemble(root, viewer, 'release')


def test_invalid_checksum_or_changed_file_is_rejected(source, tmp_path):
    path, checksum = package(tmp_path, assemble(*source, 'release'))
    with pytest.raises(ValueError, match='Archive checksum'):
        read_package(path, '0' * 64)
    # Corrupt a member while preserving the manifest, simulating a repacked upload.
    with tarfile.open(path, 'r:gz') as archive:
        members = {entry.name: archive.extractfile(entry).read() for entry in archive}
    members['privacy.html'] = b'changed'
    with tarfile.open(path, 'w:gz') as archive:
        for name, data in members.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(data)
            archive.addfile(entry, io.BytesIO(data))
    with pytest.raises(ValueError, match='file checksums'):
        read_package(path)


@pytest.mark.parametrize('name', ['../escape', '/absolute', 'a/../b', 'a//b', './a', 'a\\b'])
def test_unsafe_paths_rejected(name):
    with pytest.raises(ValueError, match='Unsafe'):
        safe_path(name)


@pytest.mark.parametrize('kind', ['symlink', 'duplicate'])
def test_unsafe_archive_members_rejected(tmp_path, kind):
    path = tmp_path / 'bad.tar.gz'
    with tarfile.open(path, 'w:gz') as archive:
        entry = tarfile.TarInfo('file')
        if kind == 'symlink':
            entry.type = tarfile.SYMTYPE
            entry.linkname = '/etc/passwd'
            archive.addfile(entry)
        else:
            archive.addfile(entry, io.BytesIO(b''))
            archive.addfile(entry, io.BytesIO(b''))
    with pytest.raises(ValueError, match='Non-regular or duplicate'):
        read_package(path)

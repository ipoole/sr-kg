#!/usr/bin/env python3
"""Publish and verify exact site packages using authenticated GitHub CLI."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from srkg.site_deployment import digest, read_package
from tools.package_site import CHANNELS, package_build, source_commit

REPO = 'ipoole/sr-kg'
SITE = 'https://physicskg.org/'
ASSET = 'site.tar.gz'
WORKFLOW = 'deploy-site.yml'


def gh(*args, **kwargs):
    return subprocess.check_output(['gh', *args], text=True, **kwargs).strip()


def live_manifest():
    request = Request(SITE + f'deployment.json?check={time.time_ns()}',
                      headers={'Cache-Control': 'no-cache'})
    try:
        with urlopen(request, timeout=30) as response:
            value = json.load(response)
    except HTTPError as error:
        if error.code == 404:
            return None
        raise
    if not re.fullmatch(r'site-[A-Za-z0-9._-]+', value.get('tag', '')):
        raise ValueError('Live site returned an invalid deployment identity')
    return value


def check_base(manifest, live, rollback=False):
    if not rollback and manifest['base'] != (live['tag'] if live else None):
        raise ValueError('Live deployment changed: prepare again from the current package')


def wait_live(manifest, attempts=60):
    """Keep the deployment lock until Pages serves the expected manifest."""
    for attempt in range(attempts):
        live = live_manifest()
        if live == manifest:
            return
        if attempt + 1 < attempts:
            time.sleep(3)
    raise ValueError('Pages has not served the expected deployment manifest; inspect before retrying')


def download(tag, directory):
    if not re.fullmatch(r'site-[A-Za-z0-9._-]+', tag):
        raise ValueError('Invalid deployment tag')
    gh('release', 'download', tag, '--repo', REPO, '--pattern', ASSET,
       '--pattern', 'site.sha256', '--dir', str(directory))
    checksum = (directory / 'site.sha256').read_text().strip()
    if not re.fullmatch('[0-9a-f]{64}', checksum):
        raise ValueError('Invalid recorded archive checksum')
    path = directory / ASSET
    files, manifest = read_package(path, checksum)
    if manifest['tag'] != tag:
        raise ValueError('Downloaded package has the wrong deployment tag')
    return path, checksum, manifest, files


def upload(path):
    _, manifest = read_package(path)
    checksum = digest(path.read_bytes())
    tag = manifest['tag']
    notes = (f"Source commit: {manifest['source_commit']}\n"
             f"Channel: {manifest['channel']}\nBase deployment: {manifest['base']}\n"
             f"SHA-256: {checksum}\n\nUpload alone does not publish this website.\n")
    with tempfile.TemporaryDirectory(prefix='physicskg-upload-') as temp:
        directory = Path(temp)
        archive = directory / ASSET
        archive.write_bytes(path.read_bytes())
        (directory / 'site.sha256').write_text(checksum + '\n')
        notes_path = directory / 'notes.md'
        notes_path.write_text(notes)
        # Existing tags/releases fail rather than silently replacing an archive.
        gh('release', 'create', tag, '--repo', REPO, '--target', manifest['source_commit'],
           '--title', f"Website package: {tag}", '--notes-file', str(notes_path),
           '--prerelease', str(archive), str(directory / 'site.sha256'))
    return checksum, manifest


def dispatch(tag, checksum, deploy=False, rollback=False):
    if rollback and not deploy:
        raise ValueError('Rollback is meaningful only with --deploy')
    gh('workflow', 'run', WORKFLOW, '--repo', REPO, '--ref', 'main',
       '-f', f'tag={tag}', '-f', f'sha256={checksum}',
       '-f', f'deploy={str(deploy).lower()}', '-f', f'rollback={str(rollback).lower()}')


def dispatch_and_wait(tag, checksum, deploy):
    # GitHub's versioned dispatch API returns the exact run, even if another
    # checkout dispatches the same workflow at the same time.
    payload = json.dumps(dict(ref='main', inputs=dict(tag=tag, sha256=checksum, deploy=deploy)))
    result = gh(
        'api', '--method', 'POST', f'repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches',
        '-H', 'X-GitHub-Api-Version: 2026-03-10', '--input', '-', input=payload,
    )
    run = json.loads(result or '{}')
    run_id = run.get('workflow_run_id')
    if not isinstance(run_id, int) or run_id < 1:
        raise ValueError(f'GitHub did not return a run ID for {tag}. Check Actions before retrying.')
    url = f'https://github.com/{REPO}/actions/runs/{run_id}'
    print(f'Waiting for GitHub Actions: {url}', flush=True)
    try:
        gh('run', 'watch', str(run_id), '--repo', REPO, '--interval', '5', '--exit-status', timeout=900)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        raise ValueError(f'Could not confirm workflow success. Check the run before retrying: {url}') from error
    return url


def verify_live_files(manifest, previous):
    served = manifest['files']
    names = {'index.html', 'output/PhysicsKG.html', 'preview/PhysicsKG.html'} & served.keys()
    names.update(name for name, checksum in served.items() if previous['files'].get(name) != checksum)
    query = urlencode({'check': manifest['tag']})
    for name in sorted(names):
        path = '' if name == 'index.html' else quote(name)
        request = Request(f'{SITE}{path}?{query}', headers={'Cache-Control': 'no-cache'})
        with urlopen(request, timeout=30) as response:
            if digest(response.read()) != served[name]:
                raise ValueError(f'Live file does not match the deployed package: {name}')
    return len(names)


def publish(channel, viewer, deploy):
    if channel == 'homepage' and viewer is not None:
        raise ValueError('Homepage publication reuses the live viewer. Omit --viewer.')
    commit = source_commit()
    gh('api', f'repos/{REPO}/commits/{commit}', '--jq', '.sha')
    if deploy and channel != 'preview':
        status = gh('api', f'repos/{REPO}/compare/{commit}...main', '--jq', '.status')
        if status not in ('ahead', 'identical'):
            raise ValueError('Public release source must have reached origin/main')

    live = live_manifest()
    if live is None:
        raise ValueError('No live package exists. Use the bootstrap workflow to create the first site.')
    print(f"Preparing {channel} from live package {live['tag']}", flush=True)
    with tempfile.TemporaryDirectory(prefix='physicskg-current-') as temp:
        _, _, base, previous = download(live['tag'], Path(temp))
    if base != live:
        raise ValueError('The downloaded base package does not match the live manifest')
    archive, checksum, manifest = package_build(commit, channel, viewer, previous, base['tag'])

    print(f"Package: {archive}\nTag: {manifest['tag']}\nSHA-256: {checksum}", flush=True)
    check_base(manifest, live_manifest())
    uploaded_checksum, uploaded_manifest = upload(archive)
    if uploaded_checksum != checksum or uploaded_manifest != manifest:
        raise ValueError('Uploaded package differs from the locally prepared package')
    run_url = dispatch_and_wait(manifest['tag'], checksum, deploy)
    if not deploy:
        print(f"Validation passed for {manifest['tag']}. The live website was not changed.")
        return
    wait_live(manifest)
    verified_count = verify_live_files(manifest, base)
    url = SITE + ('preview/PhysicsKG.html' if channel == 'preview' else '')
    print(f"Published {channel}: {url}\nVerified {verified_count} live files. Workflow: {run_url}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    pipeline = commands.add_parser('publish', help='Package, upload, and validate or deploy and verify')
    pipeline.add_argument('--channel', choices=CHANNELS, required=True)
    pipeline.add_argument('--viewer', type=Path, help='Exact tested viewer file for release or preview')
    pipeline.add_argument('--deploy', action='store_true', help='Explicitly publish to the live site')
    current = commands.add_parser('current', help='Fetch the currently deployed package as the update base')
    current.add_argument('--out', type=Path, default=Path('.deployment/current-site.tar.gz'))
    send = commands.add_parser('upload', help='Upload only; leaves the live site unchanged')
    send.add_argument('archive', type=Path)
    request = commands.add_parser('request', help='Validate by default; --deploy explicitly publishes on main')
    request.add_argument('--tag', required=True)
    request.add_argument('--sha256', required=True)
    request.add_argument('--deploy', action='store_true')
    request.add_argument('--rollback', action='store_true')
    check = commands.add_parser('check-live', help='Reject a stale package base')
    check.add_argument('archive', type=Path)
    check.add_argument('--sha256', required=True)
    check.add_argument('--rollback', action='store_true')
    confirm = commands.add_parser('confirm-live', help='Wait for Pages propagation before releasing the deployment lock')
    confirm.add_argument('archive', type=Path)
    confirm.add_argument('--sha256', required=True)
    args = parser.parse_args()
    if args.command == 'publish':
        try:
            publish(args.channel, args.viewer, args.deploy)
        except (ValueError, OSError, subprocess.CalledProcessError) as error:
            parser.exit(1, f'{parser.prog}: {error}\n')
    elif args.command == 'current':
        live = live_manifest()
        if live is None:
            parser.error('No artefact deployment exists yet; bootstrap explicitly for the cutover')
        with tempfile.TemporaryDirectory(prefix='physicskg-current-') as temp:
            path, checksum, _, _ = download(live['tag'], Path(temp))
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_bytes(path.read_bytes())
        print(json.dumps(dict(archive=str(args.out), sha256=checksum, tag=live['tag'])))
    elif args.command == 'upload':
        checksum, manifest = upload(args.archive)
        print(json.dumps(dict(tag=manifest['tag'], sha256=checksum, deployed=False)))
    elif args.command == 'request':
        if not re.fullmatch(r'site-[A-Za-z0-9._-]+', args.tag) or not re.fullmatch('[0-9a-f]{64}', args.sha256):
            parser.error('Invalid deployment tag or checksum')
        dispatch(args.tag, args.sha256, args.deploy, args.rollback)
        print('Deployment requested' if args.deploy else 'Validation requested; live website unchanged')
    elif args.command == 'check-live':
        _, manifest = read_package(args.archive, args.sha256)
        check_base(manifest, live_manifest(), args.rollback)
        print('Live deployment base verified' if not args.rollback else 'Explicit rollback: base check bypassed')
    else:
        _, manifest = read_package(args.archive, args.sha256)
        wait_live(manifest)
        print('Pages is serving the expected deployment manifest')


if __name__ == '__main__':
    main()

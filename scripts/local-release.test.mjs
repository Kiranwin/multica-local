import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { collect, plan } from './local-release.mjs';
import { installerNames } from '../apps/desktop/scripts/installer-names.mjs';

const version = '0.16.0-local.2';
const sha = 'abcd1234'.repeat(5);
const push = { web: version, desktop: version, ref: `refs/tags/v${version}`, event: 'push', owner: 'Kiranwin', sha };

test('one version and one lowercase namespace for every release job', () => {
  assert.deepEqual(plan(push), { version, target: 'release', prefix: 'ghcr.io/kiranwin/multica-local' });
  for (const ref of ['refs/tags/local-v1', 'refs/tags/v0.16.0-local-base', 'refs/tags/v0.16.0-local.1', 'refs/tags/v0.16.0-local.2-dirty']) {
    assert.throws(() => plan({ ...push, ref }), /Expected tag/);
  }
  assert.throws(() => plan({ ...push, desktop: '0.16.0' }), /matching/);
  assert.throws(() => plan({ ...push, web: '0.16.0-local.02', desktop: '0.16.0-local.02' }), /matching/);
});

test('manual runs even on a tag are previews; branch names cannot become releases', () => {
  for (const ref of [push.ref, 'refs/heads/main', `refs/heads/v${version}`]) {
    const manual = { ...push, ref, event: 'workflow_dispatch' };
    assert.equal(plan(manual).version, `${version}-dev.abcd1234abcd`);
    assert.equal(plan(manual).target, 'docker');
    assert.equal(plan({ ...manual, target: 'desktop' }).target, 'desktop');
    assert.throws(() => plan({ ...manual, target: 'release' }), /Invalid/);
  }
  assert.equal(plan({ ...push, ref: 'refs/heads/preview/local-2' }).target, 'docker');
  assert.throws(() => plan({ ...push, sha: '' }), /SHA/);
});

async function fixture(t) {
  const dir = await mkdtemp(join(process.cwd(), '.release-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'images'));
  await writeFile(join(dir, 'images', 'docker-compose.local.yml'), 'services: {}\n');
  for (const os of ['mac', 'linux', 'win']) {
    for (const cpu of ['arm64', 'x64']) {
      const folder = join(dir, 'installers', `installers-${os}-${cpu}`);
      await mkdir(folder, { recursive: true });
      for (const file of installerNames(os, cpu, version)) await writeFile(join(folder, file), file);
    }
  }
  return dir;
}

test('complete six-target inventory has 12 installers and a pinned compose overlay with SHA-256', async t => {
  const dir = await fixture(t);
  await collect(dir, plan(push), sha);
  const out = join(dir, 'release');
  const files = await readdir(out);
  assert.equal(files.length, 14);
  const sums = await readFile(join(out, 'SHA256SUMS'), 'utf8');
  for (const name of files.filter(f => f !== 'SHA256SUMS')) {
    const digest = createHash('sha256').update(await readFile(join(out, name))).digest('hex');
    assert.ok(sums.includes(`${digest}  ${name}\n`));
  }
  assert.match(await readFile(join(dir, 'release-notes.md'), 'utf8'), /multica-local-web:v0\.16\.0-local\.2/);
});

test('missing arm64, mismatched versions or empty installers block publishing', async t => {
  const dir = await fixture(t);
  const folder = join(dir, 'installers', 'installers-mac-arm64');
  const file = join(folder, `multica-local-desktop-${version}-mac-arm64.dmg`);
  await rm(file);
  await assert.rejects(collect(dir, plan(push), sha), /Wrong inventory/);
  const stale = file.replace(version, '0.0.0-g123');
  await writeFile(stale, 'old');
  await assert.rejects(collect(dir, plan(push), sha), /Wrong inventory/);
  await rm(stale);
  await writeFile(file, '');
  await assert.rejects(collect(dir, plan(push), sha), /Empty/);
});

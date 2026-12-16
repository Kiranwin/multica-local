import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, createReadStream, readFileSync } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installerNames } from '../apps/desktop/scripts/installer-names.mjs';

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-local\.([1-9]\d*)$/;
const root = fileURLToPath(new URL('../', import.meta.url));
function packageVersion(app) {
  return JSON.parse(readFileSync(join(root, 'apps', app, 'package.json'), 'utf8')).version;
}

// Neither runner timing nor the other tags present in a checkout affect the plan.
export function plan({ web, desktop, ref, sha, event, owner, target }) {
  if (!versionPattern.test(web) || desktop !== web) {
    throw new Error(`Expected matching X.Y.Z-local.N versions: web=${web}, desktop=${desktop}`);
  }
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Expected a full commit SHA');
  const tag = ref.startsWith('refs/tags/');
  if (tag && ref !== `refs/tags/v${web}`) throw new Error(`Expected tag v${web}, got ${ref}`);
  if (event === 'push' && tag) target = 'release';
  else {
    target ||= 'docker';
    if (!['docker', 'desktop', 'all', 'verify'].includes(target)) throw new Error('Invalid build target');
  }
  const short = sha.slice(0, 12);
  const version = target === 'release' ? web : `${web}-dev.${/^0\d+$/.test(short) ? 'g' : ''}${short}`;
  return { version, target, prefix: `ghcr.io/${owner.toLowerCase()}/multica-local` };
}

export async function collect(dir, { version, target, prefix }, sha) {
  if (target !== 'release') throw new Error('Only tag pushes can publish');
  const destination = join(dir, 'release');
  const sources = new Map();
  for (const platform of ['mac', 'win', 'linux']) {
    for (const cpu of ['x64', 'arm64']) {
      const folder = join(dir, 'installers', `installers-${platform}-${cpu}`);
      const expected = installerNames(platform, cpu, version).sort();
      const actual = (await readdir(folder)).sort();
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`Wrong inventory for ${platform}-${cpu}: expected ${expected}, got ${actual}`);
      }
      for (const name of expected) sources.set(name, join(folder, name));
    }
  }
  sources.set('docker-compose.local.yml', join(dir, 'images', 'docker-compose.local.yml'));
  await mkdir(destination);
  const checksums = [];
  for (const [name, source] of sources) {
    const info = await lstat(source);
    if (!info.isFile() || !info.size) throw new Error(`Empty or invalid artifact: ${name}`);
    const file = join(destination, name);
    await copyFile(source, file);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    checksums.push(`${hash.digest('hex')}  ${name}`);
  }
  await writeFile(join(destination, 'SHA256SUMS'), checksums.join('\n') + '\n');
  const images = ['web', 'backend', 'collab'].map(image => `- \`${prefix}-${image}:v${version}\``);
  await writeFile(join(dir, 'release-notes.md'), [
    `Commit: \`${sha}\``, '', '### Desktop · 桌面端',
    'Apple Silicon: `mac-arm64.dmg` · Intel: `mac-x64.dmg` · Windows: `.exe` · Linux: `.AppImage`, `.deb`, `.rpm`.',
    'Manual installation. No Developer ID or notarization. 手动安装，未做 Apple 开发者签名或公证。',
    '', '### Docker · linux/amd64 + linux/arm64', ...images, '',
    'Use the attached digest-pinned override with the matching checkout and configured `.env`:',
    '```sh', 'docker compose -f docker-compose.selfhost.yml -f docker-compose.local.yml up -d', '```',
    'Verify downloaded files against `SHA256SUMS` before installing.', '',
  ].join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  if (env.GITHUB_SHA && env.GITHUB_SHA !== sha) throw new Error('Checkout does not match workflow commit');
  const build = plan({
    web: packageVersion('web'), desktop: packageVersion('desktop'), sha,
    owner: env.GITHUB_REPOSITORY_OWNER || 'kiranwin', ref: env.GITHUB_REF || 'refs/heads/local',
    event: env.GITHUB_EVENT_NAME, target: env.BUILD_TARGET || (env.GITHUB_ACTIONS ? undefined : 'verify'),
  });
  if (process.argv[2] === 'collect') await collect(root, build, sha);
  else {
    console.log({ ...build, sha });
    if (env.GITHUB_OUTPUT) {
      for (const [key, value] of Object.entries(build)) appendFileSync(env.GITHUB_OUTPUT, `${key}=${value}\n`);
      appendFileSync(env.GITHUB_STEP_SUMMARY, `### Multica Local · ${build.target}\n\nVersion: \`${build.version}\` · Commit: \`${sha}\`\n`);
    }
  }
}

import { lstatSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { installerNames } from "./installer-names.mjs";
import { packageDesktop } from "./package.mjs";

const { DESKTOP_PLATFORM: platform, DESKTOP_ARCH: arch, DESKTOP_VERSION: version } = process.env;
if (!["mac", "win", "linux"].includes(platform)) throw new Error(`Invalid platform: ${platform}`);
if (!["both", "x64", "arm64"].includes(arch)) throw new Error(`Invalid arch: ${arch}`);
if (!/^\d+\.\d+\.\d+-local\.\d+(?:-dev\.(?:[0-9a-f]+|g0\d+))?$/.test(version)) {
  throw new Error(`Invalid local desktop version: ${version}`);
}

const archs = arch === "both" ? ["x64", "arm64"] : [arch];
packageDesktop([`--${platform}`, ...archs.map((cpu) => `--${cpu}`), "--publish", "never"], {
  version,
  scopedOutput: true,
});

// Match electron-builder's original names, including its per-format Linux
// architecture aliases. Never glob the unpacked app or NSIS helper files.
const dist = fileURLToPath(new URL("../dist/local/", import.meta.url));
for (const cpu of archs) {
  const target = `${platform}-${cpu}`;
  const stage = join(dist, `installers-${target}`);
  mkdirSync(stage, { recursive: true });
  for (const filename of installerNames(platform, cpu, version)) {
    const source = join(dist, target, filename);
    const stat = lstatSync(source);
    if (!stat.isFile() || !stat.size) throw new Error(`Invalid installer: ${source}`);
    renameSync(source, join(stage, filename));
  }
}

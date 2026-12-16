// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

let root, scripts, bin, marker, voiceMarker;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "multica-package-cli-"));
  scripts = join(root, "apps", "desktop", "scripts");
  bin = join(root, "bin");
  marker = join(root, "builder-args.txt");
  voiceMarker = join(root, "voice-args.jsonl");
  mkdirSync(scripts, { recursive: true });
  mkdirSync(bin);
  writeFileSync(marker, "");
  writeFileSync(voiceMarker, "");
  writeFileSync(join(scripts, "..", "package.json"), JSON.stringify({ version: "1.2.3-local.1" }));
  for (const script of ["bundle-cli.mjs", "package.mjs", "desktop-version.mjs", "installer-names.mjs", "package-ci.mjs"]) {
    copyFileSync(fileURLToPath(new URL(script, import.meta.url)), join(scripts, script));
  }
  // Record staging without loading the native engine or fetching packages.
  writeFileSync(join(scripts, "bundle-voice-engine.mjs"), `
    import { appendFileSync } from "node:fs";
    appendFileSync(process.env.VOICE_MARKER, JSON.stringify(process.argv.slice(2)) + "\\n");
  `);

  // Isolate PATH so no Go toolchain or real Electron packager is used.
  if (process.platform === "win32") {
    copyFileSync(process.execPath, join(bin, "node.exe"));
    writeFileSync(join(bin, "electron-vite.cmd"), "@exit /b 0\r\n");
    writeFileSync(join(bin, "electron-builder.cmd"), '@echo %*>>"%BUILDER_MARKER%"\r\n');
  } else {
    symlinkSync(process.execPath, join(bin, "node"));
    writeFileSync(join(bin, "electron-vite"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    writeFileSync(join(bin, "electron-builder"), '#!/bin/sh\necho "$*" >> "$BUILDER_MARKER"\n', { mode: 0o755 });
  }
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function runScript(name, args, inputs = {}) {
  const env = { ...process.env, ...inputs };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === "PATH") delete env[key];
  }
  const result = spawnSync(process.execPath, [join(scripts, name), ...args], {
    env: { ...env, PATH: bin, BUILDER_MARKER: marker, VOICE_MARKER: voiceMarker },
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

it("allows development without a CLI but refuses to package that target", () => {
  const dev = runScript("bundle-cli.mjs", ["--target-platform", "win32", "--target-arch", "x64"]);
  expect(dev.status).toBe(0);

  const result = runScript("package.mjs", ["--win", "--x64"]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Packaging Windows x64 requires a bundled CLI");
  expect(result.stderr).not.toContain("at main (");
  expect(readFileSync(marker, "utf8")).toBe("");
  expect(readFileSync(voiceMarker, "utf8")).toBe("");
});

it("packages the available x64 CLI and stops before the missing arm64 target", () => {
  const prebuilt = join(root, "server", "bin", "windows-amd64");
  mkdirSync(prebuilt, { recursive: true });
  writeFileSync(join(prebuilt, "multica.exe"), "x64 fixture");

  const result = runScript("package.mjs", ["--win", "--x64", "--arm64"]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Packaging Windows arm64 requires a bundled CLI");
  const calls = readFileSync(marker, "utf8").trim().split(/\r?\n/);
  expect(calls).toHaveLength(1);
  expect(calls[0].split(" ")).toContain("--x64");
  expect(calls[0]).not.toContain("--arm64");
  const voiceCalls = readFileSync(voiceMarker, "utf8").trim().split(/\r?\n/).map(line => JSON.parse(line));
  expect(voiceCalls).toEqual([
    ["--target-platform", "win32", "--target-arch", "x64", "--required"],
  ]);
});

const ci = { DESKTOP_VERSION: "0.16.0-local.2-dev.abcdef0", DESKTOP_PLATFORM: "win", DESKTOP_ARCH: "both" };

it.each(["both", "arm64", "x64"])("stages only final CI installers for %s", { timeout: 20_000 }, (arch) => {
  const version = arch === "x64" ? "0.16.0-local.2" : ci.DESKTOP_VERSION;
  writeFileSync(join(scripts, "bundle-cli.mjs"), `
    import { mkdirSync, writeFileSync } from "node:fs";
    if (process.env.MULTICA_DESKTOP_VERSION !== process.env.DESKTOP_VERSION) process.exit(1);
    mkdirSync("resources/bin", { recursive: true });
    writeFileSync("resources/bin/multica.exe", "fixture");
  `);
  writeFileSync(join(bin, "builder.mjs"), `
    import { mkdirSync, writeFileSync } from "node:fs";
    const args = process.argv.slice(2);
    const cpu = args.includes("--x64") ? "x64" : "arm64";
    const dir = "dist/local/win-" + cpu;
    if (!args.includes("-c.directories.output=" + dir)) process.exit(1);
    if (!args.includes("-c.extraMetadata.version=" + process.env.DESKTOP_VERSION)) process.exit(2);
    mkdirSync(dir + "/win-unpacked", { recursive: true });
    const name = "multica-local-desktop-" + process.env.DESKTOP_VERSION + "-windows-" + cpu + ".exe";
    for (const file of [name, name + ".blockmap", "win-unpacked/app.exe", "helper.exe"]) {
      writeFileSync(dir + "/" + file, "fixture");
    }
  `);
  if (process.platform === "win32") {
    writeFileSync(join(bin, "electron-builder.cmd"), '@node "%~dp0builder.mjs" %*\r\n');
  } else {
    writeFileSync(join(bin, "electron-builder"), '#!/bin/sh\nexec node "$PATH_BIN/builder.mjs" "$@"\n');
  }
  const result = runScript("package-ci.mjs", [], { ...ci, DESKTOP_ARCH: arch, DESKTOP_VERSION: version, PATH_BIN: bin });
  expect(result.status, result.stderr).toBe(0);
  const dist = join(scripts, "..", "dist", "local");
  const cpus = arch === "both" ? ["arm64", "x64"] : [arch];
  expect(readdirSync(dist).filter((name) => name.startsWith("installers-")).sort())
    .toEqual(cpus.map((cpu) => `installers-win-${cpu}`));
  for (const cpu of cpus) {
    expect(readdirSync(join(dist, `installers-win-${cpu}`))).toEqual([`multica-local-desktop-${version}-windows-${cpu}.exe`]);
  }
});

it("fails on a missing installer even if the builder exits successfully", () => {
  const prebuilt = join(root, "server", "bin", "windows-amd64");
  mkdirSync(prebuilt, { recursive: true });
  writeFileSync(join(prebuilt, "multica.exe"), "fixture");
  const result = runScript("package-ci.mjs", [], { ...ci, DESKTOP_ARCH: "x64" });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain(`multica-local-desktop-${ci.DESKTOP_VERSION}-windows-x64.exe`);
});

it.each([{ DESKTOP_ARCH: "ia32" }, { DESKTOP_VERSION: "v1.2.3-local.1" }, { DESKTOP_PLATFORM: "other" }])(
  "rejects invalid CI input %j before building", (input) => {
    const result = runScript("package-ci.mjs", [], { ...ci, ...input });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Invalid");
    expect(readFileSync(marker, "utf8")).toBe("");
  },
);

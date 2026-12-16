// @vitest-environment node
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Arch, LinuxPackager, MacPackager, WinPackager } from "electron-builder";
import { expect, it } from "vitest";
import { installerNames } from "./installer-names.mjs";

const require = createRequire(import.meta.url);
const { findAndReadConfig } = createRequire(require.resolve("electron-builder"))("app-builder-lib/out/util/config/load");
const { result: config } = await findAndReadConfig({
  projectDir: fileURLToPath(new URL("../", import.meta.url)),
  configFilename: "electron-builder",
});
const version = "0.16.0-local.2-dev.abcdef0";

// Exercise the installed builder's actual ${arch} macros without packing anything.
for (const [platform, Packager] of Object.entries({ mac: MacPackager, win: WinPackager, linux: LinuxPackager })) {
  it.each(["arm64", "x64"])(`matches electron-builder's ${platform} filenames for %s`, (arch) => {
    const packager = Object.create(Packager.prototype, {
      config: { value: config },
      platformSpecificBuildOptions: { value: config[platform] },
      appInfo: { value: { version } },
      platform: { value: { buildConfigurationKey: platform } },
    });
    const expected = config[platform].target.map((target) => {
      const ext = target === "nsis" ? "exe" : target;
      return packager.expandArtifactNamePattern(config[target], ext, Arch[arch]);
    });
    expect(installerNames(platform, arch, version)).toEqual(expected);
  });
}

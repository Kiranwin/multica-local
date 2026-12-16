// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Arch } from "electron-builder";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import verifyMacArch from "./verify-mac-arch.mjs";

const productFilename = "Multica Local";
const natives = ["sherpa-onnx.node", "libonnxruntime.dylib", "libsherpa-onnx-c-api.dylib", "libsherpa-onnx-cxx-api.dylib"];
let context, contents, resources, voice;

beforeEach(() => {
  context = {
    appOutDir: mkdtempSync(join(tmpdir(), "mac-arch-")),
    electronPlatformName: "darwin",
    arch: Arch.arm64,
    packager: { appInfo: { productFilename } },
  };
  contents = join(context.appOutDir, `${productFilename}.app`, "Contents");
  resources = join(contents, "Resources", "app.asar.unpacked", "resources");
  voice = join(resources, "voice-engine");
  mkdirSync(voice, { recursive: true });
  for (const name of [...natives, "THIRD_PARTY_NOTICES.txt"]) writeFileSync(join(voice, name), "fixture");
});

afterEach(() => rmSync(context.appOutDir, { recursive: true, force: true }));

it.each([[Arch.arm64, "arm64"], [Arch.x64, "x86_64"]])("checks every packaged Mach-O for %s", (arch, expected) => {
  const execute = vi.fn(() => `${expected}\n`);
  verifyMacArch({ ...context, arch }, execute);
  const checked = execute.mock.calls.map(([command, [flag, file]]) => {
    expect([command, flag]).toEqual(["lipo", "-archs"]);
    return file;
  });
  expect(checked.sort()).toEqual([
    join(contents, "MacOS", productFilename), join(resources, "bin", "multica"),
    ...natives.map((name) => join(voice, name)),
  ].sort());
});

it.each([productFilename, "multica", ...natives])("rejects a mismatched %s", (name) => {
  expect(() => verifyMacArch(context, (_, [, file]) => file.endsWith(name) ? "x86_64" : "arm64"))
    .toThrow("expected Mach-O arm64, got x86_64");
});

it("rejects missing voice dependencies and ignores non-Mac packages", () => {
  rmSync(join(voice, natives[0]));
  expect(() => verifyMacArch(context)).toThrow("sherpa-onnx.node");
  verifyMacArch({ ...context, electronPlatformName: "linux" });
});

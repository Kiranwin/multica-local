import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Arch } from "electron-builder";

export default function verifyMacArch(context, execute = execFileSync) {
  if (context.electronPlatformName !== "darwin") return;
  const arch = Arch[context.arch];
  const expected = arch === "x64" ? "x86_64" : arch;
  const product = context.packager.appInfo.productFilename;
  const contents = join(context.appOutDir, `${product}.app`, "Contents");
  const resources = join(contents, "Resources", "app.asar.unpacked", "resources");
  const voice = join(resources, "voice-engine");
  const natives = readdirSync(voice).filter((name) => /\.(node|dylib)$/.test(name));
  for (const required of ["sherpa-onnx.node", "libonnxruntime.dylib", "libsherpa-onnx-c-api.dylib", "libsherpa-onnx-cxx-api.dylib"]) {
    if (!natives.includes(required)) throw new Error(`Missing voice engine binary: ${required}`);
  }
  for (const binary of [
    join(contents, "MacOS", product),
    join(resources, "bin", "multica"),
    ...natives.map((name) => join(voice, name)),
  ]) {
    const actual = execute("lipo", ["-archs", binary], { encoding: "utf8" }).trim();
    if (actual !== expected) throw new Error(`${binary}: expected Mach-O ${expected}, got ${actual}`);
  }
}

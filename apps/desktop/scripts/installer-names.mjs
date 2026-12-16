// Keep this module dependency-free: release validation runs without pnpm install.
export function installerNames(platform, arch, version) {
  if (arch !== "x64" && arch !== "arm64") throw new Error(`Invalid arch: ${arch}`);
  const prefix = `multica-local-desktop-${version}`;
  switch (platform) {
    case "mac":
      return [`${prefix}-mac-${arch}.dmg`, `${prefix}-mac-${arch}.zip`];
    case "win":
      return [`${prefix}-windows-${arch}.exe`];
    case "linux":
      // electron-builder expands ${arch} differently for each Linux target.
      return [
        `${prefix}-linux-${arch === "x64" ? "x86_64" : "arm64"}.AppImage`,
        `${prefix}-linux-${arch === "x64" ? "amd64" : "arm64"}.deb`,
        `${prefix}-linux-${arch === "x64" ? "x86_64" : "aarch64"}.rpm`,
      ];
    default:
      throw new Error(`Invalid platform: ${platform}`);
  }
}

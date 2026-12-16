import { app } from "electron";
import { localVersion } from "../../scripts/desktop-version.mjs";

// Packaged builds already carry the exact version set by electron-builder.
// In development, use the same tag or package-based revision as the CLI.
export function getAppVersion(): string {
  const version = app.getVersion();
  return app.isPackaged ? version : localVersion(app.getAppPath(), version);
}

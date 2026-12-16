import { execFileSync } from "node:child_process";

// Keep the pattern a single argv token, including on Windows (no shell quotes).
export const DESCRIBE_ARGS = ["describe", "--tags", "--match", "v[0-9]*", "--always", "--dirty"];

export function normalizeGitVersion(raw, baseVersion) {
  if (!raw) return null;
  const stripped = raw.replace(/^v/, "");
  if (/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(stripped)) return stripped;

  // Without a reachable version tag, --always yields the abbreviated commit.
  // A numeric prerelease identifier with a leading zero is not valid SemVer.
  if (!/^[0-9a-f]+(?:-dirty)?$/.test(raw)) return null;
  const revision = /^0\d+$/.test(raw) ? `g${raw}` : raw;
  return `${baseVersion}-dev.${revision}`;
}

export function localVersion(cwd, baseVersion) {
  try {
    const raw = execFileSync("git", DESCRIBE_ARGS, {
      cwd,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return normalizeGitVersion(raw, baseVersion) ?? baseVersion;
  } catch {
    return baseVersion;
  }
}

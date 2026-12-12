// The commit a build was made from. electron-vite fills in __BUILD_COMMIT__ when it builds the app (see
// electron.vite.config.ts); tests and builds made outside a git checkout leave it empty.
declare const __BUILD_COMMIT__: string | undefined;

export const BUILD_COMMIT: string = typeof __BUILD_COMMIT__ === "string" ? __BUILD_COMMIT__ : "";

/** "0.9.68 (5d6647bd)" for a build with a known commit, else just the version. */
export function versionLabel(version: string, commit: string = BUILD_COMMIT): string {
  return commit ? `${version} (${commit})` : version;
}

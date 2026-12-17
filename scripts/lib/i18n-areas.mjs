import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

const SOURCE_ROOTS = ["src"];
const SKIPPED_DIRS = new Set(["node_modules", ".next", "messages", "i18n"]);

/** Area of a source file (relative to the repo). Determines which catalog its texts land in. */
export function areaOf(_relativePath) {
  return "shared";
}

export function listSourceFiles() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (!SKIPPED_DIRS.has(name)) walk(full);
      } else if (/\.(ts|tsx)$/.test(name) && !/\.(test|d)\.ts$/.test(name)) {
        files.push(relative(REPO_ROOT, full));
      }
    }
  };
  for (const root of SOURCE_ROOTS) walk(join(REPO_ROOT, root));
  return files;
}

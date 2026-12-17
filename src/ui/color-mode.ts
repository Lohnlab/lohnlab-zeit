/** Color mode for LohnLab Zeit: light, dark, or follow the OS. Stored in localStorage. */

export type ColorModeSetting = "system" | "light" | "dark";
export type ResolvedColorMode = "light" | "dark";

export const COLOR_MODE_STORAGE_KEY = "lohnlab-zeit-color-mode";

export function isColorModeSetting(value: unknown): value is ColorModeSetting {
  return value === "system" || value === "light" || value === "dark";
}

export function getSystemColorMode(): ResolvedColorMode {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function resolveColorMode(setting: ColorModeSetting): ResolvedColorMode {
  return setting === "system" ? getSystemColorMode() : setting;
}

/**
 * Zeit CSS uses `data-theme` on `:root`:
 * - absent: follow `prefers-color-scheme`
 * - `light` / `dark`: force that theme
 */
export function applyColorMode(root: HTMLElement, setting: ColorModeSetting): void {
  if (setting === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", setting);
  root.style.colorScheme = resolveColorMode(setting);
}

/** Runs before paint so a forced theme does not flash the OS preference. */
export const COLOR_MODE_BOOTSTRAP_SCRIPT = `
(function () {
  try {
    var s = localStorage.getItem(${JSON.stringify(COLOR_MODE_STORAGE_KEY)});
    if (s !== "light" && s !== "dark") s = "system";
    var d = document.documentElement;
    if (s === "system") d.removeAttribute("data-theme");
    else d.setAttribute("data-theme", s);
    var resolved = s === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : s;
    d.style.colorScheme = resolved;
  } catch (e) {}
})();
`;

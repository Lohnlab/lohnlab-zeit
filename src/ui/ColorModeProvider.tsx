"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  applyColorMode,
  COLOR_MODE_STORAGE_KEY,
  getSystemColorMode,
  isColorModeSetting,
  resolveColorMode,
  type ColorModeSetting,
  type ResolvedColorMode,
} from "./color-mode";

type ColorModeContextValue = {
  setting: ColorModeSetting;
  setSetting: (setting: ColorModeSetting) => void;
  resolved: ResolvedColorMode;
};

const ColorModeContext = createContext<ColorModeContextValue>({
  setting: "system",
  setSetting: () => {},
  resolved: "light",
});

function readStoredSetting(): ColorModeSetting {
  try {
    const raw = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    if (isColorModeSetting(raw)) return raw;
  } catch {
    // localStorage unavailable
  }
  return "system";
}

export function ColorModeProvider({ children }: { children: ReactNode }) {
  const [setting, setSettingState] = useState<ColorModeSetting>(() =>
    typeof window === "undefined" ? "system" : readStoredSetting(),
  );
  const [systemMode, setSystemMode] = useState<ResolvedColorMode>(() =>
    typeof window === "undefined" ? "light" : getSystemColorMode(),
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemMode(getSystemColorMode());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedColorMode =
    setting === "system" ? systemMode : resolveColorMode(setting);

  useLayoutEffect(() => {
    applyColorMode(document.documentElement, setting);
  }, [setting]);

  // Keep color-scheme in sync when the OS preference changes under "system".
  useLayoutEffect(() => {
    if (setting !== "system") return;
    document.documentElement.style.colorScheme = systemMode;
  }, [setting, systemMode]);

  const setSetting = useCallback((next: ColorModeSetting) => {
    setSettingState(next);
    try {
      window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, next);
    } catch {
      // localStorage unavailable
    }
  }, []);

  const value = useMemo(
    () => ({ setting, setSetting, resolved }),
    [setting, setSetting, resolved],
  );

  return <ColorModeContext.Provider value={value}>{children}</ColorModeContext.Provider>;
}

export function useColorMode(): ColorModeContextValue {
  return useContext(ColorModeContext);
}

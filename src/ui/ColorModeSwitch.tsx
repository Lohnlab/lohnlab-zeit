"use client";

import { IconMonitor, IconMoon, IconSun } from "./icons";
import { useColorMode } from "./ColorModeProvider";
import type { ColorModeSetting } from "./color-mode";
import styles from "./ColorModeSwitch.module.css";

const OPTIONS: {
  value: ColorModeSetting;
  label: string;
  Icon: typeof IconSun;
}[] = [
  { value: "light", label: "Hell", Icon: IconSun },
  { value: "system", label: "System", Icon: IconMonitor },
  { value: "dark", label: "Dunkel", Icon: IconMoon },
];

/** Light / System / Dark, same idea as the Cockpit profile menu. */
export function ColorModeSwitch() {
  const { setting, setSetting } = useColorMode();

  return (
    <div role="radiogroup" aria-label="Darstellung" className={styles.group}>
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = setting === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            title={label}
            className={active ? `${styles.option} ${styles.active}` : styles.option}
            onClick={() => setSetting(value)}
          >
            <Icon size={14} />
            <span className={styles.label}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

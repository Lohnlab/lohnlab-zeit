import styles from "./wordmark.module.css";

/** Pixel size of public/brand/wordmark.png. The dark file has the same frame. */
const RATIO = 3029 / 1119;

/**
 * The LohnLab Zeit wordmark: the official LohnLab logo with ZEIT in the product teal,
 * right aligned under Lab, the same lockup as the product marks on lohnlab.de.
 * Light and dark files swap with the app theme.
 */
export function Wordmark({
  height = 32,
  className,
  label = "LohnLab Zeit",
}: {
  height?: number;
  className?: string;
  /** Accessible name. False when a parent link already names the mark. */
  label?: string | false;
}) {
  const width = Math.round(height * RATIO);
  const named = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  return (
    <span className={[styles.wordmark, className].filter(Boolean).join(" ")} style={{ width, height }} {...named}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.light} src="/brand/wordmark.png" alt="" width={width} height={height} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.dark} src="/brand/wordmark-on-dark.png" alt="" width={width} height={height} />
    </span>
  );
}

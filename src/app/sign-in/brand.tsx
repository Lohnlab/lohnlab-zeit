import { Wordmark } from "@/brand/wordmark";
import styles from "./entry.module.css";

/** The LohnLab Zeit wordmark on sign-in, start and related entry pages. */
export function Brand() {
  return (
    <div className={styles.brand}>
      <Wordmark height={44} />
    </div>
  );
}

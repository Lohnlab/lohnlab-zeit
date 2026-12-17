import { Wordmark } from "@/brand/wordmark";
import styles from "./entry.module.css";

/** The LohnLab Zeit wordmark, at the top left of sign-in and workspace creation. */
export function Brand() {
  return (
    <div className={styles.brand}>
      <Wordmark height={44} />
    </div>
  );
}

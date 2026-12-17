import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/brand/config";
import { modelProvider } from "@/brand/legal";
import { LOHNLAB_PRIVACY_URL } from "@/brand/links";
import { buttonClass } from "@/ui/Button";
import { DemoLink } from "./_public/DemoLink";
import { PublicFrame } from "./_public/PublicFrame";
import { PRODUCT_DESCRIPTION, publicPageMetadata } from "./_public/share";
import styles from "./_public/public.module.css";

const DESCRIPTION = PRODUCT_DESCRIPTION;

export function generateMetadata(): Metadata {
  return publicPageMetadata({ title: brand.name, description: DESCRIPTION, path: "/" });
}

/**
 * The public home page, static. The proxy sends a signed-in person on through /sign-in to their
 * first workspace, or to /start without one (src/proxy.ts).
 */
export default function Home() {
  return (
    <PublicFrame>
      <main className={styles.home}>
        <div className={styles.intro}>
          <h1 className={styles.title}>Zeiterfassung für dein Projektteam</h1>
          <p className={styles.lede}>
            {brand.name} erfasst die Stunden, die dein Team für Kundenprojekte aufwendet, und zeigt, wie sie zu Retainer,
            Festpreis und Vertrag jedes Kunden stehen. Du trittst einem Workspace bei, wenn der Inhaber dich einlädt, oder
            legst nach der Anmeldung mit Google einen neuen Workspace an.
          </p>
        </div>

        <dl className={styles.features} aria-label="Funktionen">
          <div className={styles.feature}>
            <dt>Zeiteinträge und Timer</dt>
            <dd>
              Erfasse Zeit im Wochenkalender, in der Schnellerfassung oder per Timer, jeweils mit Kunde, Projekt und
              Aufgabe.
            </dd>
          </div>
          <div className={styles.feature}>
            <dt>Retainer und Auswertungen</dt>
            <dd>
              Monatliche Stunden und Honorare je Retainer, abgerechnete Beträge sowie Berichte nach Kunde, Projekt, Person und
              Team.
            </dd>
          </div>
          <div className={styles.feature}>
            <dt>Verträge und Hinweise</dt>
            <dd>Vertragsenden und Kündigungsfristen, mit Erinnerungen in der App und per E-Mail.</dd>
          </div>
          <div className={styles.feature}>
            <dt>Google-Kalender-Vorschläge, optional</dt>
            <dd>
              Liest auf Wunsch deine Kalendereinträge, um Zeiteinträge vorzuschlagen. Der Zugriff ist nur lesend, und deine
              Termine siehst nur du.
            </dd>
          </div>
          <div className={styles.feature}>
            <dt>Assistent</dt>
            <dd>
              Beantwortet Fragen zu den Stunden in deinem Workspace und erfasst Zeit aus einem Satz. Deine Frage geht an{" "}
              {modelProvider()}, um die Antwort zu formulieren.
            </dd>
          </div>
        </dl>

        <div className={styles.actions}>
          <Link href="/sign-in" className={`${buttonClass("primary")} ${styles.signIn}`}>
            Anmelden
          </Link>
          <DemoLink className={`${buttonClass("secondary")} ${styles.signIn}`} />
          <a href={LOHNLAB_PRIVACY_URL} className={styles.textLink} target="_blank" rel="noopener noreferrer">
            Datenschutz
          </a>
        </div>
      </main>
    </PublicFrame>
  );
}

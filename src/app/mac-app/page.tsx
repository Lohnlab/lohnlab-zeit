import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/brand/config";
import { publicPageMetadata } from "../_public/share";
import { CompanionShell } from "../_companions/CompanionShell";
import styles from "../_companions/companions.module.css";
import { ActivityReviewShot, MacMenuShot, MacStandShot } from "../_companions/shots";

const PATH = "/mac-app";
const DESCRIPTION =
  "Die Mac-App von LohnLab Zeit sitzt in der Menüleiste, erfasst die Vordergrund-App und schlägt die Zeit später unter Zeit vor.";

export function generateMetadata(): Metadata {
  return publicPageMetadata({
    title: `Mac-App | ${brand.name}`,
    description: DESCRIPTION,
    path: PATH,
  });
}

export default function MacAppPage() {
  return (
    <CompanionShell
      kicker="Mac-App"
      title="Die Menüleiste merkt, woran du am Mac arbeitest"
      lede="Die App läuft oben in der Menüleiste. Sie erfasst, welche App vorne war, und schickt die Segmente an LohnLab Zeit. Unter Zeit entscheidest du, was davon ein Eintrag wird."
      hint="Lädt die notarisierte DMG. Danach die App nach Programme ziehen und wie in der Web-App anmelden."
      action={{ href: "/download/macos", label: "Herunterladen" }}
      hero={<MacMenuShot />}
      closeTitle="Mac-App herunterladen"
      closeText="Die Datei ist eine DMG, kein Eintrag im Mac App Store. Nach dem Kopieren nach Programme meldest du dich mit Microsoft oder E-Mail und Passwort an."
      related={
        <>
          Für Timer und Tabs im Browser gibt es die <Link href="/chrome-erweiterung">Chrome-Erweiterung</Link>.
        </>
      }
    >
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Wofür die Mac-App da ist</h2>
          <p>Sie deckt die Arbeit ab, die nicht im Browser stattfindet, und bleibt dabei in der Menüleiste.</p>
        </div>
        <div className={styles.benefits}>
          <article className={styles.benefit}>
            <h3>Programme im Blick, ohne Extra-Fenster</h3>
            <p>Figma, Outlook, der Finder oder ein anderes Programm: die App schreibt mit, welche App vorne war und wie lange.</p>
            <div className={styles.example}>
              <span className={styles.exampleLabel}>Beispiel</span>
              <p>Du gestaltest eine Stunde in Figma und wechselst danach zu Outlook. Beide Abschnitte erscheinen später als eigene Blöcke.</p>
            </div>
          </article>
          <article className={styles.benefit}>
            <h3>Zwischenstand am Nachmittag</h3>
            <p>In der Menüleiste siehst du die Themen des Tages, bevor du sie in der Web-App einem Projekt zuordnest.</p>
            <div className={styles.example}>
              <span className={styles.exampleLabel}>Beispiel</span>
              <p>Um 16 Uhr öffnest du den Zwischenstand. Dort stehen Website, Angebot und interne Abstimmungen mit Dauer.</p>
            </div>
          </article>
          <article className={styles.benefit}>
            <h3>Übernahme bleibt bei dir</h3>
            <p>Die App schreibt keine fertigen Zeiteinträge. Unter Zeit prüfst du die Vorschläge und übernimmst nur, was zu einem Projekt gehört.</p>
            <div className={styles.example}>
              <span className={styles.exampleLabel}>Beispiel</span>
              <p>Slack und der Kalender bleiben liegen. Figma und das Angebot übernimmst du auf das Kundenprojekt.</p>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>So sieht die Nutzung aus</h2>
          <p>Die Ansichten sind nachgebaut: Menüleiste, Zwischenstand und die Prüfung unter Zeit.</p>
        </div>
        <div className={styles.shots}>
          <article className={styles.shot}>
            <MacStandShot />
            <div className={styles.shotCopy}>
              <h3>Themen statt Rohdaten</h3>
              <p>
                Der Zwischenstand fasst zusammen, woran der Tag hing. Die Zuordnung zu Kunde, Projekt und Aufgabe machst du
                in der Web-App, nicht still in der Menüleiste.
              </p>
            </div>
          </article>
          <article className={`${styles.shot} ${styles.shotFlip}`}>
            <ActivityReviewShot source="mac" />
            <div className={styles.shotCopy}>
              <h3>Unter Zeit als „Aus der Mac-App“</h3>
              <p>
                Dieselbe Prüfung wie bei der Erweiterung: Vorschläge ansehen, mit KI zusammenfassen, übernehmen oder
                verwerfen. Die Mac-App und die Erweiterung können denselben Tag füllen.
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Installation in drei Schritten</h2>
        </div>
        <ol className={styles.steps}>
          <li>DMG herunterladen und öffnen, dann LohnLab Zeit nach Programme ziehen.</li>
          <li>App starten und mit Microsoft oder E-Mail und Passwort anmelden, wie in der Web-App.</li>
          <li>Für Fenstertitel Bedienungshilfen in den Systemeinstellungen freigeben. App-Namen laufen auch ohne dieses Recht.</li>
        </ol>
      </section>

      <section className={styles.privacy}>
        <h2>Was erfasst wird</h2>
        <p>
          Bundle-ID, Anzeigename, Fenstertitel, optional die URL und die Zeiten. Kein Seiteninhalt, keine Screenshots der
          Pixel, kein Keylogging. Den Kalender liest die App nur lokal und nur, wenn du das einschaltest.
        </p>
      </section>
    </CompanionShell>
  );
}

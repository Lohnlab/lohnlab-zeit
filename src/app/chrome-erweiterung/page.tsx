import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/brand/config";
import { chromeExtensionHref, chromeExtensionIsStore } from "@/lib/chrome-extension";
import { publicPageMetadata } from "../_public/share";
import { CompanionShell } from "../_companions/CompanionShell";
import styles from "../_companions/companions.module.css";
import { ActivityReviewShot, ChromeRunningShot, ChromeTimerShot } from "../_companions/shots";

const PATH = "/chrome-erweiterung";
const DESCRIPTION =
  "Die Chrome-Erweiterung von LohnLab Zeit startet den Timer auf der aktuellen Seite und schlägt Browserzeit zur Übernahme vor.";

export function generateMetadata(): Metadata {
  return publicPageMetadata({
    title: `Chrome-Erweiterung | ${brand.name}`,
    description: DESCRIPTION,
    path: PATH,
  });
}

export default function ChromeExtensionPage() {
  const href = chromeExtensionHref();
  const store = chromeExtensionIsStore(href);
  const action = { href, label: "Installieren", external: true };
  const hint = store
    ? "Öffnet den Chrome Web Store. Dieselbe Erweiterung läuft in Chrome und in anderen Chromium-Browsern."
    : "Die Store-Adresse ist in dieser Umgebung noch nicht gesetzt. Der Button öffnet den Ordner der Erweiterung.";

  return (
    <CompanionShell
      kicker="Chrome-Erweiterung"
      title="Timer und Browserzeit, ohne die Seite zu verlassen"
      lede="Die Erweiterung sitzt in der Werkzeugleiste. Du startest den Timer auf der Seite, an der du arbeitest, und siehst später unter Zeit, welche Tabs wie lange offen waren. Nichts wird stillschweigend als Zeiteintrag gebucht."
      hint={hint}
      action={action}
      hero={<ChromeTimerShot />}
      closeTitle="Erweiterung installieren"
      closeText="Nach der Installation meldest du dich einmal mit LohnLab Zeit an. Token und Konto-ID tippst du nicht ab. Danach reicht ein Klick auf das Icon, wenn du auf einer Arbeitsseite bist."
      related={
        <>
          Am Mac erfasst die <Link href="/mac-app">Mac-App</Link> zusätzlich die Programme außerhalb des Browsers.
        </>
      }
    >
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Wofür die Erweiterung da ist</h2>
          <p>Drei Dinge, die im Alltag Zeit sparen, ohne die Web-App extra zu öffnen.</p>
        </div>
        <div className={styles.benefits}>
          <article className={styles.benefit}>
            <h3>Timer auf der aktuellen Seite</h3>
            <p>Domain und Titel stehen schon im Popup. Projekt, Aufgabe und Notiz wählst du dort, dann startet die Uhr.</p>
            <div className={styles.example}>
              <span className={styles.exampleLabel}>Beispiel</span>
              <p>Du überarbeitest ein Angebot in Google Docs. Ein Klick auf das Icon, Start, und der Timer läuft weiter, während du schreibst.</p>
            </div>
          </article>
          <article className={styles.benefit}>
            <h3>Domain-Regeln merken</h3>
            <p>Eine Zuordnung von Hostname zu Projekt bleibt in diesem Browser. Beim nächsten Besuch ist das Projekt vorausgewählt.</p>
            <div className={styles.example}>
              <span className={styles.exampleLabel}>Beispiel</span>
              <p>docs.google.com gehört zu „Angebot schreiben“. Du speicherst die Regel einmal und musst sie nicht jedes Mal neu setzen.</p>
            </div>
          </article>
          <article className={styles.benefit}>
            <h3>Vorschläge statt Nachtragen</h3>
            <p>Im Hintergrund merkt sich die Erweiterung den aktiven Tab, Idle und Fokus. Unter Zeit entscheidest du, was davon ein Eintrag wird.</p>
            <div className={styles.example}>
              <span className={styles.exampleLabel}>Beispiel</span>
              <p>Am Nachmittag öffnest du Zeit. Die Blöcke stehen unter „Aus dem Browser“. Übernehmen, anpassen oder verwerfen.</p>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>So sieht die Nutzung aus</h2>
          <p>Die Ansichten sind nachgebaut, damit du Timer, laufende Zeit und die spätere Übernahme erkennst.</p>
        </div>
        <div className={styles.shots}>
          <article className={styles.shot}>
            <ChromeRunningShot />
            <div className={styles.shotCopy}>
              <h3>Laufender Timer bleibt sichtbar</h3>
              <p>
                Solange die Uhr läuft, zeigt das Popup die Dauer und das Projekt. In der Werkzeugleiste steht dieselbe Zeit.
                Stoppen beendet nur den Timer. Die Erfassung der Tabs kann parallel weiterlaufen.
              </p>
            </div>
          </article>
          <article className={`${styles.shot} ${styles.shotFlip}`}>
            <ActivityReviewShot source="browser" />
            <div className={styles.shotCopy}>
              <h3>Abends in der Web-App prüfen</h3>
              <p>
                Unter Zeit erscheint der Block „Aus dem Browser“. Du übernimmst passende Vorschläge, fasst längere Strecken
                mit KI zusammen oder lässt Einträge weg, die keine Projektzeit waren.
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.privacy}>
        <h2>Was erfasst wird</h2>
        <p>
          Nur URL, Seitentitel und Zeiten des aktiven Tabs. Kein Seiteninhalt, keine Screenshots der Seite, kein
          Keylogging. Pause in der Erweiterung stoppt die Erfassung, nicht einen laufenden Timer.
        </p>
      </section>
    </CompanionShell>
  );
}

import type { ReactNode } from "react";
import styles from "./companions.module.css";

function Mark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={styles.mark} src="/brand/icon.png" alt="" width={22} height={22} />
  );
}

function Shot({
  caption,
  children,
}: {
  caption: string;
  children: ReactNode;
}) {
  return (
    <figure className={styles.figure}>
      <div className={styles.frame} aria-hidden="true">
        {children}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** Recreated Chrome window with the LohnLab Zeit popup open on a work page. */
export function ChromeTimerShot() {
  return (
    <Shot caption="Nachbau: Chrome mit offener Erweiterung. Domain, Seitentitel und Timer stehen im Popup.">
      <div className={styles.browserBar}>
        <span className={styles.dots}>
          <span />
          <span />
          <span />
        </span>
        <span className={styles.url}>docs.google.com/document/angebot-q1</span>
      </div>
      <div className={styles.browserBody}>
        <div className={styles.pageGhost}>
          <strong>Angebot Q1</strong>
          <p />
          <p className={styles.lineShort} />
          <p />
          <p className={styles.lineShort} />
        </div>
        <div className={styles.popup}>
          <div className={styles.popupHead}>
            <Mark />
            <div>
              <strong>LohnLab Zeit</strong>
              <span className={styles.muted}>Timer</span>
            </div>
          </div>
          <div className={styles.status}>
            <span className={styles.dot} />
            Erfasst
          </div>
          <div className={styles.context}>
            <strong>docs.google.com</strong>
            <span className={styles.muted}>Angebot Q1, Überarbeitung nach Kundentermin</span>
            <span>seit 12 Min</span>
          </div>
          <div className={styles.field}>
            <span>Projekt</span>
            <div className={styles.control}>Nordlicht, Website</div>
          </div>
          <div className={styles.field}>
            <span>Aufgabe</span>
            <div className={styles.control}>Angebot schreiben</div>
          </div>
          <div className={styles.row}>
            <span className={styles.fakeBtn}>Regel speichern</span>
            <span className={styles.fakePrimary}>Start</span>
          </div>
        </div>
      </div>
    </Shot>
  );
}

/** Recreated running timer in the extension popup. */
export function ChromeRunningShot() {
  return (
    <Shot caption="Nachbau: laufender Timer in der Erweiterung, mit Badge-Zeit in der Werkzeugleiste.">
      <div className={styles.browserBar}>
        <span className={styles.dots}>
          <span />
          <span />
          <span />
        </span>
        <span className={styles.url}>portal.example/tickets/1842</span>
      </div>
      <div className={styles.browserBody}>
        <div className={styles.pageGhost}>
          <strong>Ticket 1842</strong>
          <p />
          <p className={styles.lineShort} />
          <p />
        </div>
        <div className={styles.popup}>
          <div className={styles.popupHead}>
            <Mark />
            <div>
              <strong>LohnLab Zeit</strong>
              <span className={styles.muted}>Timer läuft</span>
            </div>
          </div>
          <div className={styles.elapsed}>0:47</div>
          <div className={styles.muted}>Nordlicht, Website, Angebot schreiben</div>
          <span className={styles.fakeDanger}>Stoppen</span>
          <div className={styles.muted}>Heute im Browser</div>
          <ul className={styles.timeline}>
            <li>
              <span>09:10</span>
              <span>docs.google.com</span>
              <span>38 Min</span>
            </li>
            <li>
              <span>10:02</span>
              <span>portal.example</span>
              <span>47 Min</span>
            </li>
          </ul>
        </div>
      </div>
    </Shot>
  );
}

/** Recreated time screen review block for browser or Mac activity. */
export function ActivityReviewShot({ source }: { source: "browser" | "mac" }) {
  const title = source === "mac" ? "Aus der Mac-App" : "Aus dem Browser";
  const rows =
    source === "mac"
      ? [
          { title: "Figma, Startseite", meta: "Nordlicht, Website, Gestaltung", time: "09:10 bis 10:05" },
          { title: "Outlook, Angebot Q1", meta: "Nordlicht, Website, Abstimmung", time: "10:12 bis 10:40" },
          { title: "Safari, portal.example", meta: "Noch ohne Projekt", time: "11:00 bis 11:28" },
        ]
      : [
          { title: "Angebot Q1, Google Docs", meta: "Nordlicht, Website, Angebot schreiben", time: "09:10 bis 09:48" },
          { title: "Ticket 1842", meta: "Nordlicht, Website, Support", time: "10:02 bis 10:49" },
          { title: "Kalender, Wochenplanung", meta: "Noch ohne Projekt", time: "11:05 bis 11:22" },
        ];
  return (
    <Shot caption={`Nachbau: Block „${title}“ unter Zeit, mit Vorschlägen zum Übernehmen.`}>
      <div className={styles.browserBar}>
        <span className={styles.dots}>
          <span />
          <span />
          <span />
        </span>
        <span className={styles.url}>zeit.lohnlab.de/w/…/time</span>
      </div>
      <div className={styles.review}>
        <div className={styles.reviewHead}>
          <div className={styles.reviewTitle}>
            <span>{title}</span>
            <span className={styles.muted}>3 Segmente, 2:14 heute</span>
          </div>
          <div className={styles.reviewActions}>
            <span className={styles.fakeBtn}>Mit KI zusammenfassen</span>
            <span className={styles.fakePrimary}>Empfohlene</span>
          </div>
        </div>
        {rows.map((row) => (
          <div className={styles.reviewRow} key={row.title}>
            <span className={styles.marker} />
            <div>
              <div>
                {row.title} {row.meta.includes("Nordlicht") ? <span className={styles.pill}>KI</span> : null}
              </div>
              <div className={styles.muted}>
                {row.meta}, {row.time}
              </div>
            </div>
            <span className={styles.fakeBtn}>Übernehmen</span>
          </div>
        ))}
      </div>
    </Shot>
  );
}

/** Recreated Mac menu bar with the LohnLab Zeit popover. */
export function MacMenuShot() {
  return (
    <Shot caption="Nachbau: Menüleiste mit geöffnetem LohnLab Zeit. Status, Tageswerte und die aktuelle App.">
      <div className={styles.macStage}>
        <div className={styles.menuBar}>
          <span>Mo 14:32</span>
          <span className={styles.menuIcon}>
            <Mark />
            Zeit
          </span>
        </div>
        <div className={styles.macPop}>
          <div className={styles.macHead}>
            <Mark />
            <div>
              <strong>LohnLab Zeit</strong>
              <span className={styles.muted}>Erfasst</span>
            </div>
          </div>
          <div className={styles.metrics}>
            <div className={styles.metric}>
              <span className={styles.muted}>Heute</span>
              <strong>186 Min</strong>
            </div>
            <div className={styles.metric}>
              <span className={styles.muted}>Einträge</span>
              <strong>14</strong>
            </div>
            <div className={styles.metric}>
              <span className={styles.muted}>Warteschlange</span>
              <strong>0</strong>
            </div>
          </div>
          <div className={styles.nowCard}>
            <span className={styles.muted}>Jetzt</span>
            <strong>Figma</strong>
            <span>Startseite, Desktop</span>
            <span className={styles.muted}>seit 18 Min</span>
          </div>
          <div className={styles.todayItem}>
            <span className={styles.muted}>Heute</span>
            <span>Figma, 52 Min</span>
            <span>Outlook, 31 Min</span>
            <span>Safari, 24 Min</span>
          </div>
        </div>
      </div>
    </Shot>
  );
}

/** Recreated Zwischenstand from the Mac app. */
export function MacStandShot() {
  return (
    <Shot caption="Nachbau: Zwischenstand in der Mac-App. Themen des Tages, bevor du sie in der Web-App zuordnest.">
      <div className={styles.macStage}>
        <div className={styles.menuBar}>
          <span>Mo 16:05</span>
          <span className={styles.menuIcon}>
            <Mark />
            Zeit
          </span>
        </div>
        <div className={styles.macPop}>
          <div className={styles.macHead}>
            <Mark />
            <div>
              <strong>Zwischenstand</strong>
              <span className={styles.muted}>Heute, Themen aus deiner Aktivität</span>
            </div>
          </div>
          <div className={styles.todayItem}>
            <strong>Website Nordlicht</strong>
            <span className={styles.muted}>Figma und Safari, 1:24</span>
          </div>
          <div className={styles.todayItem}>
            <strong>Angebot Q1</strong>
            <span className={styles.muted}>Outlook und Docs, 0:51</span>
          </div>
          <div className={styles.todayItem}>
            <strong>Intern, noch offen</strong>
            <span className={styles.muted}>Slack und Kalender, 0:33</span>
          </div>
          <span className={styles.fakePrimary}>In der Web-App zuordnen</span>
        </div>
      </div>
    </Shot>
  );
}

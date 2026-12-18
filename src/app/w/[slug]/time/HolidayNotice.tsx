import { holidaysForNotice } from "@/domain/holidays";
import styles from "./time.module.css";

function when(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("de-DE", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/** The holidays in the days on screen, or the next one, so every calendar shows them at the top. */
export function HolidayNotice({ holidays, visible }: { holidays: Record<string, string>; visible: readonly string[] }) {
  const notice = holidaysForNotice(holidays, visible);
  if (!notice) return null;
  return (
    <p className={styles.holidayInfo}>
      <span className={styles.holidayInfoLabel}>{notice.next ? "Nächster Feiertag" : "Feiertage"}</span>
      <span>
        {notice.items.map((item, index) => (
          <span key={item.date}>
            {index > 0 ? " · " : ""}
            {item.name}, {when(item.date)}
          </span>
        ))}
      </span>
    </p>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useI18n, useT } from "@/i18n/client/i18n-provider";
import { fetchLocaleMessages } from "@/i18n/client/fetch-locale-messages";
import { fetchJobProgress, prepareLocale } from "@/i18n/client/prepare-locale";
import { saveLocalePreference } from "@/i18n/client/save-locale-preference";
import { formatMessage } from "@/i18n/format-message";
import { GERMAN_MESSAGES } from "@/i18n/catalog";
import { createTranslator } from "@/i18n/translate-with";
import { SOURCE_LOCALE, type LocaleInfo } from "@/i18n/types";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input } from "@/ui/Field";
import { useToast } from "@/ui/Toast";
import styles from "./LanguageSettings.module.css";

const POLL_MS = 700;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Flow =
  | { phase: "idle" }
  | { phase: "confirm"; target: LocaleInfo }
  | { phase: "busy"; target: LocaleInfo; progress: number; label: string }
  | { phase: "failed"; target: LocaleInfo };

function displayName(info: LocaleInfo): string {
  try {
    return new Intl.DisplayNames(["de"], { type: "language" }).of(info.code) ?? info.germanName;
  } catch {
    return info.germanName;
  }
}

export function LanguageSettings() {
  const t = useT();
  const toast = useToast();
  const params = useParams<{ slug?: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : undefined;
  const { locale, locales, applyLocale, resetToSourceLocale, switchToLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestText, setRequestText] = useState("");
  const [requestDone, setRequestDone] = useState(false);
  const [flow, setFlow] = useState<Flow>({ phase: "idle" });
  const runId = useRef(0);

  const currentName = locale.code === SOURCE_LOCALE ? "Deutsch" : locale.nativeName;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = locales;
    if (!q) return list;
    return list.filter(
      (l) =>
        l.nativeName.toLowerCase().includes(q) ||
        l.germanName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [locales, query]);

  const ready = filtered.filter((l) => l.status === "ready");
  const pending = filtered.filter((l) => l.status !== "ready");

  const finishSwitch = useCallback(
    async (target: LocaleInfo, previousCode: string) => {
      const loaded = await fetchLocaleMessages(target.code);
      applyLocale(loaded.locale, loaded.messages);
      const saved = await saveLocalePreference(target.code, slug);
      const translate = createTranslator(loaded.messages);
      toast.show({
        message: translate("language.switchedToast", { language: displayName(target) }),
        action: {
          label: translate("common.undo"),
          onClick: () => {
            void (previousCode === SOURCE_LOCALE
              ? Promise.resolve(resetToSourceLocale())
              : switchToLocale(
                  locales.find((l) => l.code === previousCode) ?? {
                    code: previousCode,
                    nativeName: previousCode,
                    germanName: previousCode,
                    flagCountry: "",
                    rtl: false,
                    status: "ready",
                  },
                )
            ).then(() => saveLocalePreference(previousCode, slug));
          },
        },
      });
      if (!saved) toast.show({ message: t("language.saveFailedToast"), tone: "error" });
      setFlow({ phase: "idle" });
      setOpen(false);
    },
    [applyLocale, locales, resetToSourceLocale, slug, switchToLocale, t, toast],
  );

  const runPrepare = useCallback(
    async (target: LocaleInfo) => {
      const id = (runId.current += 1);
      const previous = locale.code;
      setFlow({
        phase: "busy",
        target,
        progress: 5,
        label: formatMessage(GERMAN_MESSAGES["language.switchingBody"] ?? "", {}),
      });
      try {
        const prepared = await prepareLocale(target.code);
        if (runId.current !== id) return;
        if (prepared.ready) {
          setFlow({ phase: "busy", target, progress: 100, label: t("language.switchingDone", { language: displayName(target) }) });
          await sleep(400);
          await finishSwitch(target, previous);
          return;
        }
        if (!prepared.jobId) throw new Error("Kein Job");
        for (;;) {
          if (runId.current !== id) return;
          const progress = await fetchJobProgress(prepared.jobId);
          const pct =
            progress.totalChunks > 0
              ? Math.min(99, Math.round((progress.doneChunks / progress.totalChunks) * 100))
              : 20;
          setFlow({
            phase: "busy",
            target,
            progress: pct,
            label: t("translating.title", { language: displayName(target) }),
          });
          if (progress.status === "failed") throw new Error("failed");
          if (progress.status === "done") {
            await fetch(`/api/i18n/jobs/${encodeURIComponent(prepared.jobId)}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ locale: target.code }),
            });
            await finishSwitch(target, previous);
            return;
          }
          await sleep(POLL_MS);
        }
      } catch (error) {
        console.warn("[i18n] Wechsel fehlgeschlagen:", error);
        if (runId.current === id) {
          setFlow({ phase: "failed", target });
          toast.show({ message: t("language.failedToast"), tone: "error" });
        }
      }
    },
    [finishSwitch, locale.code, t, toast],
  );

  const select = (target: LocaleInfo | "de") => {
    if (target === "de" || target.code === SOURCE_LOCALE) {
      resetToSourceLocale();
      void saveLocalePreference(SOURCE_LOCALE, slug);
      toast.show({ message: t("language.switchedBackToast") });
      setOpen(false);
      return;
    }
    if (target.status === "ready") {
      void (async () => {
        const previous = locale.code;
        await switchToLocale(target);
        await saveLocalePreference(target.code, slug);
        toast.show({
          message: t("language.switchedToast", { language: displayName(target) }),
        });
        setOpen(false);
        void previous;
      })();
      return;
    }
    setFlow({ phase: "confirm", target });
  };

  useEffect(() => () => void (runId.current += 1), []);

  return (
    <section className={styles.card}>
      <h2 className={styles.title}>{t("language.cardTitle")}</h2>
      <button type="button" className={styles.row} onClick={() => setOpen(true)}>
        <span className={styles.flag} aria-hidden>
          {locale.code === SOURCE_LOCALE ? "DE" : locale.code.toUpperCase()}
        </span>
        <span className={styles.name} lang={locale.code}>
          {currentName}
        </span>
        <span className={styles.change}>{t("language.change")}</span>
      </button>
      {locale.code !== SOURCE_LOCALE ? <p className={styles.note}>{t("language.note")}</p> : null}

      <Dialog open={open} onClose={() => setOpen(false)} title={t("language.sheetTitle")} width="sm">
        <Field label={t("language.searchPlaceholder")}>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("language.searchPlaceholder")} />
        </Field>
        <button type="button" className={styles.option} onClick={() => select("de")}>
          <span className={styles.flag}>DE</span>
          <span>Deutsch</span>
          {locale.code === SOURCE_LOCALE ? <span className={styles.badge}>{t("language.alreadyTranslated")}</span> : null}
        </button>
        {ready.length > 0 ? (
          <div className={styles.group}>
            <div className={styles.groupTitle}>{t("language.alreadyTranslated")}</div>
            {ready.map((l) => (
              <button key={l.code} type="button" className={styles.option} onClick={() => select(l)}>
                <span className={styles.flag}>{l.code.toUpperCase()}</span>
                <span lang={l.code}>{l.nativeName}</span>
              </button>
            ))}
          </div>
        ) : null}
        {pending.length > 0 ? (
          <div className={styles.group}>
            <div className={styles.groupTitle}>{t("language.requestable")}</div>
            <p className={styles.hint}>{t("language.requestableHint")}</p>
            {pending.map((l) => (
              <button key={l.code} type="button" className={styles.option} onClick={() => select(l)}>
                <span className={styles.flag}>{l.code.toUpperCase()}</span>
                <span lang={l.code}>{l.nativeName}</span>
                <span className={styles.badge}>{t("language.onRequest")}</span>
              </button>
            ))}
          </div>
        ) : null}
        {filtered.length === 0 ? <p className={styles.hint}>{t("language.noResults")}</p> : null}
        <button type="button" className={styles.requestLink} onClick={() => { setRequestOpen(true); setRequestDone(false); }}>
          {t("language.requestLanguage")}
        </button>
      </Dialog>

      <Dialog
        open={flow.phase === "confirm"}
        onClose={() => setFlow({ phase: "idle" })}
        title={flow.phase === "confirm" ? t("language.confirmTitle", { language: displayName(flow.target) }) : ""}
        description={flow.phase === "confirm" ? t("language.confirmBody", { language: displayName(flow.target) }) : undefined}
        footer={
          flow.phase === "confirm" ? (
            <>
              <Button variant="quiet" onClick={() => setFlow({ phase: "idle" })}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void runPrepare(flow.target)}>{t("language.confirmAction")}</Button>
            </>
          ) : null
        }
      >
        {flow.phase === "confirm" ? <p className={styles.hint}>{t("language.confirmInfo")}</p> : null}
      </Dialog>

      <Dialog
        open={flow.phase === "busy" || flow.phase === "failed"}
        onClose={() => {
          if (flow.phase === "failed") setFlow({ phase: "idle" });
        }}
        title={
          flow.phase === "busy"
            ? t("translating.title", { language: displayName(flow.target) })
            : flow.phase === "failed"
              ? t("translating.failedTitle")
              : ""
        }
        footer={
          flow.phase === "failed" ? (
            <Button
              onClick={() => {
                resetToSourceLocale();
                setFlow({ phase: "idle" });
              }}
            >
              {t("translating.failedAction")}
            </Button>
          ) : null
        }
      >
        {flow.phase === "busy" ? (
          <div className={styles.progressWrap}>
            <div className={styles.progressBar} style={{ width: `${flow.progress}%` }} />
            <p className={styles.hint}>{flow.label}</p>
          </div>
        ) : null}
        {flow.phase === "failed" ? <p className={styles.hint}>{t("translating.failedBody")}</p> : null}
      </Dialog>

      <Dialog
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title={requestDone ? t("language.requestSuccessTitle") : t("language.requestSheetTitle")}
        footer={
          requestDone ? (
            <Button onClick={() => setRequestOpen(false)}>{t("language.requestSuccessClose")}</Button>
          ) : (
            <>
              <Button variant="quiet" onClick={() => setRequestOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                onClick={() => {
                  void fetch("/api/i18n/request", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ language: requestText }),
                  }).then(async (res) => {
                    if (!res.ok) {
                      toast.show({ message: t("language.requestFailed"), tone: "error" });
                      return;
                    }
                    setRequestDone(true);
                    setRequestText("");
                  });
                }}
                disabled={requestText.trim().length < 2}
              >
                {t("language.requestSend")}
              </Button>
            </>
          )
        }
      >
        {requestDone ? (
          <p className={styles.hint}>{t("language.requestSuccessBody")}</p>
        ) : (
          <Field label={t("language.requestPlaceholder")}>
            <Input value={requestText} onChange={(e) => setRequestText(e.target.value)} placeholder={t("language.requestPlaceholder")} />
          </Field>
        )}
      </Dialog>
    </section>
  );
}

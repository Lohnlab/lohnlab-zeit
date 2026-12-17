import Link from "next/link";
import type { ReactNode } from "react";
import { LOHNLAB_IMPRINT_URL, LOHNLAB_PRIVACY_URL } from "@/brand/links";
import { SourceCodeLink } from "@/brand/source";
import { Wordmark } from "@/brand/wordmark";
import { DemoLink } from "./DemoLink";
import styles from "./public.module.css";

/** The LohnLab Zeit wordmark, linking to the public home page. */
export function BrandLink() {
  return (
    <Link href="/" className={styles.brand}>
      <Wordmark height={40} />
    </Link>
  );
}

/** Datenschutz, Impressum and the MIT source, for public pages and sign-in. With docs, Docs first. */
export function LegalLinks({ className, docs = false }: { className?: string; docs?: boolean }) {
  return (
    <nav aria-label={docs ? "Docs und Rechtliches" : "Rechtliches"} className={[styles.legalLinks, className ?? ""].filter(Boolean).join(" ")}>
      {docs ? <Link href="/docs">Dokumentation</Link> : null}
      <a href={LOHNLAB_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
        Datenschutz
      </a>
      <a href={LOHNLAB_IMPRINT_URL} target="_blank" rel="noopener noreferrer">
        Impressum
      </a>
      <SourceCodeLink />
    </nav>
  );
}

/** The frame of the home, privacy and terms pages: name at the top, links at the foot. */
export function PublicFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? styles.page : `${styles.page} ${styles.ground}`}>
      <header className={styles.header}>
        <BrandLink />
        {/* The home page has its own Sign in button. */}
        {wide ? (
          <span className={styles.headerLinks}>
            <DemoLink className={styles.headerLink} />
            <Link href="/sign-in" className={styles.headerLink}>
              Anmelden
            </Link>
          </span>
        ) : null}
      </header>
      {children}
      <footer className={styles.footer}>
        <LegalLinks />
      </footer>
    </div>
  );
}

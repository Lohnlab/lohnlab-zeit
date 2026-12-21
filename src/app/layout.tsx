import type { Metadata, Viewport } from "next";
import { Host_Grotesk, Inter } from "next/font/google";
import Script from "next/script";
import { brand, DEFAULT_BRAND } from "@/brand/config";
import { appOrigin } from "@/brand/legal";
import { I18nProvider } from "@/i18n/client/i18n-provider";
import { LOCALE_INIT_SCRIPT } from "@/i18n/locale-init-script";
import { COLOR_MODE_BOOTSTRAP_SCRIPT } from "@/ui/color-mode";
import { ColorModeProvider } from "@/ui/ColorModeProvider";
import { PRODUCT_DESCRIPTION, shareDefaults } from "./_public/share";
import "@/ui/tokens.css";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const hostGrotesk = Host_Grotesk({
  variable: "--font-host-grotesk",
  subsets: ["latin"],
  weight: ["500"],
});

const origin = appOrigin();
const defaults = shareDefaults();
const DESCRIPTION = PRODUCT_DESCRIPTION;

export const metadata: Metadata = {
  // Absolute URLs for canonical links and preview images. Without a configured origin (APP_URL or
  // the Vercel production domain) there is none: pages send no canonical URL, and Next.js writes
  // preview image URLs against its own fallback address (src/app/_public/share.ts).
  ...(origin ? { metadataBase: new URL(origin) } : {}),
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: DESCRIPTION,
  applicationName: brand.name,
  icons: {
    icon:
      brand.iconUrl === DEFAULT_BRAND.iconUrl
        ? [
            { url: "/brand/icon.svg", type: "image/svg+xml" },
            { url: brand.iconUrl, type: "image/png", sizes: "512x512" },
          ]
        : brand.iconUrl,
    apple: brand.appleIconUrl,
  },
  // The preview of any page that sets none of its own. The image is src/app/opengraph-image.tsx.
  openGraph: { ...defaults.openGraph, title: brand.name, description: DESCRIPTION, ...(origin ? { url: `${origin}/` } : {}) },
  twitter: { ...defaults.twitter, title: brand.name, description: DESCRIPTION },
  // Only the public pages are indexed; each of them overrides this.
  robots: { index: false, follow: false },
};

// Cool canvas light, pure black dark (src/ui/tokens.css), for the browser's own chrome.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de" className={`${inter.variable} ${hostGrotesk.variable}`} suppressHydrationWarning>
      <body>
        <Script
          id="color-mode"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: COLOR_MODE_BOOTSTRAP_SCRIPT }}
        />
        <Script id="locale-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: LOCALE_INIT_SCRIPT }} />
        <ColorModeProvider>
          <I18nProvider>{children}</I18nProvider>
        </ColorModeProvider>
      </body>
    </html>
  );
}

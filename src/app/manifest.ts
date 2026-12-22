import type { MetadataRoute } from "next";
import { brand, DEFAULT_BRAND } from "@/brand/config";
import { PRODUCT_DESCRIPTION } from "./_public/share";

/** The type of an icon from its address, for the manifest; undefined when the extension is unknown. */
function iconType(src: string): string | undefined {
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(src)?.[1]?.toLowerCase();
  return ext === "png" ? "image/png" : ext === "svg" ? "image/svg+xml" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : undefined;
}

/**
 * The web app manifest: the product name, icons and colors a browser uses when the app is installed
 * or saved to a home screen. The icons are the brand's (src/brand/config.ts): the tab icon and the
 * home screen icon.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brand.name,
    short_name: brand.name,
    description: PRODUCT_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#f8fafc",
    icons: [
      // The default mark is public/brand/icon.png, 512 x 512. The Apple icon is 180 x 180. A configured one has no known size.
      { src: brand.iconUrl, ...(brand.iconUrl === DEFAULT_BRAND.iconUrl ? { sizes: "512x512" } : {}), type: iconType(brand.iconUrl), purpose: "any" },
      { src: brand.appleIconUrl, ...(brand.appleIconUrl === DEFAULT_BRAND.appleIconUrl ? { sizes: "180x180" } : {}), type: iconType(brand.appleIconUrl), purpose: "any" },
    ],
  };
}

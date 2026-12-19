/**
 * The official HubSpot sprocket, the same file Cockpit uses at /assets/hubspot-icon.png.
 * Decorative unless a label is given.
 */
export function HubSpotMark({ size = 16, label }: { size?: number; label?: string }) {
  return (
    <img
      src="/assets/hubspot-icon.png"
      alt={label ?? ""}
      width={size}
      height={size}
      decoding="async"
      style={{ flex: "none", display: "inline-block", verticalAlign: "middle", objectFit: "contain" }}
    />
  );
}

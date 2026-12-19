import { Blocks, Bot, CodeXml, MessageCircle, Plug, Sparkles, SquareTerminal, type LucideIcon } from "lucide-react";
import { MCP_WERKZEUGE, type McpWerkzeugId } from "./werkzeuge";
import styles from "./WerkzeugLogo.module.css";

const ERSATZ: Record<McpWerkzeugId, LucideIcon> = {
  claude: Bot,
  chatgpt: MessageCircle,
  gemini: Sparkles,
  langdock: Blocks,
  cursor: CodeXml,
  code: SquareTerminal,
  muse: Sparkles,
  other: Plug,
};

const GROESSEN = {
  sm: { box: styles.sm, logo: 20 },
  md: { box: styles.md, logo: 22 },
  lg: { box: styles.lg, logo: 24 },
} as const;

/** Logo des Werkzeugs in einer Kachel, ohne Logo ein Lucide-Icon. */
export function WerkzeugLogo({
  werkzeug,
  groesse = "md",
  className,
}: {
  werkzeug: McpWerkzeugId;
  groesse?: keyof typeof GROESSEN;
  className?: string;
}) {
  const eintrag = MCP_WERKZEUGE[werkzeug];
  const Icon = ERSATZ[werkzeug];
  const { box, logo } = GROESSEN[groesse];
  return (
    <span className={[styles.kachel, box, className].filter(Boolean).join(" ")}>
      {eintrag.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- feste Logogröße, Dateien liegen unter public
        <img
          src={eintrag.logo}
          alt=""
          width={logo}
          height={logo}
          className={[styles.logo, eintrag.weissImDarkMode ? styles.weissImDark : ""].filter(Boolean).join(" ")}
        />
      ) : (
        <Icon className={styles.icon} aria-hidden />
      )}
    </span>
  );
}

/**
 * The guides the app links to, by the screen they are about. Kept apart from the guide text so a
 * link in the app does not load the guides. help.test.ts checks each entry against GUIDES.
 */
export const HELP_LINKS = {
  harvest: { href: "/help/move-from-harvest", title: "Von Harvest wechseln" },
  setUp: { href: "/help/set-up", title: "Zeiterfassung einrichten" },
  team: { href: "/help/add-your-team", title: "Team hinzufügen" },
  invoices: { href: "/help/send-an-invoice", title: "Rechnung senden" },
  estimates: { href: "/help/send-an-estimate", title: "Angebot senden" },
  expenses: { href: "/help/track-expenses", title: "Ausgaben erfassen" },
} as const;

export type HelpTopic = keyof typeof HELP_LINKS;

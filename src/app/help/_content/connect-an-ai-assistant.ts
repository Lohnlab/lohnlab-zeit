import type { Guide } from "./types";

export const connectAnAiAssistant: Guide = {
  slug: "connect-an-ai-assistant",
  title: "Connect an AI assistant",
  description: "Connect Claude, Claude Code, Cursor or VS Code so the assistant can read your hours and log time for you, for one person or a whole Claude organization.",
  lead: "At the end of this guide your AI assistant answers questions about your time, such as the hours and notes for a client last month, and logs time when you ask. It takes about two minutes.",
  before: [
    "An assistant that supports remote MCP servers: Claude Code, the Claude desktop app, Cursor, VS Code or another.",
    "Each person connects their own assistant. The connection acts as you and reads and changes only what you can in the app.",
  ],
  sections: [
    {
      id: "connect",
      title: "Create the connection",
      steps: [
        { do: "Open **Settings** in the left menu, then **Connect an AI assistant**." },
        { do: "Choose your assistant in **Assistant**.", see: "For **Claude (connector with sign-in)** the screen lists the steps and no token is made: follow the next section. The steps here are for the others." },
        {
          do: "Choose what it may do in **Access**.",
          see: "**Read only** reads time, projects, clients and reports. **Read, and log time** also creates, changes and deletes time entries and runs timers.",
        },
        { do: "Press **Create connection**.", see: "A dialog shows a command or a settings block with a new token in it." },
        { do: "Copy it and follow the line above it: run the command, or paste the settings into the file it names.", see: "The token is shown once. If you lose it, create another connection." },
      ],
      after: ["Note: Owners, Admins and Managers also see **Read and change everything I can**, which lets the assistant create and change projects, tasks and clients, manage retainers, contracts, month locks and billing amounts where their role allows it, and for Owners and Admins people, rates and teams."],
    },
    {
      id: "sign-in",
      title: "Connect Claude with sign-in",
      before: ["Claude on the web, the Claude desktop app and Cowork connect with the server address alone. You sign in to the time tracker and no token is copied."],
      steps: [
        { do: "On the **Connect an AI assistant** screen choose **Claude (connector with sign-in)** in **Assistant** and copy the server address." },
        { do: "In Claude, open **Customize**, then **Connectors**. Click **+ Add**, then **Add custom connector**." },
        { do: "Paste the server address and click **Continue**." },
        { do: "Under **Sign-in method** choose **OAuth**, then **Automatic registration (DCR)**. Click **Add**." },
        { do: "Click **Connect**.", see: "The time tracker opens. Sign in if it asks, choose the workspace and the access, then press **Allow**. You go back to Claude, and the connection is listed under **Connections**." },
      ],
    },
    {
      id: "organization",
      title: "Add it for a whole Claude organization",
      before: ["On a Claude Team or Enterprise plan an owner adds the connector once. Each person still connects their own, so each connection has that person's access and nobody gets access they do not have in the app."],
      steps: [
        { do: "The owner opens **Organization settings**, then **Connectors**, and clicks **Add**." },
        { do: "Hover over **Custom**, select **Web**, paste the server address and click **Continue**." },
        { do: "Choose **OAuth**, then **Automatic registration (DCR)**, and click **Add**." },
        { do: "Each person opens **Connectors** in Claude and clicks **Connect** on it.", see: "The time tracker opens for them to sign in and press **Allow**." },
      ],
    },
    {
      id: "ask",
      title: "Ask the assistant",
      before: ["Restart the assistant, then ask in your own words. For example:"],
      terms: [
        { term: "Hours with notes", text: "\"List the hours and notes logged for Example Client in November.\"" },
        { term: "Log time", text: "\"Log 1.5 hours today on the Example Client retainer, task Reporting, note: monthly report.\"" },
        { term: "Budgets", text: "\"Show the projects that are over their budget this month.\"" },
      ],
    },
    {
      id: "disconnect",
      title: "Disconnect an assistant",
      steps: [
        { do: "Open **Settings**, then **Connect an AI assistant**.", see: "**Connections** lists each connection with its access and when it was last used." },
        { do: "Press the delete button on the connection's row, then **Disconnect**.", see: "The assistant is refused from then on." },
      ],
    },
  ],
  trouble: [
    { problem: "The assistant says it is not authorized.", fix: "The token was copied in part, or the connection was disconnected. Create a new connection and paste the new command or settings." },
    { problem: "The assistant says it cannot log time.", fix: "The connection is read only. Create a connection with **Read, and log time**." },
    { problem: "The assistant cannot see a client or a project.", fix: "A connection sees what you see in the app. Ask an Owner or Admin for access to the project." },
    { problem: "Your assistant only connects with a sign-in page and takes no header.", fix: "It cannot connect yet: this server takes a token in a header. Use one of the assistants in the list." },
  ],
};

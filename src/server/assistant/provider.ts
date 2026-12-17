import "server-only";
import { createAnthropic, type AnthropicProvider } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";
import { AGENT_MODEL, ROUTER_MODEL } from "./models";

const LANGDOCK_ANTHROPIC = "https://api.langdock.com/anthropic/eu/v1";
const LANGDOCK_AGENT = "claude-sonnet-5-5";
const LANGDOCK_ROUTER = "claude-haiku-5-5";

/**
 * Sonnet 5.5 on Langdock rejects a forced tool_choice and a temperature.
 * The AI SDK sets both for tool loops, so those fields are rewritten before the request leaves.
 */
function langdockFetch(modelId: string): typeof fetch | undefined {
  const soften = /^claude-sonnet-(5-[5-9]|[6-9])/.test(modelId);
  if (!soften) return undefined;
  return async (input, init) => {
    if (typeof init?.body !== "string") return fetch(input, init);
    try {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      delete parsed.temperature;
      const choice = parsed.tool_choice;
      if (choice && typeof choice === "object" && !Array.isArray(choice)) {
        const type = (choice as { type?: unknown }).type;
        if (type === "tool" || type === "any") parsed.tool_choice = { type: "auto" };
      }
      return fetch(input, { ...init, body: JSON.stringify(parsed) });
    } catch {
      return fetch(input, init);
    }
  };
}

function langdock(apiKey: string, modelId: string): AnthropicProvider {
  return createAnthropic({
    baseURL: LANGDOCK_ANTHROPIC,
    apiKey,
    headers: { Authorization: `Bearer ${apiKey}` },
    fetch: langdockFetch(modelId),
  });
}

/** Models for one assistant request. LANGDOCK_KEY uses Langdock (EU). Otherwise the Vercel AI Gateway ids. */
export function assistantModels(env: Record<string, string | undefined> = process.env): {
  agent: LanguageModel;
  agentId: string;
  router: LanguageModel;
  routerId: string;
} {
  const key = env.LANGDOCK_KEY?.trim();
  if (!key) {
    return { agent: AGENT_MODEL, agentId: AGENT_MODEL, router: ROUTER_MODEL, routerId: ROUTER_MODEL };
  }
  return {
    agent: langdock(key, LANGDOCK_AGENT)(LANGDOCK_AGENT),
    agentId: AGENT_MODEL,
    router: langdock(key, LANGDOCK_ROUTER)(LANGDOCK_ROUTER),
    routerId: ROUTER_MODEL,
  };
}

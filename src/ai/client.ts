export type Complete = (system: string, user: string) => Promise<string>;

export const MODEL = process.env.WNW_MODEL ?? "claude-haiku-5-5";

/** Anthropic Messages API from ANTHROPIC_API_KEY; undefined when no key is set. */
export function anthropic(apiKey = process.env.ANTHROPIC_API_KEY): Complete | undefined {
  if (!apiKey) return undefined;
  return async (system, user) => {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 1024, system, messages: [{ role: "user", content: user }] }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      content?: { type: string; text?: string }[];
    };
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${body.error?.message ?? res.statusText}`);
    return (body.content ?? []).map((b) => (b.type === "text" ? b.text : "")).join("");
  };
}

/**
 * A small per-visitor limit. Serverless instances do not share memory, so this only slows a single
 * busy visitor; it is not a spending cap or a defence against a determined attacker.
 */
export function makeLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (request: Request, now = Date.now()): boolean => {
    // Proxies add the address they saw to the end. Anything before it was sent by the visitor, who could invent it.
    const who = (request.headers.get("x-forwarded-for") ?? "local").split(",").at(-1)!.trim();
    const recent = (hits.get(who) ?? []).filter((t) => now - t < windowMs);
    const limited = recent.length >= max;
    if (!limited) recent.push(now);
    hits.set(who, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return limited;
  };
}

/** The longest sketch or question, with room for escapes and non-English text. */
const MAX_BODY = 400_000;

/** The request's JSON, or null if it is not JSON or is longer than anything the bench sends. */
export async function readJson(request: Request): Promise<unknown> {
  if (!request.body) return null;
  const decoder = new TextDecoder();
  let text = "", size = 0;
  try {
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BODY) return null;
      text += decoder.decode(chunk, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}

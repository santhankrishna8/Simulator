/**
 * A small per-visitor limit. Serverless instances do not share memory, so this only slows a single
 * busy visitor; it is not a spending cap or a defence against a determined attacker.
 */
export function makeLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (request: Request, now = Date.now()): boolean => {
    const who = (request.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
    const recent = (hits.get(who) ?? []).filter((t) => now - t < windowMs);
    const limited = recent.length >= max;
    if (!limited) recent.push(now);
    hits.set(who, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return limited;
  };
}

import { z } from "zod";
import { env } from "@/env";
import { makeLimiter, readJson } from "../limit";
import { benchMessage, SYSTEM_PROMPT } from "@/tutor/prompt";

export const maxDuration = 60;

const message = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) });

const body = z.object({
  question: z.string().trim().min(1).max(1500),
  /** The earlier turns of this conversation, oldest first. */
  history: z.array(message).max(10).default([]),
  /** Plain-text description of the bench, built in the browser. */
  bench: z.string().max(18_000).default(""),
});

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (status: number, kind: string, message: string) => json({ error: { kind, message } }, status);

// The real spending cap is the one you set on the key in the OpenAI dashboard.
const limited = makeLimiter(20, 10 * 60_000);

/**
 * Reasoning models renamed the length limit, count their hidden thinking against it, and refuse a
 * temperature. Which kind a model is can only be guessed from its name, so a refusal tries the other.
 */
const isReasoning = (model: string) => /^(?:o\d|gpt-[5-9])/.test(model);
const tuning = (reasoning: boolean) => (reasoning ? { max_completion_tokens: 3000 } : { max_tokens: 700, temperature: 0.4 });

/** Whether the tutor is set up, so the page can say so before anyone types a question. */
export async function GET() {
  try {
    return json({ configured: !!env().OPENAI_API_KEY });
  } catch {
    return json({ configured: false });
  }
}

export async function POST(request: Request) {
  const parsed = body.safeParse(await readJson(request));
  if (!parsed.success) return fail(400, "bad-request", "Ask a question of up to 1,500 characters.");

  let cfg;
  try {
    cfg = env();
  } catch (e) {
    console.error(e);
    return fail(503, "unconfigured", "The tutor's settings are invalid.");
  }
  if (!cfg.OPENAI_API_KEY) return fail(503, "unconfigured", "The tutor is not switched on yet: no OpenAI key has been added.");

  if (limited(request)) return fail(429, "busy", "That is a lot of questions in a short time. Try again in a few minutes.");

  const { question, history, bench } = parsed.data;
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...(bench ? [{ role: "system", content: benchMessage(bench) }] : []),
    ...history,
    { role: "user", content: question },
  ];

  const { OPENAI_API_KEY: key, OPENAI_MODEL: model } = cfg;
  const url = `${cfg.OPENAI_BASE_URL.replace(/\/$/, "")}/chat/completions`;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]);
  const call = (reasoning: boolean) =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, stream: true, ...tuning(reasoning) }),
      signal,
    });
  let upstream: Response;
  try {
    upstream = await call(isReasoning(model));
    if (upstream.status === 400) {
      await upstream.body?.cancel();
      upstream = await call(!isReasoning(model));
    }
  } catch {
    return fail(502, "unavailable", "Could not reach the tutor's service. Try again in a moment.");
  }
  if (!upstream.ok || !upstream.body) {
    // Never pass the provider's message on: it can mention the key.
    console.error("tutor upstream", upstream.status);
    if (upstream.status === 429) return fail(429, "busy", "The tutor is busy right now. Try again in a minute.");
    return fail(502, "unavailable", upstream.status === 401 ? "The tutor's key was refused. Whoever runs this site needs to check it." : "The tutor's service returned an error.");
  }

  // Turn the provider's server-sent events into plain text the page can append as it arrives.
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  const stream = new ReadableStream<Uint8Array>({
    // A pull that adds nothing is never followed by another, so keep reading until there is text
    // to pass on or the answer has ended. Many events carry no text at all.
    async pull(controller) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          let text = "";
          for (const raw of lines) {
            const line = raw.trim();
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (data === "[DONE]") {
              if (text) controller.enqueue(encoder.encode(text));
              controller.close();
              void reader.cancel().catch(() => {});
              return;
            }
            try {
              const piece = JSON.parse(data)?.choices?.[0]?.delta?.content;
              if (typeof piece === "string") text += piece;
            } catch {
              /* not JSON: skip it */
            }
          }
          if (text) {
            controller.enqueue(encoder.encode(text));
            return;
          }
        }
      } catch {
        controller.error(new Error("stream interrupted"));
      }
    },
    cancel() {
      void reader.cancel().catch(() => {}); // already broken off if the visitor has gone
    },
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

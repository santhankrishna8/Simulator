import { LIMITS } from "@/share/sanitize";

/** A name the Arduino IDE accepts for a sketch: letters, digits, _ and -, not starting with a symbol. */
export function sketchFileName(project: string): string {
  const name = project.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return `${name || "sketch"}.ino`;
}

/** What is inside an opened file, or why it cannot be used. */
export function readSketch(text: string): { ok: true; code: string } | { ok: false; error: string } {
  const code = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/[\0\uFFFD]/.test(code)) return { ok: false, error: "That file does not look like a sketch. Choose a file that ends in .ino." };
  if (!code.trim()) return { ok: false, error: "That file is empty." };
  if (code.length > LIMITS.code) return { ok: false, error: `That sketch is too long. It can have up to ${LIMITS.code.toLocaleString("en")} characters.` };
  return { ok: true, code };
}

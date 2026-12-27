import { CHALLENGE_SKETCHES } from "@/challenges/sketches.mjs";
import { SKETCHES } from "./sketches.mjs";

const idIn = (set: Record<string, string>, code: string) => Object.keys(set).find((k) => set[k] === code);

/** Whether a sketch is, letter for letter, one that comes with its compiled program. */
export const isBundled = (code: string) => !!(idIn(SKETCHES, code) ?? idIn(CHALLENGE_SKETCHES, code));

/** The program for a sketch that comes with one. */
export async function bundledHex(code: string): Promise<string | null> {
  const example = idIn(SKETCHES, code);
  if (example) return (await import("./prebuilt.generated")).PREBUILT[example] ?? null;
  const challenge = idIn(CHALLENGE_SKETCHES, code);
  return challenge ? ((await import("@/challenges/prebuilt.generated")).PREBUILT[challenge] ?? null) : null;
}

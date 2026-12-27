/** What the serial monitor and the plotter do with the text a sketch prints. */

/**
 * When each line of the serial text began, in simulated seconds: one entry for each line,
 * counting the last one only once something is on it. Give it the text and times so far, and it
 * returns the times to go with the text once `chunk` is added and the start is cut to `limit`.
 */
export function stampLines(text: string, times: number[], chunk: string, now: number, limit: number): number[] {
  let out = text ? times.slice() : [];
  let fresh = !text || text.endsWith("\n");
  for (let at = 0; at < chunk.length;) {
    if (fresh) out.push(now);
    const end = chunk.indexOf("\n", at);
    fresh = end >= 0;
    at = end < 0 ? chunk.length : end + 1;
  }
  const extra = text.length + chunk.length - limit;
  if (extra > 0) {
    let dropped = 0;
    const all = text + chunk;
    for (let i = all.indexOf("\n"); i >= 0 && i < extra; i = all.indexOf("\n", i + 1)) dropped++;
    out = out.slice(dropped);
  }
  return out;
}

export const stamp = (t: number) => {
  const ms = Math.round(t * 1000);
  return `${String(Math.floor(ms / 60_000)).padStart(2, "0")}:${((ms % 60_000) / 1000).toFixed(3).padStart(6, "0")}`;
};

/** The text with the time in front of each line. */
export function withTimes(text: string, times: number[]): string {
  return text
    .split("\n")
    .map((line, i, all) => (i === all.length - 1 && !line ? "" : `${times[i] === undefined ? "         " : stamp(times[i])}  ${line}`))
    .join("\n");
}

export interface Reading {
  name: string;
  value: number;
}

/** The numbers on one line, as the plotter reads them. "name:value" names a number; others are counted. */
export function readLine(line: string): Reading[] {
  const out: Reading[] = [];
  for (const tok of line.trim().split(/[\s,\t]+/).filter(Boolean)) {
    const m = /^(?:([A-Za-z_][\w ]*):)?(-?\d*\.?\d+(?:[eE][-+]?\d+)?)$/.exec(tok);
    if (m) out.push({ name: m[1] ?? `value ${out.length + 1}`, value: Number(m[2]) });
  }
  return out;
}

/** The plotted numbers as a spreadsheet: a row for each printed line, a column for each name, and the time. */
export function toCsv(text: string, times: number[]): string {
  const names: string[] = [];
  const rows: { t: number | undefined; values: Map<string, number> }[] = [];
  text.split("\n").slice(0, -1).forEach((line, i) => {
    const got = readLine(line);
    if (!got.length) return;
    for (const g of got) if (!names.includes(g.name)) names.push(g.name);
    rows.push({ t: times[i], values: new Map(got.map((g) => [g.name, g.value])) });
  });
  const lines = [["time (s)", ...names], ...rows.map((r) => [r.t === undefined ? "" : r.t.toFixed(3), ...names.map((n) => r.values.get(n) ?? "")])];
  return lines.map((l) => l.join(",")).join("\r\n") + "\r\n";
}

import { describe, expect, it } from "vitest";
import { stampLines, toCsv, withTimes } from "./serial";

/** Print pieces at given times, the way the store does. */
function print(pieces: [number, string][], limit = 1000) {
  let text = "", times: number[] = [];
  for (const [t, chunk] of pieces) {
    times = stampLines(text, times, chunk, t, limit);
    text = (text + chunk).slice(-limit);
  }
  return { text, times };
}

describe("serial lines and their times", () => {
  it("stamps a line when its first character arrives", () => {
    const { text, times } = print([[1, "a"], [2, "b\n"], [3, "c\nd\n"], [4, "\n"], [5, "e"]]);
    expect(text).toBe("ab\nc\nd\n\ne");
    expect(times).toEqual([1, 3, 3, 4, 5]);
    expect(withTimes(text, times)).toBe("00:01.000  ab\n00:03.000  c\n00:03.000  d\n00:04.000  \n00:05.000  e");
  });
  it("starts over after the text is cleared", () => {
    expect(stampLines("", [1, 2, 3], "x\n", 9, 100)).toEqual([9]);
  });
  it("keeps times with their lines when old text is dropped", () => {
    for (const limit of [5, 6, 7, 8, 9, 10, 11]) {
      const { text, times } = print(Array.from({ length: 20 }, (_, i) => [i, `${10 + i}\n`] as [number, string]), limit);
      const lines = text.split("\n").slice(0, -1);
      expect(times).toHaveLength(lines.length);
      lines.forEach((l, i) => l.length === 2 && expect(times[i]).toBe(Number(l) - 10));
    }
  });
  it("shows minutes", () => {
    expect(withTimes("x\n", [61.2345])).toBe("01:01.235  x\n");
    expect(withTimes("x\n", [59.9999])).toBe("01:00.000  x\n");
    expect(withTimes("", [])).toBe("");
  });
});

describe("saving as CSV", () => {
  it("has a row for each line and a column for each name", () => {
    expect(toCsv("knob:5 wave:1.5\r\nhello\r\nwave:-2\r\n7, 8\r\nknob:9", [0.1, 0.2, 0.3, 0.4, 0.5])).toBe(
      "time (s),knob,wave,value 1,value 2\r\n0.100,5,1.5,,\r\n0.300,,-2,,\r\n0.400,,,7,8\r\n",
    );
  });
});

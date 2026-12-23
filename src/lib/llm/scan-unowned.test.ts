// @vitest-environment node
import { expect, it } from "vitest";
import { splitTranscript } from "./scan-unowned";

it.each([24, 53])(
  "covers all %i lines with six extra lines on both sides",
  (count) => {
    const lines = Array.from({ length: count }, (_, i) => String(i));
    const chunks = splitTranscript(lines.join("\n")).map((chunk) =>
      chunk.split("\n"),
    );
    expect(chunks).toHaveLength(4);
    const parts = chunks.map((chunk, i) =>
      chunk.slice(i === 0 ? 0 : 6, i === 3 ? undefined : -6),
    );
    expect(parts.flat()).toEqual(lines);
    for (const part of parts)
      expect(Math.abs(part.length - count / 4)).toBeLessThan(1);
    for (let i = 1; i < 4; i++)
      expect(chunks[i].slice(0, 12)).toEqual(chunks[i - 1].slice(-12));
  },
);

it("uses 500 characters on both sides below 24 lines", () => {
  const text = "\n".repeat(22) + "a".repeat(1978) + "b".repeat(2000);
  expect(splitTranscript(text)).toEqual([
    text.slice(0, 1500),
    text.slice(500, 2500),
    text.slice(1500, 3500),
    text.slice(2500),
  ]);
});

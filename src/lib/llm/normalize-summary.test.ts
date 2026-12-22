// @vitest-environment node
import { expect, it } from "vitest";
import { normalizeSummary } from "./normalize-summary";

it("removes leading list markers, whitespace and empty items", () => {
  expect(
    normalizeSummary([
      "  - Один. ",
      "• Два.",
      " * Три.",
      "1. Четыре.",
      "12) Пять.",
      "  ",
      "",
      "• ",
    ]),
  ).toEqual(["Один.", "Два.", "Три.", "Четыре.", "Пять."]);
});

it("keeps literal Markdown, dates and numbers inside the text", () => {
  expect(
    normalizeSummary([
      "**Итоги** за 1. квартал.",
      "1.05 будет релиз.",
      "-5 градусов.",
    ]),
  ).toEqual(["**Итоги** за 1. квартал.", "1.05 будет релиз.", "-5 градусов."]);
});

it("returns an empty list for the schema to reject when nothing remains", () => {
  expect(normalizeSummary(["- ", "  ", "1) ", "*", "•"])).toEqual([]);
});

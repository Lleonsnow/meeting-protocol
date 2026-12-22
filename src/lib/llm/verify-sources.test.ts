// @vitest-environment node
import { expect, it } from "vitest";
import { normalize, verifySources } from "./verify-sources";

it("normalizes Unicode, typography and punctuation at the edges", () => {
  expect(normalize("  «  Е\u0308лка…\n\t— „ТЕКСТ” – 'Х' − 5?! »  ")).toBe(
    'елка... - "текст" - "х" - 5',
  );
  expect(normalize("Отчёт «А» и “Б” готов")).toBe('отчет "а" и "б" готов');
});

it("rejects joined speech and preserves both original fragments", () => {
  const fragments = ["Могу в четверг до 16:00.", "Да, четверг 16:00."];
  const transcript = "Ира: Могу в четверг до 16:00.\nПавел: Да, четверг 16:00.";
  const task = {
    title: "Согласовать",
    assignee: null,
    dueDate: null,
    sources: [fragments.join(" — "), ...fragments],
  };
  const input = {
    summary: ["Итог"],
    tasks: [task, { ...task, sources: ["Чужой текст", "..."] }],
  };
  const { result, dropped } = verifySources(input, transcript);
  expect(dropped).toBe(3);
  expect(result.tasks).toEqual([
    { ...task, sources: fragments },
    { ...task, sources: [] },
  ]);
  expect(task.sources).toHaveLength(3);
});

it("ignores long punctuation runs at the edges but keeps internal ones", () => {
  const run = ".".repeat(50000);
  expect(normalize("A" + run + "B" + run)).toBe("a" + run + "b");
});

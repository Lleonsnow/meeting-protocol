import { expect, it } from "vitest";
import { toMarkdown } from "./to-markdown";

const summary = ["Договорились о выпуске.", "Обсудили сроки."];
const task = {
  title: "Подготовить макет",
  assignee: "Аня",
  dueDate: "завтра до обеда",
  sources: ["Аня подготовит макет"],
};
const heading =
  "## Резюме встречи\n- Договорились о выпуске.\n- Обсудили сроки.\n\n## Задачи\n";

it("marks a missing owner and omits absent deadlines", () => {
  expect(
    toMarkdown({
      summary,
      tasks: [
        task,
        {
          ...task,
          title: "Обновить документацию",
          assignee: null,
          dueDate: null,
        },
      ],
    }),
  ).toBe(
    heading +
      "- Подготовить макет — Аня, срок: завтра до обеда\n- Обновить документацию — ответственный не назначен",
  );
});
it("handles an owner or a deadline alone", () => {
  expect(
    toMarkdown({
      summary,
      tasks: [
        { ...task, dueDate: null },
        { ...task, assignee: null },
      ],
    }),
  ).toBe(
    heading +
      "- Подготовить макет — Аня\n- Подготовить макет — ответственный не назначен, срок: завтра до обеда",
  );
});
it("explains an empty task list", () => {
  expect(toMarkdown({ summary, tasks: [] })).toBe(
    heading + "Задачи на встрече не обсуждались",
  );
});

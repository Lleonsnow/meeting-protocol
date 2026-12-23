// @vitest-environment node
import { expect, it } from "vitest";
import { mergeTasks } from "./merge-tasks";

function task(title: string, ...sources: string[]) {
  return { title, sources, assignee: null, dueDate: null };
}

it("compares normalized titles and verified fragments in either direction", () => {
  const found = [task("Отчёт!", "Сверим все цены.")];
  const extra = task("Обновить", "новый каталог");
  expect(
    mergeTasks(found, [
      task("отчет", "иной текст"),
      task("A", "СВЕРИМ   все цены"),
      task("B", "все цены"),
      task("C", "завтра сверим все цены"),
      task("D"),
      extra,
      task("E", "каталог"),
    ]),
  ).toEqual({
    tasks: [found[0], extra],
    added: 1,
    droppedDuplicates: 5,
    droppedUnverified: 1,
  });
  expect(found).toHaveLength(1);
});

it("appends only the first five verified unique additions", () => {
  const found = [task("Existing")];
  const candidates = Array.from({ length: 7 }, (_, i) =>
    task(String(i), String(i)),
  );
  expect(mergeTasks(found, [task("Unknown"), ...candidates])).toMatchObject({
    added: 5,
    tasks: [...found, ...candidates.slice(0, 5)],
  });
});

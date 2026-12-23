import { expect, it } from "vitest";
import type { EvalCase } from "./eval";
import { matchExpectations } from "./eval-match";

const task = {
  title: "Собрать отзывы",
  assignee: "Лена",
  dueDate: "в пятницу",
  sources: ["готово"],
};
const result = { summary: ["Подготовка"], tasks: [task] };
const rule = { match: "ОТЗЫВ", assignee: "^лена$", due: "пятниц" };
const expected: EvalCase["expect"] = {
  tasks: [rule],
  forbid: ["готово"],
  minTasks: 1,
  maxTasks: 2,
};

it("checks regular expressions and ignores source text in forbid", () => {
  expect(matchExpectations(result, expected, 0)).toEqual([]);
  expect(
    matchExpectations(
      result,
      { ...expected, tasks: [{ ...rule, due: "present" }] },
      0,
    ),
  ).toEqual([]);
});

it("requires explicit nulls and absent deadlines", () => {
  const noDetails = {
    ...expected,
    tasks: [{ ...rule, assignee: null, due: "absent" }],
  };
  expect(
    matchExpectations(
      { ...result, tasks: [{ ...task, assignee: null, dueDate: null }] },
      noDetails,
      0,
    ),
  ).toEqual([]);
  const [failure] = matchExpectations(result, noDetails, 0);
  expect(failure).toContain("исполнитель");
  expect(failure).toContain("срок");
});

it("lets a due pattern accept a missing deadline", () => {
  const optionalDue = { ...expected, tasks: [{ ...rule, due: "^$|запуск" }] };
  const withDue = (dueDate: string | null) =>
    matchExpectations(
      { ...result, tasks: [{ ...task, dueDate }] },
      optionalDue,
      0,
    );
  expect(withDue(null)).toEqual([]);
  expect(withDue("до запуска")).toEqual([]);
  expect(withDue("в среду")).toHaveLength(1);
});

it("reports every forbidden field, count, missing task and dropped fragment", () => {
  const failures = matchExpectations(
    result,
    {
      ...expected,
      minTasks: 2,
      forbid: ["подготов|собрать"],
      forbidInSummary: ["подготов"],
      tasks: [{ ...rule, match: "Смета" }],
    },
    1,
  );
  expect(failures).toHaveLength(5);
  expect(failures.join(" ")).toMatch(/цитат.*Задач.*резюме.*задаче.*Смета/);
  expect(
    matchExpectations({ ...result, tasks: [task, task, task] }, expected, 0),
  ).toHaveLength(1);
});

it("uses distinct matches even with overlapping patterns", () => {
  const two = { ...expected, tasks: [{ ...rule, match: "собрать" }, rule] };
  expect(matchExpectations(result, two, 0)).toHaveLength(1);
  expect(
    matchExpectations(
      { ...result, tasks: [task, { ...task, title: "Собрать данные" }] },
      two,
      0,
    ),
  ).toEqual([]);
});

it("checks each summary item and enforces the optional item limit", () => {
  const output = { ...result, summary: ["Итог.", "Подготовка."] };
  expect(
    matchExpectations(output, { ...expected, maxSummaryItems: 2 }, 0),
  ).toEqual([]);
  expect(
    matchExpectations(
      output,
      { ...expected, maxSummaryItems: 1, forbidInSummary: ["^подготов"] },
      0,
    ),
  ).toEqual([
    "Пунктов в резюме: 2, максимум: 1",
    "Запрещённое совпадение в резюме: /^подготов/",
  ]);
});

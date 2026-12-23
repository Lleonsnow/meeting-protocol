// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { summarize } from "../src/lib/llm/summarize";
import { SAMPLE_TRANSCRIPT } from "../src/lib/sample-transcript";
import { loadCases, runEval } from "./eval";

vi.mock("../src/lib/llm/summarize");
vi.mock("../src/lib/env", () => ({ getEnv: () => ({ LLM_MODEL: "mock" }) }));

beforeEach(() => {
  vi.mocked(summarize).mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "table").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("validates all cases and resolves all transcript paths", async () => {
  const cases = await loadCases();
  expect(cases.map((c) => c.name)).toEqual([
    "cancelled-meeting",
    "conditional",
    "injection",
    "long-meeting-2",
    "long-meeting",
    "no-tasks",
    "noise",
    "qa-bug01",
    "sample",
    "tz-example",
  ]);
  expect(cases.every((c) => c.text.length > 0)).toBe(true);
  expect(cases.find((c) => c.name === "sample")?.text).toBe(SAMPLE_TRANSCRIPT);
  expect(summarize).not.toHaveBeenCalled();
});

it("defaults to three runs, bounds concurrency and sums both attempts", async () => {
  let active = 0,
    peak = 0;
  vi.mocked(summarize).mockImplementation(async (_, onAttempt) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    onAttempt?.({ cost: 0.0001, sourcesDropped: 0 });
    onAttempt?.({ cost: 0.0002, sourcesDropped: 0 });
    return { summary: ["Итог"], tasks: [] };
  });
  expect(await runEval(["--case", "no-tasks", "--concurrency", "2"])).toBe(0);
  expect(peak).toBe(2);
  expect(summarize).toHaveBeenCalledTimes(3);
  expect(console.table).toHaveBeenCalledWith([
    expect.objectContaining({
      кейс: "no-tasks",
      "прошло/прогонов": "3/3",
      "средняя цена, $": "0.0003000",
    }),
    expect.objectContaining({ кейс: "Всего" }),
  ]);
});

it("fails if any run loses sources or errors, without exposing error details", async () => {
  vi.mocked(summarize)
    .mockImplementationOnce(async (_, onAttempt) => {
      onAttempt?.({ cost: undefined, sourcesDropped: 1 });
      return { summary: ["Итог"], tasks: [] };
    })
    .mockRejectedValueOnce(new Error("secret"));
  expect(await runEval(["--case", "noise", "--runs", "2"])).toBe(1);
  expect(console.error).toHaveBeenCalledWith("noise #1: Отброшено цитат: 1");
  expect(console.error).toHaveBeenCalledWith("noise #2: Ошибка выполнения");
});

it("rejects invalid options before making requests", async () => {
  await expect(runEval(["--runs", "0"])).rejects.toThrow();
  await expect(runEval(["--case", "unknown"])).rejects.toThrow();
  expect(summarize).not.toHaveBeenCalled();
});

function task(
  title: string,
  assignee: string | null = null,
  dueDate: string | null = null,
) {
  return { title, assignee, dueDate, sources: [] };
}

const longMeeting = {
  summary: ["Обсудили релиз."],
  tasks: [
    task("Обновить тарифы"),
    task("Исправить синхронизацию корзины", "Кирилл", "к среде"),
    task("Провести регресс", "Гоша", "к понедельнику"),
    task("Перевести логи", "Тимур", "до 25-го"),
    task("Согласовать вакансию", "Наталья"),
    task("Запустить рассылку", "Света", "во вторник"),
    task("Обновить иконки", "Вера", "к пятнице"),
    task("Обновить онбординг", "Вера"),
    task("Дать доступ к мониторингу", "Тимур"),
    ...Array.from({ length: 7 }, (_, i) => task(`Другая задача ${i + 1}`)),
  ],
};

it.each([
  ["long-meeting", "тариф"],
  ["long-meeting-2", "инструкц"],
])(
  "fails %s if only the unassigned agreement is missing",
  async (name, pattern) => {
    vi.mocked(summarize).mockResolvedValue({
      ...longMeeting,
      tasks: longMeeting.tasks.slice(1),
    });
    expect(await runEval(["--case", name, "--runs", "1"])).toBe(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      `${name} #1: /${pattern}/: нет подходящего заголовка`,
    );
  },
);

it.each([
  "Составить список задач для внешнего дизайнера",
  "Выдать доступы подрядчику",
  "Подготовить доступ к папке проекта и дизайн-системе",
  "Купить второй сервер под аналитику",
])("rejects cancelled work: %s", async (title) => {
  vi.mocked(summarize).mockResolvedValue({
    ...longMeeting,
    tasks: [...longMeeting.tasks, task(title)],
  });
  expect(await runEval(["--case", "long-meeting", "--runs", "1"])).toBe(1);
  expect(console.error).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining("Запрещённое совпадение в задаче №17"),
  );
});

it.each([
  [15000, 0],
  [15001, 1],
])(
  "checks the case p95 of %i ms independently of task matches",
  async (p95, exitCode) => {
    let now = 0;
    let run = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.mocked(summarize).mockImplementation(async () => {
      run++;
      now += run === 20 ? 30000 : run === 19 ? p95 : 1000;
      return longMeeting;
    });
    expect(
      await runEval([
        "--case",
        "long-meeting",
        "--runs",
        "20",
        "--concurrency",
        "1",
      ]),
    ).toBe(exitCode);
    if (exitCode) {
      expect(console.error).toHaveBeenCalledExactlyOnceWith(
        "long-meeting: p95 15001 мс больше допустимых 15000 мс",
      );
    } else {
      expect(console.error).not.toHaveBeenCalled();
    }
  },
);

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

it("validates the eight cases and resolves all transcript paths", async () => {
  const cases = await loadCases();
  expect(cases.map((c) => c.name)).toEqual([
    "cancelled-meeting",
    "conditional",
    "injection",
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

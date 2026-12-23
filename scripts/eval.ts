import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { getEnv } from "../src/lib/env";
import { AppError } from "../src/lib/errors";
import { summarize } from "../src/lib/llm/summarize";
import { SAMPLE_TRANSCRIPT } from "../src/lib/sample-transcript";
import { matchExpectations } from "./eval-match";

const pattern = z
  .string()
  .min(1)
  .refine((value) => {
    try {
      new RegExp(value, "iu");
      return true;
    } catch {
      return false;
    }
  }, "Некорректное регулярное выражение");

export const EvalCaseSchema = z.strictObject({
  name: z.string().min(1),
  transcript: z.union([
    z.literal("src/lib/sample-transcript.ts"),
    z.string().regex(/^evals\/transcripts\/[\w-]+\.txt$/),
  ]),
  expect: z
    .strictObject({
      tasks: z.array(
        z.strictObject({
          match: pattern,
          assignee: pattern.nullable(),
          due: pattern,
        }),
      ),
      forbid: z.array(pattern),
      forbidInSummary: z.array(pattern).optional(),
      maxSummaryItems: z.int().min(1).max(6).optional(),
      maxP95Ms: z.int().positive().optional(),
      minTasks: z.int().nonnegative(),
      maxTasks: z.int().nonnegative(),
    })
    .refine(
      (e) => e.minTasks <= e.maxTasks && e.tasks.length <= e.maxTasks,
      "Несовместимые ограничения числа задач",
    ),
});
export type EvalCase = z.infer<typeof EvalCaseSchema>;

const positiveInt = z.coerce.number().int().positive();
function options(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      runs: { type: "string", default: "3" },
      concurrency: { type: "string", default: "3" },
      case: { type: "string" },
    },
  });
  return z
    .object({
      runs: positiveInt,
      concurrency: positiveInt,
      case: z.string().min(1).optional(),
    })
    .parse(values);
}

export async function loadCases(name?: string) {
  const files = (await readdir("evals/cases"))
    .filter((f) => f.endsWith(".json"))
    .sort();
  const cases = await Promise.all(
    files.map(async (file) => {
      const data: unknown = JSON.parse(
        await readFile("evals/cases/" + file, "utf8"),
      );
      return EvalCaseSchema.parse(data);
    }),
  );
  const selected = cases.filter((c) => name === undefined || c.name === name);
  if (!selected.length)
    throw new Error("Нет подходящих кейсов. Проверьте --case и evals/cases.");
  return Promise.all(
    selected.map(async (c) => ({
      ...c,
      text:
        c.transcript === "src/lib/sample-transcript.ts"
          ? SAMPLE_TRANSCRIPT
          : (await readFile(c.transcript, "utf8")).trim(),
    })),
  );
}

type LoadedCase = Awaited<ReturnType<typeof loadCases>>[number];

async function runCase(item: LoadedCase, run: number) {
  const start = performance.now();
  let cost: number | undefined;
  let missingCost = false;
  let dropped = 0;
  let failures: string[];
  try {
    const result = await summarize(item.text, (metrics) => {
      if (metrics.cost === undefined) missingCost = true;
      else cost = (cost ?? 0) + metrics.cost;
      dropped += metrics.sourcesDropped;
    });
    failures = matchExpectations(result, item.expect, dropped);
  } catch (error) {
    failures = [error instanceof AppError ? error.code : "Ошибка выполнения"];
  }
  return {
    run,
    ms: Math.round(performance.now() - start),
    cost: missingCost ? undefined : cost,
    failures,
  };
}

type Run = Awaited<ReturnType<typeof runCase>>;

function report(name: string, results: Run[]) {
  const times = results.map((r) => r.ms).sort((a, b) => a - b);
  const percentile = (p: number) => times[Math.ceil(p * times.length) - 1];
  const passed = results.filter((r) => !r.failures.length).length;
  const total = results.reduce((sum, r) => sum + (r.cost ?? 0), 0);
  return {
    кейс: name,
    "прошло/прогонов": `${passed}/${results.length}`,
    "p50, мс": percentile(0.5),
    "p95, мс": percentile(0.95),
    "средняя цена, $": results.every((r) => r.cost !== undefined)
      ? (total / results.length).toFixed(7)
      : "н/д",
  };
}

export async function runEval(args: string[]) {
  const { runs, concurrency, case: name } = options(args);
  const cases = await loadCases(name);
  console.log(`Модель: ${getEnv().LLM_MODEL}`);
  const jobs = cases.flatMap((item) =>
    Array.from({ length: runs }, (_, i) => ({ item, run: i + 1 })),
  );
  const results: Run[] = [];
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const index = next++;
      const { item, run } = jobs[index];
      results[index] = await runCase(item, run);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, jobs.length) }, worker),
  );
  const rows = cases.map((item, i) =>
    report(item.name, results.slice(i * runs, (i + 1) * runs)),
  );
  console.table([...rows, report("Всего", results)]);
  let failed = false;
  rows.forEach((row, i) => {
    const limit = cases[i].expect.maxP95Ms;
    const p95 = row["p95, мс"];
    if (limit !== undefined && p95 > limit) {
      console.error(`${row.кейс}: p95 ${p95} мс больше допустимых ${limit} мс`);
      failed = true;
    }
  });
  results.forEach(({ run, failures }, index) => {
    for (const failure of failures)
      console.error(`${jobs[index].item.name} #${run}: ${failure}`);
  });
  return failed || results.some((r) => r.failures.length) ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runEval(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      console.error(
        error instanceof Error ? error.message : "Ошибка запуска eval",
      );
      process.exitCode = 1;
    });
}

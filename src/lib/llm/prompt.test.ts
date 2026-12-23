// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LlmOutputSchema } from "../schemas";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt";

it("requires explicit owners and deadlines and allows no tasks", () => {
  expect(SYSTEM_PROMPT).toContain("null for assignee");
  expect(SYSTEM_PROMPT).toContain("null for dueDate");
  expect(SYSTEM_PROMPT).toContain('"tasks":[]');
  expect(buildUserMessage("data")).toBe("<transcript>\ndata\n</transcript>");
});

it("keeps the release date separate from both tasks in the original example", () => {
  const transcript = readFileSync(
    "evals/transcripts/tz-example.txt",
    "utf8",
  ).trim();
  expect(SYSTEM_PROMPT).toContain(transcript);
  const examples = SYSTEM_PROMPT.split("\n")
    .filter((line) => line.startsWith('{"summary":'))
    .map((line) => LlmOutputSchema.parse(JSON.parse(line)));
  expect(examples[0].summary).toEqual([
    "Команда договорилась выпустить первую версию в пятницу.",
  ]);
  expect(examples[0].tasks).toMatchObject([
    { assignee: "Аня", dueDate: null },
    { assignee: "Борис", dueDate: null },
  ]);
  for (const task of examples[0].tasks)
    for (const source of task.sources) expect(transcript).toContain(source);
  expect(examples[1].tasks).toMatchObject([
    {
      title: "Заказать стулья для зала",
      assignee: null,
      dueDate: "до обеда во вторник",
    },
  ]);
  const second = SYSTEM_PROMPT.split("Example transcript:")[2].split(
    '{"summary"',
  )[0];
  expect(examples[1].tasks[0].sources).toHaveLength(3);
  for (const fragment of examples[1].tasks[0].sources)
    expect(second).toContain(fragment);
  expect(examples[2].tasks).toEqual([]);
});

it("includes agreed actions without an owner and excludes unaccepted ideas", () => {
  expect(SYSTEM_PROMPT).toContain(
    "Include every agreed action even when no owner is named.",
  );
  expect(SYSTEM_PROMPT).toContain(
    "Every action the summary describes as agreed must also appear in tasks.",
  );
  expect(SYSTEM_PROMPT).toContain("suggestions that were not accepted");
});

it("checks the whole meeting and keeps agreed tasks with a deferred owner", () => {
  for (const rule of [
    "scan the entire transcript from start to finish",
    "no limit on the number of tasks",
    "deferred owner",
    "кто сделает — решим позже",
    "is an agreed task with assignee null",
  ])
    expect(SYSTEM_PROMPT).toContain(rule);
});

it("merges updates, filters unagreed work and uses single-utterance sources", () => {
  for (const rule of [
    "1–6 items",
    "only a few utterances, return exactly 1–2 items",
    "never add a third item",
    "key themes",
    "One commitment = one task",
    "cancelled",
    "postponed",
    "unresolved",
    "completed work",
    "unless the condition was met",
    "1–3 short verbatim fragments",
    "single utterance",
  ])
    expect(SYSTEM_PROMPT).toContain(rule);
});

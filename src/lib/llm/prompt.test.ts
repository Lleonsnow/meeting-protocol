// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MeetingSummarySchema } from "../schemas";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt";

it("requires explicit owners and deadlines and allows no tasks", () => {
  expect(SYSTEM_PROMPT).toContain("null for assignee");
  expect(SYSTEM_PROMPT).toContain("null for dueDate");
  expect(SYSTEM_PROMPT).toContain('"tasks":[]');
  expect(buildUserMessage("data")).toBe("<transcript>\ndata\n</transcript>");
});

it("keeps the release date separate from both tasks in the original example", () => {
  const transcript = readFileSync(
    "src/lib/llm/__fixtures__/tz-example.txt",
    "utf8",
  ).trim();
  expect(SYSTEM_PROMPT).toContain(transcript);
  const examples = SYSTEM_PROMPT.split("\n")
    .filter((line) => line.startsWith('{"summary":'))
    .map((line) => MeetingSummarySchema.parse(JSON.parse(line)));
  expect(examples[0].tasks).toMatchObject([
    { assignee: "Аня", dueDate: null },
    { assignee: "Борис", dueDate: null },
  ]);
  for (const task of examples[0].tasks)
    expect(transcript).toContain(task.sourceQuote);
  expect(examples[1].tasks).toEqual([]);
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

import { expect, it } from "vitest";
import { AppError } from "./errors";
import {
  ApiErrorSchema,
  LlmOutputSchema,
  MeetingSummarySchema,
  SummarizeRequestSchema,
  TaskSchema,
} from "./schemas";

it("trims transcripts and leaves the configured limit to the server", () => {
  const transcript = "x".repeat(50001);
  expect(
    SummarizeRequestSchema.parse({ transcript: " " + transcript + "\n" }),
  ).toEqual({ transcript });
  expect(SummarizeRequestSchema.safeParse({ transcript: " \n" }).success).toBe(
    false,
  );
});

it("normalizes all model strings and keeps missing values explicit", () => {
  const task = {
    title: " Send ",
    assignee: " Sam ",
    dueDate: " tomorrow ",
    sources: [" Sam will send it "],
  };
  expect(
    MeetingSummarySchema.parse({ summary: " Done ", tasks: [task] }),
  ).toEqual({
    summary: "Done",
    tasks: [
      {
        title: "Send",
        assignee: "Sam",
        dueDate: "tomorrow",
        sources: ["Sam will send it"],
      },
    ],
  });
  expect(
    TaskSchema.parse({ ...task, assignee: " ", dueDate: "" }),
  ).toMatchObject({ assignee: null, dueDate: null });
  for (const invalid of [
    { assignee: undefined },
    { dueDate: undefined },
    { title: " " },
    { sources: [""] },
  ])
    expect(TaskSchema.safeParse({ ...task, ...invalid }).success).toBe(false);
});

it("formats the configured limit and validates error codes", () => {
  const error = new AppError("TRANSCRIPT_TOO_LONG", { max: 123 });
  expect(error.status).toBe(413);
  const { message } = error;
  expect(message).toBe("Текст слишком длинный. Сократите его до 123 символов");
  expect(
    ApiErrorSchema.safeParse({ error: { code: error.code, message } }).success,
  ).toBe(true);
  expect(
    ApiErrorSchema.safeParse({ error: { code: "UNKNOWN", message } }).success,
  ).toBe(false);
});

it.each([
  [[], false, true],
  [["один"], true, true],
  [["один", "два", "три"], true, true],
  [["1", "2", "3", "4"], false, false],
  [["   "], false, false],
  ["фрагмент", false, false],
] as const)(
  "validates source cardinality for model and API (%#)",
  (sources, model, api) => {
    const data = {
      summary: "Итог",
      tasks: [{ title: "Задача", assignee: null, dueDate: null, sources }],
    };
    expect(LlmOutputSchema.safeParse(data).success).toBe(model);
    expect(MeetingSummarySchema.safeParse(data).success).toBe(api);
  },
);

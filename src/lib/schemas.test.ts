import { expect, it } from "vitest";
import { AppError } from "./errors";
import {
  ApiErrorSchema,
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
    sourceQuote: " Sam will send it ",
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
        sourceQuote: "Sam will send it",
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
    { sourceQuote: "" },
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

import { z } from "zod";

const text = z.string().trim().min(1);
const nullableText = z
  .string()
  .trim()
  .nullable()
  .transform((value) => value || null);

export const SummarizeRequestSchema = z.object({ transcript: text });

export const TaskSchema = z.object({
  title: text.describe("A concrete action someone accepted or was assigned."),
  assignee: nullableText.describe(
    "The explicitly named owner, otherwise null.",
  ),
  dueDate: nullableText.describe(
    "The deadline stated for this task, verbatim, otherwise null.",
  ),
  sources: z
    .array(text)
    .max(3)
    .describe("Verified excerpts from the transcript."),
});

export const MeetingSummarySchema = z.object({
  summary: z
    .array(text.max(300))
    .min(1)
    .max(6)
    .describe(
      "Key decisions and topics, one short sentence per item, 1–6 items.",
    ),
  tasks: z.array(TaskSchema).describe("All agreed actions, or an empty array."),
});

const llmTask = TaskSchema.extend({
  sources: TaskSchema.shape.sources
    .min(1)
    .describe(
      "Verbatim excerpts, each from one utterance, supporting the action, owner or deadline.",
    ),
});

export const LlmOutputSchema = MeetingSummarySchema.extend({
  tasks: z.array(llmTask).describe("All agreed actions, or an empty array."),
});
export type LlmOutput = z.infer<typeof LlmOutputSchema>;

export const ErrorCode = z.enum([
  "EMPTY_TRANSCRIPT",
  "TRANSCRIPT_TOO_LONG",
  "INVALID_REQUEST",
  "LLM_RATE_LIMITED",
  "LLM_UNAVAILABLE",
  "LLM_BAD_OUTPUT",
  "INTERNAL",
]);
export const ApiErrorSchema = z.object({
  error: z.object({ code: ErrorCode, message: text }),
});

export type ErrorCode = z.infer<typeof ErrorCode>;
export type SummarizeRequest = z.infer<typeof SummarizeRequestSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type MeetingSummary = z.infer<typeof MeetingSummarySchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;

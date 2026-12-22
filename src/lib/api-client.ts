import { errors } from "./errors";
import {
  ApiErrorSchema,
  MeetingSummarySchema,
  type ApiError,
  type MeetingSummary,
} from "./schemas";

export const offlineError = {
  code: "LLM_UNAVAILABLE",
  message:
    "Нет соединения с интернетом. Проверьте подключение и попробуйте ещё раз",
} satisfies ApiError["error"];

const invalidResponse: ApiError = {
  error: { code: "INTERNAL", message: errors.INTERNAL.message },
};

export async function requestSummary(
  transcript: string,
  signal: AbortSignal,
  deadlineMs: number,
): Promise<MeetingSummary | ApiError> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), deadlineMs + 10_000);
  const combined = AbortSignal.any([signal, timeout.signal]);
  try {
    const response = await fetch("/api/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript }),
      signal: combined,
    });
    const data: unknown = await response.json();
    const schema = response.ok ? MeetingSummarySchema : ApiErrorSchema;
    return schema.safeParse(data).data ?? invalidResponse;
  } catch (error) {
    if (error instanceof SyntaxError) return invalidResponse;
    return {
      error: {
        code: "LLM_UNAVAILABLE",
        message: timeout.signal.aborted
          ? "Время ожидания истекло. Попробуйте ещё раз"
          : offlineError.message,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

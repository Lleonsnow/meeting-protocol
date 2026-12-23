import "server-only";

import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  RateLimitError,
} from "openai";
import { z } from "zod";
import { getEnv } from "../env";
import { AppError, ModelDeadlineError } from "../errors";
import { LlmOutputSchema, type MeetingSummary } from "../schemas";
import { getClient } from "./client";
import { normalizeSummary } from "./normalize-summary";
import { buildUserMessage, SYSTEM_PROMPT } from "./prompt";
import {
  buildBody,
  parseContent,
  readResponse,
  type OnAttempt,
} from "./request";
import { scanUnowned } from "./scan-unowned";
import { toStrictJsonSchema } from "./to-strict-json-schema";
import { verifySources } from "./verify-sources";

const mainSchema = toStrictJsonSchema(LlmOutputSchema);

function mapError(cause: unknown) {
  if (cause instanceof AppError) return cause;
  if (cause instanceof RateLimitError)
    return new AppError("LLM_RATE_LIMITED", { cause });
  if (
    cause instanceof APIConnectionTimeoutError ||
    cause instanceof APIConnectionError
  )
    return new AppError("LLM_UNAVAILABLE", { cause });
  if (
    cause instanceof APIError &&
    (cause.status === 402 ||
      (cause.status !== undefined && cause.status >= 500 && cause.status < 600))
  )
    return new AppError("LLM_UNAVAILABLE", { cause });
  return new AppError("INTERNAL", { cause });
}

const normalizedOutputSchema = LlmOutputSchema.extend({
  summary: z
    .array(z.string())
    .max(6)
    .transform(normalizeSummary)
    .pipe(LlmOutputSchema.shape.summary),
});

export async function summarize(
  transcript: string,
  onAttempt?: OnAttempt,
): Promise<MeetingSummary> {
  const startedAt = Date.now();
  let signal: AbortSignal | undefined;
  let deadlineAt = Infinity;
  const cancel = new AbortController();
  let scan: ReturnType<typeof scanUnowned> | undefined;
  try {
    const env = getEnv();
    deadlineAt = startedAt + env.LLM_DEADLINE_MS;
    signal = AbortSignal.any([
      AbortSignal.timeout(env.LLM_DEADLINE_MS),
      cancel.signal,
    ]);
    const client = getClient();
    const body = buildBody(
      SYSTEM_PROMPT,
      buildUserMessage(transcript),
      "meeting_summary",
      mainSchema,
    );

    for (let attempt = 1; attempt <= 2; attempt++) {
      const start = Date.now();
      const remaining = deadlineAt - start;
      if (attempt > 1 && remaining < 5000) throw new AppError("LLM_BAD_OUTPUT");
      if (remaining <= 0) throw new ModelDeadlineError(signal.reason);
      const pending = client.chat.completions.create(body, {
        signal,
        timeout: remaining,
      });
      if (attempt === 1 && transcript.length >= env.LLM_SCAN_MIN_CHARS)
        scan = scanUnowned(transcript, signal, deadlineAt, onAttempt);
      const response = await pending;
      signal.throwIfAborted();
      const { finishReason, usage, content } = readResponse(response);
      const parsed = content
        ? parseContent(content, normalizedOutputSchema)
        : null;
      const verified = parsed ? verifySources(parsed, transcript) : null;
      const sourcesDropped = verified?.dropped ?? 0;
      console.info(
        JSON.stringify({
          event: "summarize",
          model: body.model,
          chars: transcript.length,
          ms: Date.now() - start,
          finishReason,
          usage,
          sourcesDropped,
          attempt,
        }),
      );
      onAttempt?.({ cost: usage?.cost, sourcesDropped });
      if (!content) throw new AppError("LLM_BAD_OUTPUT");
      if (verified)
        return scan ? await scan.finish(verified.result) : verified.result;
    }
    throw new AppError("LLM_BAD_OUTPUT");
  } catch (cause) {
    scan?.log(0);
    const expired =
      (signal?.aborted &&
        (cause instanceof APIUserAbortError ||
          cause === signal.reason ||
          cause instanceof APIConnectionTimeoutError)) ||
      (cause instanceof APIConnectionTimeoutError && Date.now() >= deadlineAt);
    const error = expired ? new ModelDeadlineError(cause) : mapError(cause);
    console.error(
      JSON.stringify({
        event: "summarize",
        code: error.code,
        status: error.status,
        ...(error instanceof ModelDeadlineError && {
          deadlineExceeded: true,
          ms: Date.now() - startedAt,
        }),
        causeName: cause instanceof Error ? cause.name : undefined,
        upstreamStatus: cause instanceof APIError ? cause.status : undefined,
      }),
    );
    throw error;
  } finally {
    if (scan) cancel.abort();
  }
}

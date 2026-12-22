import "server-only";

import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  RateLimitError,
} from "openai";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";
import { z } from "zod";
import { getEnv } from "../env";
import { AppError, ModelDeadlineError } from "../errors";
import { LlmOutputSchema, type MeetingSummary } from "../schemas";
import { getClient, type OpenRouterExtras } from "./client";
import { normalizeSummary } from "./normalize-summary";
import { buildUserMessage, SYSTEM_PROMPT } from "./prompt";

import { toStrictJsonSchema } from "./to-strict-json-schema";
import { verifySources } from "./verify-sources";

const schema = toStrictJsonSchema(LlmOutputSchema);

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

function parseContent(content: string) {
  const json = content.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = normalizedOutputSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const usageSchema = z.object({
  prompt_tokens: z.number().optional(),
  completion_tokens: z.number().optional(),
  completion_tokens_details: z
    .object({
      reasoning_tokens: z.number().int().nonnegative().optional(),
    })
    .optional()
    .catch(undefined),
  total_tokens: z.number().optional(),
  cost: z.number().optional(),
});

const finishReasonSchema = z.enum([
  "stop",
  "length",
  "content_filter",
  "error",
  "tool_calls",
  "function_call",
]);

export async function summarize(
  transcript: string,
  onAttempt?: (metrics: {
    cost: number | undefined;
    sourcesDropped: number;
  }) => void,
): Promise<MeetingSummary> {
  const startedAt = Date.now();
  let signal: AbortSignal | undefined;
  let deadlineAt = Infinity;
  try {
    const env = getEnv();
    deadlineAt = startedAt + env.LLM_DEADLINE_MS;
    signal = AbortSignal.timeout(env.LLM_DEADLINE_MS);
    const client = getClient();
    const body: ChatCompletionCreateParamsNonStreaming & OpenRouterExtras = {
      model: env.LLM_MODEL,
      temperature: env.LLM_TEMPERATURE,
      max_tokens: env.LLM_MAX_TOKENS,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserMessage(transcript) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "meeting_summary", strict: true, schema },
      },
      reasoning: { effort: env.LLM_REASONING },
      provider: { data_collection: "deny", require_parameters: true },
      usage: { include: true },
    };

    for (let attempt = 1; attempt <= 2; attempt++) {
      const start = Date.now();
      const remaining = deadlineAt - start;
      if (attempt > 1 && remaining < 5000) throw new AppError("LLM_BAD_OUTPUT");
      if (remaining <= 0) throw new ModelDeadlineError(signal.reason);
      const response = await client.chat.completions.create(body, {
        signal,
        timeout: remaining,
      });
      signal.throwIfAborted();
      const choice = response.choices?.[0];
      const finishReason =
        finishReasonSchema.safeParse(choice?.finish_reason).data ?? null;
      const usage = usageSchema.safeParse(response.usage).data ?? null;
      const content =
        finishReason === "stop" ? choice?.message?.content?.trim() : undefined;
      const parsed = content ? parseContent(content) : null;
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
      if (verified) return verified.result;
    }
    throw new AppError("LLM_BAD_OUTPUT");
  } catch (cause) {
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
  }
}

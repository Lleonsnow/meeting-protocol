import "server-only";

import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from "openai/resources/chat/completions";
import { z } from "zod";
import { getEnv } from "../env";
import type { OpenRouterExtras } from "./client";
import type { toStrictJsonSchema } from "./to-strict-json-schema";

export function parseContent<T>(content: string, schema: z.ZodType<T>) {
  const json = content.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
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

export type OnAttempt = (metrics: {
  cost: number | undefined;
  sourcesDropped: number;
}) => void;

export function buildBody(
  system: string,
  user: string,
  name: string,
  schema: ReturnType<typeof toStrictJsonSchema>,
): ChatCompletionCreateParamsNonStreaming & OpenRouterExtras {
  const env = getEnv();
  return {
    model: env.LLM_MODEL,
    ...(env.LLM_TEMPERATURE !== undefined && {
      temperature: env.LLM_TEMPERATURE,
    }),
    max_tokens: env.LLM_MAX_TOKENS,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name, strict: true, schema },
    },
    reasoning: { effort: env.LLM_REASONING },
    provider: { data_collection: "deny", require_parameters: true },
    usage: { include: true },
  };
}

export function readResponse(response: ChatCompletion) {
  const choice = response.choices?.[0];
  const finishReason =
    finishReasonSchema.safeParse(choice?.finish_reason).data ?? null;
  const usage = usageSchema.safeParse(response.usage).data ?? null;
  const content =
    finishReason === "stop" ? choice?.message?.content?.trim() : undefined;
  return { finishReason, usage, content };
}

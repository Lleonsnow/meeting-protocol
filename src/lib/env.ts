import "server-only";

import { z } from "zod";

const requiredKey = "LLM_API_KEY is required";
const envSchema = z.object({
  LLM_API_KEY: z.string({ error: requiredKey }).trim().min(1, requiredKey),
  LLM_BASE_URL: z.httpUrl().default("https://openrouter.ai/api/v1"),
  LLM_MODEL: z
    .string()
    .trim()
    .min(1)
    .default("deepseek/deepseek-v4.1-flash-1214"),
  LLM_TEMPERATURE: z
    .union([
      z.literal("").transform(() => undefined),
      z.coerce.number().min(0).max(2),
    ])
    .prefault(0.2),
  LLM_REASONING: z.string().trim().min(1).default("none"),
  LLM_MAX_TOKENS: z.coerce.number().int().min(1000).max(32000).default(8000),
  LLM_DEADLINE_MS: z.coerce.number().int().min(5000).max(55000).default(25000),
  LLM_SCAN_MIN_CHARS: z.coerce.number().int().nonnegative().default(15000),
  MAX_TRANSCRIPT_CHARS: z.coerce.number().int().positive().default(50000),
});

let cachedEnv: z.infer<typeof envSchema> | undefined;

export function getEnv() {
  return (cachedEnv ??= envSchema.parse(process.env));
}

export function getMaxTranscriptChars() {
  return (
    cachedEnv?.MAX_TRANSCRIPT_CHARS ??
    envSchema.shape.MAX_TRANSCRIPT_CHARS.parse(process.env.MAX_TRANSCRIPT_CHARS)
  );
}

export function getLlmDeadlineMs() {
  return (
    cachedEnv?.LLM_DEADLINE_MS ??
    envSchema.shape.LLM_DEADLINE_MS.parse(process.env.LLM_DEADLINE_MS)
  );
}

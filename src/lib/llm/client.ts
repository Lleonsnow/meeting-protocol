import "server-only";

import OpenAI from "openai";
import { getEnv } from "../env";

export type OpenRouterExtras = {
  reasoning: { effort: string };
  provider: { data_collection: "deny"; require_parameters: true };
  usage: { include: true };
};

let client: OpenAI | undefined;

export function getClient() {
  if (!client) {
    const env = getEnv();
    client = new OpenAI({
      baseURL: env.LLM_BASE_URL,
      apiKey: env.LLM_API_KEY,
      timeout: env.LLM_TIMEOUT_MS,
      maxRetries: 2,
      defaultHeaders: { "X-Title": "Meeting Summarizer" },
      logLevel: "off",
    });
  }
  return client;
}

// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const defaults = {
  LLM_BASE_URL: "https://openrouter.ai/api/v1",
  LLM_MODEL: "deepseek/deepseek-v4.1-flash-1214",
  LLM_TEMPERATURE: 0.2,
  LLM_REASONING: "none",
  LLM_MAX_TOKENS: 8000,
  LLM_DEADLINE_MS: 25000,
  LLM_SCAN_MIN_CHARS: 15000,
  MAX_TRANSCRIPT_CHARS: 50000,
};

beforeEach(() => {
  vi.resetModules();
  for (const name of Object.keys(defaults)) vi.stubEnv(name, undefined);
  vi.stubEnv("LLM_API_KEY", "test-key");
});

it("uses defaults and caches the validated environment", async () => {
  const { getEnv } = await import("./env");
  const env = getEnv();
  expect(env).toEqual({ ...defaults, LLM_API_KEY: "test-key" });
  vi.stubEnv("LLM_MODEL", "changed");
  expect(getEnv()).toBe(env);
});

it("converts numeric strings", async () => {
  vi.stubEnv("LLM_TEMPERATURE", "0.7");
  vi.stubEnv("LLM_MAX_TOKENS", "12000");
  vi.stubEnv("LLM_DEADLINE_MS", "30000");
  vi.stubEnv("MAX_TRANSCRIPT_CHARS", "1234");
  const { getEnv } = await import("./env");
  expect(getEnv()).toMatchObject({
    LLM_TEMPERATURE: 0.7,
    LLM_MAX_TOKENS: 12000,
    LLM_DEADLINE_MS: 30000,
    MAX_TRANSCRIPT_CHARS: 1234,
  });
});

it.each([undefined, "", "   "])(
  "rejects key %j only on access",
  async (key) => {
    vi.stubEnv("LLM_API_KEY", key);
    const { getEnv } = await import("./env");
    expect(getEnv).toThrow("LLM_API_KEY is required");
    vi.stubEnv("LLM_API_KEY", "test-key");
    expect(getEnv().LLM_API_KEY).toBe("test-key");
  },
);

it.each(["-0.01", "2.01"])("rejects temperature %s", async (value) => {
  vi.stubEnv("LLM_TEMPERATURE", value);
  const { getEnv } = await import("./env");
  expect(getEnv).toThrow("LLM_TEMPERATURE");
});

it.each(["0", "2"])("accepts temperature %s", async (value) => {
  vi.stubEnv("LLM_TEMPERATURE", value);
  const { getEnv } = await import("./env");
  expect(getEnv().LLM_TEMPERATURE).toBe(Number(value));
});

it.each(["1000", "32000"])("accepts token limit %s", async (value) => {
  vi.stubEnv("LLM_MAX_TOKENS", value);
  const { getEnv } = await import("./env");
  expect(getEnv().LLM_MAX_TOKENS).toBe(Number(value));
});

it.each(["999", "32001", "1000.5", "bad"])(
  "rejects token limit %s",
  async (value) => {
    vi.stubEnv("LLM_MAX_TOKENS", value);
    const { getEnv } = await import("./env");
    expect(getEnv).toThrow("LLM_MAX_TOKENS");
  },
);

it.each(["5000", "55000"])(
  "accepts deadline %s and exposes it without the API key",
  async (value) => {
    vi.stubEnv("LLM_DEADLINE_MS", value);
    vi.stubEnv("LLM_API_KEY", undefined);
    const { getEnv, getLlmDeadlineMs } = await import("./env");
    expect(getLlmDeadlineMs()).toBe(Number(value));
    vi.stubEnv("LLM_API_KEY", "test-key");
    expect(getEnv().LLM_DEADLINE_MS).toBe(Number(value));
  },
);

it.each(["4999", "55001", "25000.5", "bad"])(
  "rejects deadline %s",
  async (value) => {
    vi.stubEnv("LLM_DEADLINE_MS", value);
    const { getEnv } = await import("./env");
    expect(getEnv).toThrow("LLM_DEADLINE_MS");
  },
);

it.each(["0", "1", "50001"])("accepts scan threshold %s", async (value) => {
  vi.stubEnv("LLM_SCAN_MIN_CHARS", value);
  const { getEnv } = await import("./env");
  expect(getEnv().LLM_SCAN_MIN_CHARS).toBe(Number(value));
});

it.each(["-1", "0.5", "bad"])("rejects scan threshold %s", async (value) => {
  vi.stubEnv("LLM_SCAN_MIN_CHARS", value);
  const { getEnv } = await import("./env");
  expect(getEnv).toThrow("LLM_SCAN_MIN_CHARS");
});

// @vitest-environment node
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  RateLimitError,
} from "openai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppError } from "../errors";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt";
import { LlmOutputSchema } from "../schemas";
import { toStrictJsonSchema } from "./to-strict-json-schema";
import { summarize } from "./summarize";

const create = vi.hoisted(() => vi.fn());
vi.mock("./client", () => ({
  getClient: () => ({ chat: { completions: { create } } }),
}));

const transcript = "Confidential meeting content";
const key = "private-test-token";
const result = { summary: ["Done"], tasks: [] };
const json = JSON.stringify(result);
const usage = {
  prompt_tokens: 12,
  completion_tokens: 10,
  total_tokens: 22,
  cost: 0.001,
};
function response(content: string | null, finish_reason = "stop") {
  return { choices: [{ finish_reason, message: { content } }], usage };
}

beforeEach(() => {
  create.mockReset();
  vi.stubEnv("LLM_API_KEY", key);
  vi.stubEnv("LLM_MODEL", "test-model");
  vi.stubEnv("LLM_TEMPERATURE", "0.4");
  vi.stubEnv("LLM_REASONING", "low");
  vi.stubEnv("LLM_MAX_TOKENS", "12000");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

it.each([json, "\n```json\n" + json + "\n```\n"])(
  "parses %s and sends the configured request",
  async (content) => {
    create.mockResolvedValue(response(content));
    await expect(summarize(transcript)).resolves.toEqual(result);
    expect(create).toHaveBeenCalledExactlyOnceWith({
      model: "test-model",
      temperature: 0.4,
      max_tokens: 12000,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserMessage(transcript) },
      ],
      reasoning: { effort: "low" },
      provider: { data_collection: "deny", require_parameters: true },
      usage: { include: true },
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "meeting_summary",
          strict: true,
          schema: toStrictJsonSchema(LlmOutputSchema),
        },
      },
    });
  },
);

it("logs the length limit and reasoning usage without retrying", async () => {
  create.mockResolvedValue({
    ...response(transcript, "length"),
    usage: {
      completion_tokens: 12000,
      completion_tokens_details: { reasoning_tokens: 9500, extra: key },
    },
  });
  await expect(summarize(transcript)).rejects.toMatchObject({
    code: "LLM_BAD_OUTPUT",
    status: 502,
  });
  expect(create).toHaveBeenCalledTimes(1);
  const info = vi.mocked(console.info).mock.calls;
  expect(info).toHaveLength(1);
  expect(JSON.parse(info[0][0])).toMatchObject({
    attempt: 1,
    finishReason: "length",
    usage: {
      completion_tokens: 12000,
      completion_tokens_details: { reasoning_tokens: 9500 },
    },
  });
  const logs = JSON.stringify([info, vi.mocked(console.error).mock.calls]);
  expect(logs).not.toContain(key);
  expect(logs).not.toContain(transcript);
});

it.each([
  response(json, "content_filter"),
  response(json, "error"),
  response(null),
  response(""),
  response("  "),
  { choices: [] },
])(
  "rejects unsuccessful or empty responses immediately (%#)",
  async (value) => {
    create.mockResolvedValue(value);
    await expect(summarize(transcript)).rejects.toMatchObject({
      code: "LLM_BAD_OUTPUT",
      status: 502,
    });
    expect(create).toHaveBeenCalledTimes(1);
  },
);

it.each(["{", "{}", '{"summary":" ","tasks":[]}'])(
  "repeats the identical request once after %s",
  async (bad) => {
    create
      .mockResolvedValueOnce(response(bad))
      .mockResolvedValueOnce(response(json));
    const onAttempt = vi.fn();
    await expect(summarize(transcript, onAttempt)).resolves.toEqual(result);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0]).toBe(create.mock.calls[1][0]);
    expect(onAttempt.mock.calls).toEqual([
      [{ cost: usage.cost, sourcesDropped: 0 }],
      [{ cost: usage.cost, sourcesDropped: 0 }],
    ]);
    expect(JSON.parse(vi.mocked(console.info).mock.calls[1][0])).toMatchObject({
      attempt: 2,
    });
  },
);

it.each([
  "bad",
  "{}",
  '{"summary":"Итог.","tasks":[]}',
  '{"summary":["- ","• ","  "],"tasks":[]}',
])("stops after two invalid responses (%s)", async (bad) => {
  create.mockResolvedValue(response(bad));
  await expect(summarize(transcript)).rejects.toMatchObject({
    code: "LLM_BAD_OUTPUT",
  });
  expect(create).toHaveBeenCalledTimes(2);
});

function apiError(status: number) {
  return new APIError(status, {}, transcript + key, new Headers());
}
it.each([
  [
    new RateLimitError(429, {}, undefined, new Headers()),
    "LLM_RATE_LIMITED",
    503,
  ],
  [new APIConnectionError({}), "LLM_UNAVAILABLE", 504],
  [new APIConnectionTimeoutError(), "LLM_UNAVAILABLE", 504],
  [apiError(402), "LLM_UNAVAILABLE", 504],
  [apiError(500), "LLM_UNAVAILABLE", 504],
  [apiError(529), "LLM_UNAVAILABLE", 504],
  [apiError(401), "INTERNAL", 500],
  [apiError(403), "INTERNAL", 500],
  [new Error("unknown"), "INTERNAL", 500],
] as const)(
  "maps SDK failures without retrying (%#)",
  async (cause, code, status) => {
    create.mockRejectedValue(cause);
    const failure = summarize(transcript);
    await expect(failure).rejects.toBeInstanceOf(AppError);
    await expect(failure).rejects.toMatchObject({ code, status, cause });
    expect(create).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      JSON.stringify({
        event: "summarize",
        code,
        status,
        causeName: cause.name,
        upstreamStatus: cause instanceof APIError ? cause.status : undefined,
      }),
    );
  },
);

it("logs only metrics and safe error fields", async () => {
  create
    .mockResolvedValueOnce({
      ...response(transcript + key),
      usage: { ...usage, extra: key },
    })
    .mockRejectedValueOnce(apiError(401));
  await expect(summarize(transcript)).rejects.toMatchObject({
    code: "INTERNAL",
  });
  const info = vi.mocked(console.info).mock.calls;
  expect(info).toHaveLength(1);
  expect(JSON.parse(info[0][0])).toEqual({
    event: "summarize",
    model: "test-model",
    chars: transcript.length,
    ms: expect.any(Number),
    finishReason: "stop",
    usage,
    sourcesDropped: 0,
    attempt: 1,
  });
  expect(JSON.parse(vi.mocked(console.error).mock.calls[0][0])).toMatchObject({
    code: "INTERNAL",
    status: 500,
    upstreamStatus: 401,
    causeName: apiError(401).name,
  });
  const logs = JSON.stringify([info, vi.mocked(console.error).mock.calls]);
  expect(logs).not.toContain(transcript);
  expect(logs).not.toContain(key);
});

it("discards unexpected text in provider metrics", async () => {
  create.mockResolvedValue({
    ...response(json, transcript),
    usage: { ...usage, prompt_tokens: key },
  });
  await expect(summarize(transcript)).rejects.toMatchObject({
    code: "LLM_BAD_OUTPUT",
  });
  const logs = JSON.stringify(vi.mocked(console.info).mock.calls);
  expect(logs).not.toContain(transcript);
  expect(logs).not.toContain(key);
});

it("retries missing evidence but only filters invented fragments after parsing", async () => {
  const output = (sources: string[]) => ({
    summary: ["Итог"],
    tasks: [{ title: "Задача", assignee: null, dueDate: null, sources }],
  });
  create
    .mockResolvedValueOnce(response(JSON.stringify(output([]))))
    .mockResolvedValueOnce(response(JSON.stringify(output(["вымысел"]))));
  const metrics = vi.fn();
  expect(await summarize(transcript, metrics)).toEqual(output([]));
  expect(create).toHaveBeenCalledTimes(2);
  expect(metrics).toHaveBeenLastCalledWith({
    cost: usage.cost,
    sourcesDropped: 1,
  });
  expect(
    JSON.parse(vi.mocked(console.info).mock.calls[1][0]).sourcesDropped,
  ).toBe(1);
});

it("cleans bullets and discards empty items before validating the summary", async () => {
  create.mockResolvedValue(
    response(
      JSON.stringify({
        summary: ["  - Готово. ", "", "1)", "• Ещё пункт."],
        tasks: [],
      }),
    ),
  );
  await expect(summarize(transcript)).resolves.toEqual({
    summary: ["Готово.", "Ещё пункт."],
    tasks: [],
  });
  expect(create).toHaveBeenCalledTimes(1);
});

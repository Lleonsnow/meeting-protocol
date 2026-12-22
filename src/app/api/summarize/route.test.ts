// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { summarize } from "@/lib/llm/summarize";
import {
  ApiErrorSchema,
  MeetingSummarySchema,
  type ErrorCode,
} from "@/lib/schemas";

vi.mock("@/lib/llm/summarize");

const max = 10;
const limitBytes = max * 4 + 1024;
const key = "test-key";
const transcript = "секрет";
const valid = JSON.stringify({ transcript });
const tooLong = "Текст слишком длинный. Сократите его до 10 символов";
const invalid = "Проверьте текст встречи и отправьте его ещё раз";
const internal = "Не удалось подготовить резюме. Попробуйте ещё раз";

beforeEach(() => {
  vi.resetModules();
  vi.mocked(summarize).mockReset();
  vi.stubEnv("LLM_API_KEY", key);
  vi.stubEnv("MAX_TRANSCRIPT_CHARS", String(max));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function request(body: string, length?: number) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (length !== undefined) headers.set("Content-Length", String(length));
  return new Request("http://localhost/api/summarize", {
    method: "POST",
    body,
    headers,
  });
}

async function post(input: Request, status: number) {
  const { POST } = await import("./route");
  const response = await POST(input);
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response.json();
}

async function expectError(
  input: Request,
  status: number,
  code: ErrorCode,
  message: string,
) {
  const body = await post(input, status);
  expect(body).toEqual({ error: { code, message } });
  expect(ApiErrorSchema.safeParse(body).success).toBe(true);
}

it("allows both exact limits and trims before checking length and summarizing", async () => {
  const text = "а".repeat(max);
  const result = { summary: ["Итоги встречи"], tasks: [] };
  vi.mocked(summarize).mockResolvedValue(result);
  const body = await post(
    request(JSON.stringify({ transcript: " " + text + "\n" }), limitBytes),
    200,
  );
  expect(MeetingSummarySchema.parse(body)).toEqual(result);
  expect(summarize).toHaveBeenCalledExactlyOnceWith(text);
});

it.each([
  "{",
  "null",
  "[]",
  "42",
  "{}",
  '{"transcript":123}',
  '{"transcript":null}',
])("rejects malformed input %s", async (body) => {
  await expectError(request(body), 400, "INVALID_REQUEST", invalid);
  expect(summarize).not.toHaveBeenCalled();
});

it.each(["", "   \n"])(
  "distinguishes blank transcript %j without a key",
  async (transcript) => {
    vi.stubEnv("LLM_API_KEY", undefined);
    await expectError(
      request(JSON.stringify({ transcript })),
      400,
      "EMPTY_TRANSCRIPT",
      "Вставьте текст встречи, чтобы получить резюме",
    );
    expect(summarize).not.toHaveBeenCalled();
  },
);

it("checks trimmed length without Content-Length", async () => {
  await expectError(
    request(JSON.stringify({ transcript: "x".repeat(max + 1) })),
    413,
    "TRANSCRIPT_TOO_LONG",
    tooLong,
  );
  expect(summarize).not.toHaveBeenCalled();
});

it("rejects excessive Content-Length before reading even malformed JSON", async () => {
  const input = request("{", limitBytes + 1);
  await expectError(input, 413, "TRANSCRIPT_TOO_LONG", tooLong);
  expect(input.bodyUsed).toBe(false);
  expect(summarize).not.toHaveBeenCalled();
});

it.each([
  [
    "LLM_RATE_LIMITED",
    503,
    "Сервис сейчас перегружен. Попробуйте через минуту",
  ],
  [
    "LLM_UNAVAILABLE",
    504,
    "Не удалось связаться с сервисом обработки. Попробуйте ещё раз",
  ],
  [
    "LLM_BAD_OUTPUT",
    502,
    "Не получилось разобрать встречу. Попробуйте ещё раз",
  ],
  ["INTERNAL", 500, internal],
] as const)(
  "returns the public message for %s",
  async (code, status, message) => {
    const { AppError } = await import("@/lib/errors");
    vi.mocked(summarize).mockRejectedValue(
      new AppError(code, { cause: new Error("private") }),
    );
    await expectError(request(valid), status, code, message);
  },
);

it("logs unexpected errors without exposing the transcript or key", async () => {
  vi.mocked(summarize).mockRejectedValue(
    new Error(`Unexpected failure: ${transcript} ${key}`),
  );
  await expectError(request(valid), 500, "INTERNAL", internal);
  const logs = JSON.stringify(vi.mocked(console.error).mock.calls);
  expect(logs).toContain("Error: Unexpected failure");
  expect(logs).not.toContain(transcript);
  expect(logs).not.toContain(key);
});

it("reports a missing key only in the server log", async () => {
  vi.stubEnv("LLM_API_KEY", undefined);
  await expectError(request(valid), 500, "INTERNAL", internal);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("LLM_API_KEY is required"),
  );
  expect(summarize).not.toHaveBeenCalled();
});

it("returns the deadline message with the existing unavailable code", async () => {
  const { ModelDeadlineError } = await import("@/lib/errors");
  vi.mocked(summarize).mockRejectedValue(
    new ModelDeadlineError(new Error("private")),
  );
  await expectError(
    request(valid),
    504,
    "LLM_UNAVAILABLE",
    "Модель не ответила вовремя. Попробуйте ещё раз или сократите текст",
  );
});

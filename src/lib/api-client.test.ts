import { afterEach, expect, it, vi } from "vitest";
import { requestSummary } from "./api-client";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([5000, 25000, 55000])(
  "allows 10 extra seconds after a %i ms model deadline",
  async (deadlineMs) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>(
      (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const pending = requestSummary(
      "Запись",
      new AbortController().signal,
      deadlineMs,
    );
    const signal = fetchMock.mock.calls[0][1]?.signal;
    await vi.advanceTimersByTimeAsync(deadlineMs + 9999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    await expect(pending).resolves.toEqual({
      error: {
        code: "LLM_UNAVAILABLE",
        message: "Время ожидания истекло. Попробуйте ещё раз",
      },
    });
  },
);

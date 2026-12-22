import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { SAMPLE_TRANSCRIPT } from "@/lib/sample-transcript";
import { errors } from "@/lib/errors";
import { toMarkdown } from "@/lib/to-markdown";
import { MeetingForm } from "./meeting-form";

const fetchMock = vi.fn<typeof fetch>();
const draftKey = "meeting-summarizer:draft";
const result = {
  summary: "Итог встречи",
  tasks: [
    {
      title: "Подготовить макет",
      assignee: "Аня",
      dueDate: "завтра",
      sources: ["Аня подготовит макет", "Срок завтра"],
    },
    {
      title: "Обновить документацию",
      assignee: null,
      dueDate: null,
      sources: [],
    },
  ],
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function setup(maxChars = 50000) {
  const view = render(<MeetingForm maxChars={maxChars} />);
  const field = screen.getByRole("textbox", { name: "Текст встречи" });
  const edit = (value: string) =>
    fireEvent.change(field, { target: { value } });
  const button = screen.getByRole("button", { name: "Сделать резюме" });
  const submit = () => fireEvent.click(button);
  return { ...view, field, edit, button, submit };
}

it.each(["", "   \n"])(
  "rejects blank input %j and resets the message on edit",
  (text) => {
    const { field, edit, submit } = setup();
    edit(text);
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      errors.EMPTY_TRANSCRIPT.message,
    );
    expect(field).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    edit("а");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  },
);

function hang() {
  fetchMock.mockImplementation(
    (_url, options) =>
      new Promise((_, reject) => {
        options?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      }),
  );
}

it("blocks duplicate submissions and cancels on unmount", () => {
  hang();
  const { button, field, edit, submit, unmount, container } = setup();
  edit("Встреча");
  submit();
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent("Анализируем встречу…");
  expect(
    container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
  ).toBeInTheDocument();
  submit();
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  unmount();
  expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

it("times out after 65 seconds", async () => {
  vi.useFakeTimers();
  hang();
  const { edit, submit } = setup();
  edit("Текст");
  submit();
  await act(() => vi.advanceTimersByTimeAsync(65000));
  expect(screen.getByRole("alert")).toHaveTextContent("Время ожидания истекло");
});

it("submits by keyboard, focuses the result and shows only known task details", async () => {
  fetchMock.mockResolvedValue(Response.json(result));
  const { field, edit } = setup();
  edit("  Текст  ");
  fireEvent.keyDown(field, { key: "Enter", metaKey: true });
  expect(
    await screen.findByRole("heading", { level: 2, name: "Резюме встречи" }),
  ).toHaveFocus();
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/summarize",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ transcript: "Текст" }),
    }),
  );
  expect(screen.getByText(result.summary)).toBeVisible();
  expect(screen.getByRole("heading", { name: "Задачи (2)" })).toBeVisible();
  const [first, second] = screen.getAllByRole("listitem");
  expect(within(first).getByText("Аня")).toBeVisible();
  expect(within(first).getByText("Срок: завтра")).toBeVisible();
  expect(first.querySelectorAll('[data-slot="badge"]')).toHaveLength(2);
  expect(second.querySelector('[data-slot="badge"]')).toBeNull();
  fireEvent.click(within(first).getByText("Источник"));
  for (const source of result.tasks[0].sources) {
    expect(within(first).getByText(source)).toBeVisible();
  }
  expect(within(second).queryByText("Источник")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Очистить"));
  expect(screen.queryByText(result.summary)).not.toBeInTheDocument();
  expect(field).toHaveValue("");
});

it("shows the no-tasks message and reports clipboard success and failure", async () => {
  const empty = { ...result, tasks: [] };
  const writeText = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error());
  vi.stubGlobal("navigator", {
    platform: "MacIntel",
    clipboard: { writeText },
  });
  const success = vi.spyOn(toast, "success").mockReturnValue(1);
  const failure = vi.spyOn(toast, "error").mockReturnValue(2);
  fetchMock.mockResolvedValue(Response.json(empty));
  const { edit, submit } = setup();
  expect(screen.getByText("⌘+Enter")).toBeVisible();
  edit("Текст");
  submit();
  expect(
    await screen.findByText("На встрече не обсуждали конкретных задач"),
  ).toBeVisible();
  const copy = screen.getByText("Скопировать как Markdown");
  await act(async () => {
    fireEvent.click(copy);
  });
  expect(writeText).toHaveBeenCalledWith(toMarkdown(empty));
  expect(success).toHaveBeenCalledWith("Скопировано");
  await act(async () => {
    fireEvent.click(copy);
  });
  expect(failure).toHaveBeenCalled();
});

it.each(["Текст", "Новый текст"])(
  "retries with the current transcript %s",
  async (text) => {
    const message = "Сервис занят. Повторите позже";
    fetchMock
      .mockResolvedValueOnce(
        Response.json(
          { error: { code: "LLM_RATE_LIMITED", message } },
          { status: 503 },
        ),
      )
      .mockResolvedValueOnce(Response.json(result));
    const { field, edit, submit } = setup();
    edit("Текст");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(field).toHaveValue("Текст");
    edit(text);
    fireEvent.click(screen.getByText("Повторить"));
    expect(await screen.findByText(result.summary)).toBeVisible();
    expect(fetchMock.mock.calls[1][1]?.body).toBe(
      JSON.stringify({ transcript: text }),
    );
  },
);

it("explains a network failure", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"));
  const { edit, submit } = setup();
  edit("Текст");
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Нет соединения с интернетом. Проверьте подключение и попробуйте ещё раз",
  );
});

it.each([
  new Response("<html>"),
  Response.json({}),
  Response.json(
    { error: { code: "bad", message: "private" } },
    { status: 500 },
  ),
])("rejects unexpected responses %#", async (response) => {
  fetchMock.mockResolvedValue(response);
  const { edit, submit } = setup();
  edit("Текст");
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    errors.INTERNAL.message,
  );
});

it("blocks over-limit input including keyboard submission", () => {
  const { button, edit, field } = setup(3);
  edit("Абвг");
  expect(button).toBeDisabled();
  expect(screen.getByText("4 / 3")).toHaveClass("text-destructive");
  expect(screen.getByRole("alert")).toHaveTextContent("до 3 символов");
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("restores the draft, debounces edits and removes the draft on clear", () => {
  vi.useFakeTimers();
  localStorage.setItem(draftKey, "Черновик");
  const { field, edit } = setup();
  expect(field).toHaveValue("Черновик");
  edit("А");
  vi.advanceTimersByTime(300);
  edit("Б");
  vi.advanceTimersByTime(499);
  expect(localStorage.getItem(draftKey)).toBe("Черновик");
  vi.advanceTimersByTime(1);
  expect(localStorage.getItem(draftKey)).toBe("Б");
  fireEvent.click(screen.getByText("Очистить"));
  expect(localStorage.getItem(draftKey)).toBeNull();
});

it("inserts the shared sample without browser storage", () => {
  vi.stubGlobal("localStorage", undefined);
  const { field } = setup();
  fireEvent.click(screen.getByText("Вставить пример"));
  expect(field).toHaveValue(SAMPLE_TRANSCRIPT);
});

it("keeps the previous result while editing until the next submission", async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json({ ...result, summary: "Новый итог" }));
  const { edit, submit } = setup();
  edit("Исходный текст");
  submit();
  await screen.findByText(result.summary);
  edit("Правка");
  expect(screen.getByText(result.summary)).toBeVisible();
  expect(
    screen.getByText(
      "Текст изменён — нажмите «Сделать резюме», чтобы обновить",
    ),
  ).toBeVisible();
  edit("Исходный текст");
  expect(screen.queryByText(/Текст изменён/)).not.toBeInTheDocument();
  edit("Правка");
  submit();
  expect(await screen.findByText("Новый итог")).toBeVisible();
  expect(screen.queryByText(result.summary)).not.toBeInTheDocument();
});

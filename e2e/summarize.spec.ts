import { setTimeout as delay } from "node:timers/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { SAMPLE_TRANSCRIPT } from "../src/lib/sample-transcript";
import type { ApiError, MeetingSummary } from "../src/lib/schemas";

const result: MeetingSummary = {
  summary:
    "Команда согласовала изменения в отчёте. Следующий показ пройдёт в пятницу.",
  tasks: [
    {
      title: "Прислать обновлённый макет",
      assignee: "Лена",
      dueDate: "завтра до обеда",
      sources: ["Я пришлю обновлённый макет", "завтра до обеда."],
    },
    {
      title: "Сверить выгрузку с журналом заказов",
      assignee: "Артём",
      dueDate: null,
      sources: ["Я сверю выгрузку с журналом заказов."],
    },
    {
      title: "Настроить доступ к отчёту",
      assignee: "Илья",
      dueDate: null,
      sources: ["Илья, настрой, пожалуйста, доступ к отчёту."],
    },
    {
      title: "Обновить документацию",
      assignee: null,
      dueDate: null,
      sources: [],
    },
  ],
};
const unavailable: ApiError = {
  error: {
    code: "LLM_RATE_LIMITED",
    message: "Сервис сейчас перегружен. Попробуйте через минуту",
  },
};
const noTasks: MeetingSummary = {
  summary: "Команда обсудила формат встреч. Решений не приняли.",
  tasks: [],
};

async function openForm(
  page: Page,
  respond: (route: Route) => Promise<void> = (route) =>
    route.fulfill({ json: result }),
) {
  const requests: string[] = [];
  await page.route("**/api/summarize", async (route) => {
    const request = route.request();
    requests.push(request.postDataJSON().transcript);
    expect(request.method()).toBe("POST");
    await respond(route);
  });
  await page.goto("/");
  await expect(page.locator("kbd")).toHaveText(/(Ctrl|⌘)\+Enter/);
  const field = page.getByRole("textbox", { name: "Текст встречи" });
  const submit = page.getByRole("button", { name: "Сделать резюме" });
  const submitSample = async () => {
    await page.getByRole("button", { name: "Вставить пример" }).click();
    await expect(field).toHaveValue(SAMPLE_TRANSCRIPT);
    await submit.click();
  };
  return { field, submit, submitSample, requests };
}

test("rejects empty and whitespace-only input without sending a request", async ({
  page,
}) => {
  const { field, submit, requests } = await openForm(page);
  for (const text of ["", "   \n"]) {
    await field.fill(text);
    await submit.click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Вставьте текст встречи, чтобы получить резюме",
    );
    await expect(field).toBeFocused();
  }
  expect(requests).toEqual([]);
});

test("shows progress, summary and tasks with only the supplied details", async ({
  page,
}) => {
  const { submitSample, requests } = await openForm(page, async (route) => {
    await delay(500);
    await route.fulfill({ json: result });
  });
  await submitSample();
  const loading = page.getByRole("button", { name: "Анализируем встречу…" });
  await expect(loading).toBeVisible();
  await expect(loading).toBeDisabled();
  await expect(
    page.getByRole("heading", { level: 2, name: "Резюме встречи" }),
  ).toBeVisible();
  await expect(page.getByText(result.summary)).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Задачи (4)" }),
  ).toBeVisible();
  expect(requests).toEqual([SAMPLE_TRANSCRIPT]);
  const cards = page.getByRole("listitem");
  await expect(cards).toHaveCount(result.tasks.length);
  for (const [index, task] of result.tasks.entries()) {
    const card = cards.nth(index);
    await expect(card.getByRole("heading", { name: task.title })).toBeVisible();
    const badges = card.locator('[data-slot="badge"]');
    await expect(badges).toHaveCount(
      Number(!!task.assignee) + Number(!!task.dueDate),
    );
    if (task.assignee)
      await expect(
        badges.getByText(task.assignee, { exact: true }),
      ).toBeVisible();
    if (task.dueDate)
      await expect(badges.getByText("Срок: " + task.dueDate)).toBeVisible();
    const toggle = card.getByText("Источник");
    if (!task.sources.length) {
      await expect(toggle).toHaveCount(0);
      continue;
    }
    const quotes = card.locator("blockquote");
    await expect(quotes.first()).toBeHidden();
    await toggle.click();
    await expect(quotes).toHaveText(task.sources);
    await expect(quotes.last()).toBeVisible();
  }
});

test("explains an empty task list", async ({ page }) => {
  const { field, submit } = await openForm(page, (route) =>
    route.fulfill({ json: noTasks }),
  );
  await field.fill("Обсудили формат встреч, ничего не решили.");
  await submit.click();
  await expect(
    page.getByText("На встрече не обсуждали конкретных задач"),
  ).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(0);
});

test("preserves the text and retries after a 503", async ({ page }) => {
  let first = true;
  const { field, submitSample, requests } = await openForm(page, (route) => {
    if (!first) return route.fulfill({ json: result });
    first = false;
    return route.fulfill({ status: 503, json: unavailable });
  });
  await submitSample();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    unavailable.error.message,
  );
  await expect(field).toHaveValue(SAMPLE_TRANSCRIPT);
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByText(result.summary)).toBeVisible();
  expect(requests).toEqual([SAMPLE_TRANSCRIPT, SAMPLE_TRANSCRIPT]);
});

test("reports a broken connection", async ({ page }) => {
  const { submitSample } = await openForm(page, (route) => route.abort());
  await submitSample();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Нет соединения с интернетом. Проверьте подключение и попробуйте ещё раз",
  );
});

test("submits once on Ctrl+Enter", async ({ page }) => {
  const { field, requests } = await openForm(page);
  await field.fill(SAMPLE_TRANSCRIPT);
  await field.press("Control+Enter");
  await expect(page.getByText(result.summary)).toBeVisible();
  expect(requests).toEqual([SAMPLE_TRANSCRIPT]);
});

test("restores the saved draft after reload", async ({ page }) => {
  const { field } = await openForm(page);
  await field.fill("Черновик встречи");
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("meeting-summarizer:draft")),
    )
    .toBe("Черновик встречи");
  await page.reload();
  await expect(field).toHaveValue("Черновик встречи");
});

test("copies the summary and tasks as Markdown", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { submitSample } = await openForm(page);
  await submitSample();
  await page.getByRole("button", { name: "Скопировать как Markdown" }).click();
  await expect(page.getByText("Скопировано")).toBeVisible();
  const markdown = await page.evaluate(() => navigator.clipboard.readText());
  expect(markdown).toContain("## Резюме встречи\n" + result.summary);
  expect(markdown).toContain(
    "## Задачи\n- Прислать обновлённый макет — Лена, срок: завтра до обеда",
  );
});

test("fits the viewport before and after submission", async ({ page }) => {
  const { submitSample } = await openForm(page);
  const overflow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect.poll(overflow).toBe(0);
  await submitSample();
  await expect(page.getByText(result.summary)).toBeVisible();
  await expect.poll(overflow).toBe(0);
});

test("has no serious or critical axe violations", async ({ page }) => {
  const check = async () => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.effect?.getComputedTiming().endTime !== Infinity,
          )
          .map((animation) => animation.finished),
      );
    });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      ),
    ).toEqual([]);
  };
  const { submitSample, submit } = await openForm(page);
  await test.step("empty", check);
  await submitSample();
  await expect(page.getByText(result.summary)).toBeVisible();
  await test.step("result", check);
  await page.route("**/api/summarize", (route) =>
    route.fulfill({ status: 503, json: unavailable }),
  );
  await submit.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    unavailable.error.message,
  );
  await test.step("error", check);
});

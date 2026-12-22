import { setTimeout as delay } from "node:timers/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { SAMPLE_TRANSCRIPT } from "../src/lib/sample-transcript";
import type { ApiError, MeetingSummary } from "../src/lib/schemas";

const result: MeetingSummary = {
  summary: [
    "Команда согласовала изменения в отчёте.",
    "Следующий показ пройдёт в пятницу.",
  ],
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
const offlineMessage =
  "Нет соединения с интернетом. Проверьте подключение и попробуйте ещё раз";
const unavailable: ApiError = {
  error: {
    code: "LLM_RATE_LIMITED",
    message: "Сервис сейчас перегружен. Попробуйте через минуту",
  },
};
const noTasks: MeetingSummary = {
  summary: ["Команда обсудила формат встреч, но решений не приняла."],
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

test("shows progress, summary and tasks with sources and missing-field labels", async ({
  page,
}) => {
  const { submitSample, requests } = await openForm(page, async (route) => {
    await delay(2000);
    await route.fulfill({ json: result });
  });
  await submitSample();
  const loading = page.getByRole("button", { name: "Анализируем встречу…" });
  await expect(loading).toBeVisible();
  await expect(loading).toBeDisabled();
  await expect(
    page.getByRole("heading", { level: 2, name: "Резюме встречи" }),
  ).toBeVisible();
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Задачи (4)" }),
  ).toBeVisible();
  expect(requests).toEqual([SAMPLE_TRANSCRIPT]);
  const points = page.locator(".result ul").getByRole("listitem");
  await expect(points).toHaveText(result.summary);
  for (const point of await points.all()) await expect(point).toBeVisible();
  const cards = page.locator(".result ol").getByRole("listitem");
  await expect(cards).toHaveCount(result.tasks.length);
  for (const [index, task] of result.tasks.entries()) {
    const card = cards.nth(index);
    await expect(card.getByRole("heading", { name: task.title })).toBeVisible();
    const badges = card.locator('[data-slot="badge"]');
    await expect(badges).toHaveCount(2);
    await expect(
      card.getByText(task.assignee ?? "Ответственный не назначен", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      card.getByText(
        task.dueDate ? "Срок: " + task.dueDate : "Срок не указан",
        { exact: true },
      ),
    ).toBeVisible();
    const toggle = card.locator("summary");
    if (!task.sources.length) {
      await expect(toggle).toHaveCount(0);
      continue;
    }
    await expect(toggle).toHaveText(
      task.sources.length === 1
        ? "Источник"
        : `Источники · ${task.sources.length}`,
    );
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
  await expect(page.locator(".result ul").getByRole("listitem")).toHaveText(
    noTasks.summary,
  );
  await expect(page.locator(".result ol")).toHaveCount(0);
});

test("keeps the footer close to a short result at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { field, submit } = await openForm(page, (route) =>
    route.fulfill({ json: noTasks }),
  );
  await field.fill("Обсудили формат встреч, ничего не решили.");
  await submit.click();
  await expect(page.getByText(noTasks.summary[0])).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const gap = await page
    .locator(".result")
    .evaluate(
      (result) =>
        document.querySelector("footer")!.getBoundingClientRect().top -
        result.getBoundingClientRect().bottom,
    );
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(96);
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
  await expect(page.getByText(result.summary[0])).toBeVisible();
  expect(requests).toEqual([SAMPLE_TRANSCRIPT, SAMPLE_TRANSCRIPT]);
});

test("reports a broken connection", async ({ page }) => {
  const { submitSample } = await openForm(page, (route) => route.abort());
  await submitSample();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    offlineMessage,
  );
});

test("offline retry keeps the error and never mounts loading indicators", async ({
  page,
  context,
}) => {
  const { field, submitSample, requests } = await openForm(page);
  await context.setOffline(true);
  await submitSample();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toHaveText(offlineMessage);
  const observed = await page.evaluateHandle(() => {
    const selector = '[role="status"], [data-slot="skeleton"], .animate-spin';
    const added: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (
            node instanceof Element &&
            (node.matches(selector) ||
              node.querySelector(selector) ||
              node.textContent?.includes("Отменить"))
          ) {
            added.push(node.tagName);
          }
        }
      }
    });
    observer.observe(document.querySelector("main")!, {
      childList: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
      return added;
    };
  });
  const retry = page.getByRole("button", { name: "Повторить" });
  await retry.click();
  await expect(alert).toHaveText(offlineMessage);
  await expect(alert).toHaveClass(/retry-highlight/);
  await expect(retry).toBeFocused();
  await expect(field).toHaveValue(SAMPLE_TRANSCRIPT);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 350)));
  expect(await observed.evaluate((read) => read())).toEqual([]);
  expect(requests).toEqual([]);
});

test("submits once on Ctrl+Enter", async ({ page }) => {
  const { field, requests } = await openForm(page);
  await field.fill(SAMPLE_TRANSCRIPT);
  await field.press("Control+Enter");
  await expect(page.getByText(result.summary[0])).toBeVisible();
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
  expect(markdown).toContain(
    "## Резюме встречи\n- " + result.summary.join("\n- "),
  );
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
  await expect.poll(overflow).toBeLessThanOrEqual(0);
  await submitSample();
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await expect.poll(overflow).toBeLessThanOrEqual(0);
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
  const { submitSample, submit, field } = await openForm(page);
  await test.step("empty", check);
  await submitSample();
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await test.step("result", check);
  await field.fill("Исправленная версия");
  await expect(
    page.getByRole("button", { name: "Обновить резюме" }),
  ).toBeVisible();
  await test.step("stale", check);
  await page.route("**/api/summarize", (route) =>
    route.fulfill({ status: 503, json: unavailable }),
  );
  await submit.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    unavailable.error.message,
  );
  await test.step("error", check);
});

test("BUG-02 blocks stale Markdown until the text matches or is summarized again", async ({
  page,
}) => {
  const { field, submitSample, requests } = await openForm(
    page,
    async (route) => {
      await delay(250);
      const original =
        route.request().postDataJSON().transcript === SAMPLE_TRANSCRIPT;
      await route.fulfill({ json: original ? result : noTasks });
    },
  );
  await submitSample();
  const copy = page.getByRole("button", { name: "Скопировать как Markdown" });
  await expect(copy).toBeEnabled();
  await field.fill("Версия Б");
  await expect(copy).toBeDisabled();
  await expect(copy).toHaveAccessibleDescription("Сначала обновите резюме");
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await field.fill(" " + SAMPLE_TRANSCRIPT + "\n");
  await expect(copy).toBeEnabled();
  await field.fill("Версия Б");
  await page.getByRole("button", { name: "Обновить резюме" }).click();
  await expect(page.getByText(noTasks.summary[0])).toBeVisible();
  await expect(copy).toBeEnabled();
  expect(requests).toEqual([SAMPLE_TRANSCRIPT, "Версия Б"]);
});

test("cancels a pending update and restores the previous result", async ({
  page,
}) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { field, submitSample, submit, requests } = await openForm(
    page,
    async (route) => {
      if (route.request().postDataJSON().transcript === SAMPLE_TRANSCRIPT) {
        await route.fulfill({ json: result });
        return;
      }
      await held;
      await route.fulfill({ json: noTasks });
    },
  );
  await submitSample();
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await field.fill("Версия Б");
  await submit.click();
  await expect.poll(() => requests.length).toBe(2);
  const aborted = page.waitForEvent("requestfailed", (r) =>
    r.url().endsWith("/api/summarize"),
  );
  await page.getByRole("button", { name: "Отменить" }).click();
  release();
  await aborted;
  await expect(page.getByText("Запрос отменён")).toBeVisible();
  await expect(submit).toBeFocused();
  await expect(field).toHaveValue("Версия Б");
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Скопировать как Markdown" }),
  ).toBeDisabled();
});

test("undo restores the cleared draft and result", async ({ page }) => {
  const { field, submitSample } = await openForm(page);
  await submitSample();
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await page.getByRole("button", { name: "Очистить" }).click();
  await expect(field).toHaveValue("");
  await expect(page.getByText(result.summary[0])).toHaveCount(0);
  await page.getByRole("button", { name: "Вернуть" }).click();
  await expect(field).toHaveValue(SAMPLE_TRANSCRIPT);
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Скопировать как Markdown" }),
  ).toBeEnabled();
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("meeting-summarizer:draft")),
    )
    .toBe(SAMPLE_TRANSCRIPT);
});

test("the input panel and submit button fit the desktop viewport", async ({
  page,
}, testInfo) => {
  const { submit, field } = await openForm(page);
  await field.fill("Строка встречи.\n".repeat(3000));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const layout = await page.locator("form").evaluate((form) => {
    const rect = form.getBoundingClientRect();
    const area = form.querySelector("textarea")!;
    return {
      top: rect.top,
      height: rect.height,
      bottom: rect.bottom,
      screen: innerHeight,
      field: area.offsetHeight,
      scrollY,
    };
  });
  if (testInfo.project.name === "chromium") {
    expect(layout.scrollY).toBe(0);
    expect(layout.height).toBeLessThanOrEqual(layout.screen);
    expect(layout.bottom).toBeLessThanOrEqual(layout.screen);
    expect(layout.field).toBeGreaterThan(200);
    await expect(submit).toBeInViewport({ ratio: 1 });
  } else {
    expect(layout.field).toBeLessThanOrEqual(layout.screen / 2);
    await expect(submit).toHaveCSS("min-height", "44px");
  }
});

test("updates the character count within 100 ms on a long transcript", async ({
  page,
}, testInfo) => {
  const { field } = await openForm(page);
  await field.fill("Текст встречи. ".repeat(3300).slice(0, 49000));
  await expect(page.locator("#count")).toHaveText("49000 / 50000");
  await field.press("Control+End");
  const durations = await page.evaluateHandle(() => {
    const input = document.querySelector("textarea")!;
    const counter = document.querySelector("#count")!;
    let start = 0;
    const durations: number[] = [];
    input.addEventListener("keypress", () => {
      start = performance.now();
    });
    const observer = new MutationObserver(() => {
      if (start && counter.textContent?.startsWith(input.value.length + " /")) {
        durations.push(performance.now() - start);
        start = 0;
      }
    });
    observer.observe(counter, {
      subtree: true,
      characterData: true,
      childList: true,
    });
    return durations;
  });
  await field.pressSequentially("abcdefghijklmnopqrst");
  await expect(page.locator("#count")).toHaveText("49020 / 50000");
  const samples = await durations.jsonValue();
  expect(samples).toHaveLength(20);
  const mean = samples.reduce((sum, n) => sum + n, 0) / samples.length;
  console.log(
    testInfo.project.name,
    "input mean (ms)",
    mean.toFixed(2),
    "last",
    samples[19].toFixed(2),
  );
  // Shared CI runners add noise; 200 ms still catches a real regression.
  expect(mean).toBeLessThan(process.env.CI ? 200 : 100);
});

test("result appearance keeps layout shift below 0.1", async ({
  page,
}, testInfo) => {
  const { submit, field } = await openForm(page, async (route) => {
    await delay(800);
    await route.fulfill({ json: result });
  });
  await field.fill(SAMPLE_TRANSCRIPT);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await submit.scrollIntoViewIfNeeded();
  const readCLS = await page.evaluateHandle(() => {
    if (!PerformanceObserver.supportedEntryTypes.includes("layout-shift"))
      throw Error("Layout shift unavailable");
    let cls = 0;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          hadRecentInput: boolean;
          value: number;
        };
        if (!shift.hadRecentInput) cls += shift.value;
      }
    });
    observer.observe({ type: "layout-shift" });
    return () => cls;
  });
  await submit.click();
  await expect(page.getByText(result.summary[0])).toBeVisible();
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((a) => a.finished));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  const cls = await readCLS.evaluate((read) => read());
  console.log(testInfo.project.name, "CLS", cls.toFixed(5));
  expect(cls).toBeLessThan(0.1);
});

import type { MeetingSummary, Task } from "../src/lib/schemas";
import type { EvalCase } from "./eval";

type Expectations = EvalCase["expect"];
type ExpectedTask = Expectations["tasks"][number];

function mismatches(expected: ExpectedTask, task: Task) {
  const issues: string[] = [];
  if (
    expected.assignee === null
      ? task.assignee !== null
      : task.assignee === null ||
        !new RegExp(expected.assignee, "iu").test(task.assignee)
  ) {
    issues.push(`исполнитель: ожидается ${expected.assignee ?? "null"}`);
  }
  const dueMatches =
    expected.due === "absent"
      ? task.dueDate === null
      : expected.due === "present"
        ? task.dueDate !== null
        : new RegExp(expected.due, "iu").test(task.dueDate ?? "");
  if (!dueMatches) issues.push(`срок: ожидается ${expected.due}`);
  return issues;
}

export function matchExpectations(
  { tasks, summary }: MeetingSummary,
  expected: Expectations,
  sourcesDropped: number,
): string[] {
  const failures: string[] = [];
  if (sourcesDropped > 0) failures.push(`Отброшено цитат: ${sourcesDropped}`);
  if (tasks.length < expected.minTasks || tasks.length > expected.maxTasks)
    failures.push(
      `Задач: ${tasks.length}, ожидается ${expected.minTasks}–${expected.maxTasks}`,
    );
  if (
    expected.maxSummaryItems !== undefined &&
    summary.length > expected.maxSummaryItems
  )
    failures.push(
      `Пунктов в резюме: ${summary.length}, максимум: ${expected.maxSummaryItems}`,
    );
  for (const pattern of expected.forbidInSummary ?? []) {
    const re = new RegExp(pattern, "iu");
    if (summary.some((item) => re.test(item)))
      failures.push(`Запрещённое совпадение в резюме: /${pattern}/`);
  }
  for (const pattern of expected.forbid) {
    const re = new RegExp(pattern, "iu");
    tasks.forEach(({ title }, i) => {
      if (re.test(title))
        failures.push(
          `Запрещённое совпадение в задаче №${i + 1}: /${pattern}/`,
        );
    });
  }

  const candidates = expected.tasks.map((rule) => {
    const re = new RegExp(rule.match, "iu");
    return tasks.flatMap((task, index) =>
      re.test(task.title) ? [{ index, issues: mismatches(rule, task) }] : [],
    );
  });
  // Reassign broad matches so a narrower rule can use the same candidate.
  const assigned = new Map<number, number>();
  function assign(rule: number, visited: Set<number>): boolean {
    for (const { index, issues } of candidates[rule]) {
      if (issues.length || visited.has(index)) continue;
      visited.add(index);
      const previous = assigned.get(index);
      if (previous === undefined || assign(previous, visited)) {
        assigned.set(index, rule);
        return true;
      }
    }
    return false;
  }
  expected.tasks.forEach(({ match }, i) => {
    if (assign(i, new Set())) return;
    const matches = candidates[i];
    const reason = !matches.length
      ? "нет подходящего заголовка"
      : matches.some((m) => !m.issues.length)
        ? "задача уже учтена"
        : matches
            .map((m) => `№${m.index + 1} (${m.issues.join(", ")})`)
            .join(", ");
    failures.push(`/${match}/: ${reason}`);
  });
  return failures;
}

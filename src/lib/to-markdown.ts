import type { MeetingSummary } from "./schemas";

export function toMarkdown({ summary, tasks }: MeetingSummary) {
  const lines = tasks.map(({ title, assignee, dueDate }) => {
    const owner = assignee ?? "ответственный не назначен";
    return `- ${title} — ${owner}${dueDate ? ", срок: " + dueDate : ""}`;
  });
  return `## Резюме встречи\n${summary.map((item) => `- ${item}`).join("\n")}\n\n## Задачи\n${lines.join("\n") || "Задачи на встрече не обсуждались"}`;
}

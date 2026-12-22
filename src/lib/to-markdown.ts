import type { MeetingSummary } from "./schemas";

export function toMarkdown({ summary, tasks }: MeetingSummary) {
  const lines = tasks.map(({ title, assignee, dueDate }) => {
    const details = [assignee, dueDate && `срок: ${dueDate}`]
      .filter(Boolean)
      .join(", ");
    return `- ${title}${details ? " — " + details : ""}`;
  });
  return `## Резюме встречи\n${summary}\n\n## Задачи\n${lines.join("\n") || "Задачи на встрече не обсуждались"}`;
}

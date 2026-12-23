import "server-only";

import type { Task } from "../schemas";
import { normalize } from "./verify-sources";

export function mergeTasks(found: Task[], candidates: Task[]) {
  const tasks = [...found];
  const titles = new Set(found.map((task) => normalize(task.title)));
  const sources = found.flatMap((task) => task.sources.map(normalize));
  let droppedDuplicates = 0;
  let droppedUnverified = 0;

  for (const task of candidates) {
    if (!task.sources.length) {
      droppedUnverified++;
      continue;
    }
    const title = normalize(task.title);
    const fragments = task.sources.map(normalize);
    if (
      titles.has(title) ||
      fragments.some((fragment) =>
        sources.some(
          (source) => source.includes(fragment) || fragment.includes(source),
        ),
      )
    ) {
      droppedDuplicates++;
      continue;
    }
    if (tasks.length - found.length >= 5) continue;
    tasks.push(task);
    titles.add(title);
    sources.push(...fragments);
  }
  return {
    tasks,
    added: tasks.length - found.length,
    droppedDuplicates,
    droppedUnverified,
  };
}

import { memo } from "react";
import {
  CalendarClock,
  CalendarX2,
  UserRound,
  ChevronDown,
  ListChecks,
} from "lucide-react";
import type { Task } from "@/lib/schemas";
import { Badge } from "./ui/badge";
import { Card, CardContent } from "./ui/card";

const missingChip =
  "h-auto max-w-full gap-1.5 rounded-full border-dashed border-input px-3 py-1 text-sm whitespace-normal text-muted-foreground";

export const TaskList = memo(function TaskList({ tasks }: { tasks: Task[] }) {
  if (!tasks.length)
    return (
      <div className="bg-card flex items-center gap-3 rounded-xl border p-6">
        <ListChecks aria-hidden className="text-primary size-6 shrink-0" />
        <p>На встрече не обсуждали конкретных задач</p>
      </div>
    );
  return (
    <ol className="space-y-3">
      {tasks.map(({ title, assignee, dueDate, sources }, index) => (
        <li key={index}>
          <Card className="border pt-5 pb-2 ring-0">
            <CardContent className="flex items-start gap-3 px-4 sm:gap-4 sm:px-5">
              <span
                aria-hidden
                className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full font-semibold"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="pt-1 text-base leading-6 font-semibold">
                  {title}
                </h3>

                <div className="mt-3 flex flex-wrap gap-2">
                  {assignee !== null ? (
                    <Badge
                      variant="secondary"
                      className="text-foreground h-auto max-w-full gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm whitespace-normal"
                    >
                      <span
                        aria-hidden
                        className="bg-primary text-primary-foreground grid size-5 shrink-0 place-items-center rounded-full text-xs"
                      >
                        {assignee[0].toUpperCase()}
                      </span>
                      <span>{assignee}</span>
                    </Badge>
                  ) : (
                    <Badge variant="outline" className={missingChip}>
                      <UserRound aria-hidden />
                      Ответственный не назначен
                    </Badge>
                  )}
                  {dueDate !== null ? (
                    <Badge
                      variant="outline"
                      className="h-auto max-w-full gap-1.5 rounded-full px-3 py-1 text-sm whitespace-normal"
                    >
                      <CalendarClock aria-hidden className="size-4!" />
                      <span>Срок: {dueDate}</span>
                    </Badge>
                  ) : (
                    <Badge variant="outline" className={missingChip}>
                      <CalendarX2 aria-hidden />
                      Срок не указан
                    </Badge>
                  )}
                </div>
                {sources.length > 0 && (
                  <details className="group mt-1">
                    <summary className="text-muted-foreground hover:text-primary flex w-fit list-none items-center gap-1 rounded text-sm [&::-webkit-details-marker]:hidden">
                      {sources.length === 1
                        ? "Источник"
                        : `Источники · ${sources.length}`}
                      <ChevronDown
                        aria-hidden
                        className="size-4 group-open:rotate-180"
                      />
                    </summary>
                    {sources.map((source, i) => (
                      <blockquote
                        key={i}
                        className="border-primary text-muted-foreground mb-3 border-l-2 pl-3 leading-relaxed whitespace-pre-wrap italic"
                      >
                        {source}
                      </blockquote>
                    ))}
                  </details>
                )}
              </div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ol>
  );
});

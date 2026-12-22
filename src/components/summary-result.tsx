import { memo, type Ref } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import type { MeetingSummary } from "@/lib/schemas";
import { pluralize } from "@/lib/pluralize";
import { toMarkdown } from "@/lib/to-markdown";
import { TaskList } from "./task-list";
import { Button } from "./ui/button";

export const SummaryResult = memo(function SummaryResult({
  result,
  isStale,
  heading,
}: {
  result: MeetingSummary;
  isStale: boolean;
  heading: Ref<HTMLHeadingElement>;
}) {
  const hint = isStale ? "Сначала обновите резюме" : undefined;

  async function copy() {
    try {
      await navigator.clipboard.writeText(toMarkdown(result));
      toast.success("Скопировано");
    } catch {
      toast.error("Не удалось скопировать. Проверьте доступ к буферу обмена");
    }
  }

  const { tasks } = result;
  const assigned = tasks.filter((task) => task.assignee).length;
  const dated = tasks.filter((task) => task.dueDate).length;
  return (
    <div
      role="group"
      aria-describedby={isStale ? "stale-notice" : undefined}
      className={`result space-y-7 wrap-anywhere transition-opacity ${isStale ? "result-stale opacity-65" : ""}`}
    >
      <section className="bg-card rounded-2xl border p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between gap-2 max-md:flex-col max-md:items-start">
          <h2
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-8 rounded-sm text-xl font-semibold tracking-tight sm:text-2xl"
          >
            Резюме встречи
          </h2>
          <Button
            type="button"
            variant="outline"
            aria-label="Скопировать как Markdown"
            disabled={isStale}
            aria-description={hint}
            title={hint ?? "Скопировать как Markdown"}
            className="min-w-10 px-2 text-sm max-md:w-full sm:px-3"
            onClick={copy}
          >
            <Copy aria-hidden />
            <span>Скопировать как Markdown</span>
          </Button>
        </div>
        <p className="text-muted-foreground mt-2 text-[13px] leading-6 sm:text-sm">
          {tasks.length} {pluralize(tasks.length, "задача", "задачи", "задач")}{" "}
          ·{" "}
          <span className="whitespace-nowrap">{assigned} с ответственным</span>{" "}
          <span className="whitespace-nowrap">· {dated} со сроком</span>
        </p>
        <ul className="marker:text-primary mt-5 max-w-[65ch] list-disc space-y-[0.5em] border-t pt-5 pl-5 font-serif text-lg leading-relaxed whitespace-pre-wrap sm:text-[19px]">
          {result.summary.map((item, index) => (
            <li key={index} className="pl-1">
              {item}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          Задачи{" "}
          <span className="text-muted-foreground text-base font-normal">
            ({tasks.length})
          </span>
        </h2>
        <TaskList tasks={tasks} />
      </section>
    </div>
  );
});

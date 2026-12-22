import { useEffect, useRef } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import type { MeetingSummary } from "@/lib/schemas";
import { pluralize } from "@/lib/pluralize";
import { toMarkdown } from "@/lib/to-markdown";
import { TaskList } from "./task-list";
import { Button } from "./ui/button";

export function SummaryResult({ result }: { result: MeetingSummary }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const desktop = window.matchMedia?.("(min-width: 1024px)").matches;
    heading.current?.scrollIntoView?.({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      block: desktop ? "nearest" : "start",
    });
  }, []);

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
    <div className="result space-y-7 wrap-anywhere">
      <section className="bg-card rounded-2xl border p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between gap-2">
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
            title="Скопировать как Markdown"
            className="min-w-10 px-2 text-sm sm:px-3"
            onClick={copy}
          >
            <Copy aria-hidden />
            <span className="hidden sm:inline">Скопировать как Markdown</span>
          </Button>
        </div>
        <p className="text-muted-foreground mt-2 text-[13px] leading-6 sm:text-sm">
          {tasks.length} {pluralize(tasks.length, "задача", "задачи", "задач")}{" "}
          ·{" "}
          <span className="whitespace-nowrap">{assigned} с ответственным</span>{" "}
          <span className="whitespace-nowrap">· {dated} со сроком</span>
        </p>
        <p className="mt-5 max-w-[65ch] border-t pt-5 font-serif text-lg leading-relaxed whitespace-pre-wrap sm:text-[19px]">
          {result.summary}
        </p>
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
}

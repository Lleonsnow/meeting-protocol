import { Check, FileText } from "lucide-react";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export function ResultPreview({
  onExample,
  disabled,
}: {
  onExample: () => void;
  disabled: boolean;
}) {
  return (
    <div className="border-input bg-card/35 flex min-h-96 flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-10 text-center lg:min-h-(--panel-height)">
      <div aria-hidden className="relative mb-8 w-52">
        <div className="bg-muted/80 absolute inset-0 -rotate-6 rounded-xl border" />
        <div className="bg-card relative rotate-3 space-y-3 rounded-xl border p-4 shadow-sm">
          <div className="space-y-2 border-b pb-3">
            <div className="bg-primary/30 h-2 w-2/5 rounded" />
            <div className="bg-border h-1.5 rounded" />
            <div className="bg-border h-1.5 w-4/5 rounded" />
          </div>
          {["w-3/4", "w-1/2", "w-2/3"].map((width) => (
            <div
              key={width}
              className="flex items-center gap-2 rounded-md border p-1.5"
            >
              <Check
                className="bg-secondary text-primary size-4 rounded-full p-0.5"
                strokeWidth={3}
              />
              <div className={`bg-border h-1.5 rounded ${width}`} />
            </div>
          ))}
        </div>
      </div>
      <p className="text-lg font-medium">Здесь появятся резюме и задачи</p>
      <Button
        type="button"
        className="border-border bg-card text-primary mt-4 px-4"
        variant="outline"
        disabled={disabled}
        onClick={onExample}
      >
        <FileText aria-hidden />
        Вставить пример
      </Button>
    </div>
  );
}

export function ResultSkeleton() {
  return (
    <div aria-hidden className="space-y-7 lg:min-h-(--panel-height)">
      <div className="bg-card rounded-2xl border p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <Skeleton className="h-7 w-44 sm:h-8" />
          <Skeleton className="h-11 md:h-10 md:w-56" />
        </div>
        <Skeleton className="mt-2 h-6 w-3/4" />
        <div className="mt-5 space-y-3 border-t pt-5">
          {["w-4/5", "w-3/5"].map((width) => (
            <div key={width} className="flex items-center gap-3 py-1 pl-1">
              <Skeleton className="size-2 rounded-full" />
              <Skeleton className={`h-5 ${width}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <Skeleton className="mb-4 h-7 w-32" />
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="bg-card flex gap-3 rounded-xl border px-4 pt-5 pb-2 sm:gap-4 sm:px-5"
          >
            <Skeleton className="size-8 rounded-full" />
            <div className="flex-1 pt-1">
              <Skeleton className="h-6 w-3/4" />
              <div className="mt-3 flex flex-wrap gap-2">
                <Skeleton className="h-8 w-24 rounded-full" />
                <Skeleton className="h-8 w-36 rounded-full" />
              </div>
              <div className="mt-1 flex h-11 items-center md:h-10">
                <Skeleton className="h-4 w-24" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

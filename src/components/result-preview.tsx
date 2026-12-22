import { Check, FileText } from "lucide-react";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export function ResultPreview({ onExample }: { onExample: () => void }) {
  return (
    <div className="border-input bg-card/35 flex min-h-96 flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-10 text-center lg:min-h-[506px]">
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
    <div aria-hidden className="space-y-5">
      <div className="bg-card space-y-3 rounded-xl border p-6">
        <Skeleton className="mb-6 h-6 w-1/2" />
        <Skeleton className="h-4" />
        <Skeleton className="h-4" />
        <Skeleton className="h-4 w-3/4" />
      </div>
      <Skeleton className="h-6 w-32" />
      {[1, 2, 3].map((n) => (
        <div key={n} className="bg-card flex gap-4 rounded-xl border p-5">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-4">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

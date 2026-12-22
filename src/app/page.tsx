import { LockKeyhole } from "lucide-react";
import { MeetingForm } from "@/components/meeting-form";
import { ProtocolMark } from "@/components/protocol-mark";
import { getLlmDeadlineMs, getMaxTranscriptChars } from "@/lib/env";
import { description } from "@/lib/site";

export default function Home() {
  return (
    <div className="workspace mx-auto max-w-[1240px] px-5 sm:px-9 lg:px-12">
      <header className="border-b pt-8 pb-6 sm:pt-12 sm:pb-8">
        <h1 className="flex items-center gap-3 font-serif text-4xl font-semibold tracking-tight sm:text-[44px]">
          <ProtocolMark />
          Протокол
        </h1>
        <p className="text-muted-foreground mt-3 text-[15px] leading-relaxed sm:text-[17px]">
          {description}
        </p>
      </header>
      <main className="py-7 sm:py-10">
        <MeetingForm
          maxChars={getMaxTranscriptChars()}
          deadlineMs={getLlmDeadlineMs()}
        />
      </main>
      <footer className="text-muted-foreground flex items-start gap-2 border-t py-6 text-[13px] leading-5">
        <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden />
        Текст встречи не сохраняется на сервере: он передаётся модели только для
        обработки
      </footer>
    </div>
  );
}

"use client";

import { toast } from "sonner";
import { useEffect, useReducer, useRef, useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  Info,
  LoaderCircle,
  RotateCcw,
  Trash2,
  FileText,
} from "lucide-react";
import { offlineError, requestSummary } from "@/lib/api-client";
import { errors } from "@/lib/errors";
import { SAMPLE_TRANSCRIPT } from "@/lib/sample-transcript";
import type { ApiError, MeetingSummary } from "@/lib/schemas";
import { SummaryResult } from "./summary-result";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { ResultPreview, ResultSkeleton } from "./result-preview";
import { Textarea } from "./ui/textarea";

const draftKey = "meeting-summarizer:draft";

type Success = { status: "success"; result: MeetingSummary; submitted: string };
type Settled =
  | { status: "idle" }
  | Success
  | ({ status: "error"; repeats?: number } & ApiError["error"]);
type Status =
  Settled | { status: "loading"; previous: Settled; showProgress: boolean };

type FormState = Status & { transcript: string; shortcut: string };
type Action =
  | Status
  | { type: "restore"; transcript: string; shortcut: string }
  | { type: "progress" }
  | { type: "cancel" }
  | { type: "undo"; snapshot: FormState }
  | { type: "clear" }
  | { type: "edit"; transcript: string };

function reducer(state: FormState, action: Action): FormState {
  if ("status" in action)
    return {
      transcript: state.transcript,
      shortcut: state.shortcut,
      ...action,
    };
  if (action.type === "progress")
    return state.status === "loading"
      ? { ...state, showProgress: true }
      : state;
  if (action.type === "cancel") {
    if (state.status !== "loading") return state;
    return {
      transcript: state.transcript,
      shortcut: state.shortcut,
      ...(state.previous.status === "success"
        ? state.previous
        : { status: "idle" as const }),
    };
  }
  if (action.type === "undo") return action.snapshot;
  if (action.type === "clear")
    return { status: "idle", shortcut: state.shortcut, transcript: "" };
  if (action.type === "restore")
    return {
      ...state,
      transcript: action.transcript,
      shortcut: action.shortcut,
    };
  if (
    state.status === "success" ||
    (state.status === "error" &&
      state.code !== "EMPTY_TRANSCRIPT" &&
      action.transcript)
  ) {
    return { ...state, transcript: action.transcript };
  }
  return {
    status: "idle",
    shortcut: state.shortcut,
    transcript: action.transcript,
  };
}

function storeDraft(text: string) {
  try {
    if (text) localStorage.setItem(draftKey, text);
    else localStorage.removeItem(draftKey);
  } catch {
    // Storage can be blocked or full.
  }
}

function LoadingHint({ shortcut }: { shortcut: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      if (elapsed >= 3) setSeconds(elapsed);
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return seconds < 3 ? (
    <kbd className="hidden sm:inline">{shortcut}</kbd>
  ) : (
    <span
      aria-live="off"
      className="inline-block w-60 max-w-full text-left tabular-nums"
    >
      Прошло {seconds} с · обычно до 10 секунд
    </span>
  );
}

export function MeetingForm({
  maxChars,
  deadlineMs,
}: {
  maxChars: number;
  deadlineMs: number;
}) {
  const [state, dispatch] = useReducer(reducer, {
    status: "idle",
    transcript: "",
    shortcut: "",
  });
  const field = useRef<HTMLTextAreaElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusTarget = useRef<"submit" | "result" | "retry" | null>(null);
  const pending = useRef<AbortController | null>(null);
  const { transcript, shortcut, status } = state;
  const loading = status === "loading";
  const showProgress = loading && state.showProgress;
  const view = loading && !state.showProgress ? state.previous : state;
  const text = transcript.trim();
  const isStale = view.status === "success" && text !== view.submitted;
  const tooLong = transcript.length > maxChars;
  const empty = status === "error" && state.code === "EMPTY_TRANSCRIPT";
  const hint = tooLong
    ? errors.TRANSCRIPT_TOO_LONG.message(maxChars)
    : empty
      ? state.message
      : "";

  useEffect(() => {
    let draft = "";
    try {
      draft = localStorage.getItem(draftKey) ?? "";
    } catch {
      // Continue with an in-memory draft.
    }
    dispatch({
      type: "restore",
      transcript: draft,
      shortcut: /Mac|iPhone|iPad/.test(navigator.platform)
        ? "⌘+Enter"
        : "Ctrl+Enter",
    });
    return () => pending.current?.abort();
  }, []);

  useEffect(() => {
    if (!shortcut) return;
    if (!transcript) {
      storeDraft("");
      return;
    }
    const timer = setTimeout(() => storeDraft(transcript), 500);
    return () => clearTimeout(timer);
  }, [transcript, shortcut]);

  useEffect(() => {
    if (focusTarget.current === "retry") retryButton.current?.focus();
    if (focusTarget.current === "submit") submitButton.current?.focus();
    if (focusTarget.current === "result") {
      heading.current?.focus({ preventScroll: true });
      const desktop = window.matchMedia?.("(min-width: 1024px)").matches;
      heading.current?.scrollIntoView?.({
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")
          .matches
          ? "instant"
          : "smooth",
        block: desktop ? "nearest" : "start",
      });
    }
    focusTarget.current = null;
  }, [state]);

  function cancel() {
    const controller = pending.current;
    if (!controller) return;
    pending.current = null;
    controller.abort();
    focusTarget.current = "submit";
    dispatch({ type: "cancel" });
    toast("Запрос отменён");
  }

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => dispatch({ type: "progress" }), 300);
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") cancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [loading]);

  async function submit(retry = false) {
    if (pending.current || loading || tooLong) return;

    if (!text) {
      dispatch({
        status: "error",
        code: "EMPTY_TRANSCRIPT",
        message: errors.EMPTY_TRANSCRIPT.message,
      });
      field.current?.focus();
      return;
    }
    function fail(error: ApiError["error"]) {
      if (retry) focusTarget.current = "retry";
      const repeats =
        state.status === "error" &&
        state.code === error.code &&
        state.message === error.message
          ? (state.repeats ?? 0) + 1
          : 0;
      dispatch({ status: "error", ...error, repeats });
    }

    if (navigator.onLine === false) {
      fail(offlineError);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    toast.dismiss("undo-transcript");
    dispatch({ status: "loading", previous: state, showProgress: false });
    const result = await requestSummary(text, controller.signal, deadlineMs);
    if (pending.current !== controller || controller.signal.aborted) return;
    pending.current = null;
    if ("error" in result) {
      fail(result.error);
      return;
    }
    focusTarget.current = "result";
    dispatch({ status: "success", result, submitted: text });
  }

  function replaceText(action: "clear" | "example") {
    const clear = action === "clear";
    if (transcript) {
      toast(clear ? "Текст очищен" : "Пример вставлен", {
        id: "undo-transcript",
        duration: 6000,
        action: {
          label: "Вернуть",
          onClick: () => {
            if (pending.current) return;
            dispatch(
              clear
                ? { type: "undo", snapshot: state }
                : { type: "edit", transcript },
            );
            field.current?.focus();
          },
        },
      });
    }
    dispatch(
      clear
        ? { type: "clear" }
        : { type: "edit", transcript: SAMPLE_TRANSCRIPT },
    );
    field.current?.focus();
  }

  const preview =
    view.status === "idle" ||
    (view.status === "error" && view.code === "EMPTY_TRANSCRIPT");
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[5fr_7fr] lg:gap-10">
      <form
        className="min-w-0 lg:sticky lg:top-6 lg:flex lg:h-(--panel-height) lg:flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-x-1">
          <label
            htmlFor="transcript"
            className="text-xl font-semibold tracking-tight"
          >
            Текст встречи
          </label>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground px-2"
              disabled={loading || (!transcript && status === "idle")}
              onClick={() => replaceText("clear")}
            >
              <Trash2 aria-hidden />
              Очистить
            </Button>
          </div>
        </div>
        <div
          className={`bg-card focus-within:ring-ring focus-within:ring-offset-background overflow-hidden rounded-xl border shadow-xs focus-within:ring-2 focus-within:ring-offset-2 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col ${hint ? "border-destructive" : "border-input"}`}
        >
          <Textarea
            id="transcript"
            ref={field}
            className="thin-scroll max-h-[50dvh] min-h-[min(15rem,50dvh)] resize-none overflow-y-auto overscroll-contain rounded-xl border-0 bg-transparent px-5 pt-4 leading-relaxed whitespace-break-spaces shadow-none outline-none! focus-visible:ring-0 aria-invalid:ring-0 md:text-base lg:field-sizing-fixed lg:max-h-none lg:min-h-0 lg:flex-1 dark:bg-transparent"
            placeholder="Вставьте расшифровку встречи с репликами участников…"
            value={transcript}
            readOnly={loading}
            aria-invalid={Boolean(hint)}
            aria-describedby={hint ? "count hint" : "count"}
            onChange={(event) =>
              dispatch({ type: "edit", transcript: event.target.value })
            }
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                (event.ctrlKey || event.metaKey) &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <div className="flex min-h-11 items-center justify-end px-1 sm:px-3">
            {!preview && (
              <Button
                type="button"
                variant="ghost"
                className="text-primary mr-auto px-2 text-sm"
                onClick={() => replaceText("example")}
                disabled={loading}
              >
                <FileText aria-hidden />
                Вставить пример
              </Button>
            )}
            <div
              id="count"
              className={`px-2 py-2 text-right text-sm tabular-nums ${tooLong ? "text-destructive" : "text-muted-foreground"}`}
            >
              {transcript.length} / {maxChars}
            </div>
          </div>
        </div>
        <div aria-live="polite">
          {hint && (
            <p id="hint" role="alert" className="text-destructive mt-2 text-sm">
              {hint}
            </p>
          )}
        </div>
        <div className="mt-5 flex flex-col gap-2 md:flex-row">
          <Button
            ref={submitButton}
            type="submit"
            className="h-13 w-full gap-2 rounded-xl text-base md:w-auto md:flex-1"
            disabled={loading || tooLong}
          >
            {showProgress ? (
              <>
                <LoaderCircle aria-hidden className="animate-spin" />
                Анализируем встречу…
              </>
            ) : (
              <>
                Сделать резюме
                <ArrowRight aria-hidden className="size-5!" />
              </>
            )}
          </Button>
          {showProgress && (
            <Button
              type="button"
              variant="outline"
              className="h-13 w-full rounded-xl px-4 md:w-auto"
              onClick={cancel}
            >
              Отменить
            </Button>
          )}
        </div>
        <div className="text-muted-foreground mt-3 min-h-5 text-center text-sm max-sm:has-[kbd]:hidden">
          {loading ? (
            <LoadingHint shortcut={shortcut} />
          ) : (
            <kbd className="hidden sm:inline">{shortcut}</kbd>
          )}
        </div>
      </form>
      <section aria-label="Результат" className="min-w-0">
        <div aria-live="polite">
          <span className="sr-only">
            {showProgress
              ? "Готовим резюме…"
              : status === "success"
                ? "Резюме готово"
                : ""}
          </span>
        </div>
        {view.status === "error" && !preview && (
          <Card className="border-destructive/70 relative border py-6 ring-0">
            <CardContent className="flex items-start gap-3 px-5 sm:px-6">
              <CircleAlert
                aria-hidden
                className="text-destructive size-6 shrink-0"
              />
              <div className="space-y-4">
                <p
                  role="alert"
                  key={view.repeats}
                  className={`text-base leading-6 ${view.repeats ? "retry-highlight" : ""}`}
                >
                  {view.message}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="max-md:w-full"
                  ref={retryButton}
                  disabled={loading || tooLong}
                  onClick={() => void submit(true)}
                >
                  <RotateCcw aria-hidden />
                  Повторить
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
        <div aria-busy={loading}>
          {preview && (
            <ResultPreview
              disabled={loading}
              onExample={() => replaceText("example")}
            />
          )}
          {showProgress && <ResultSkeleton />}
          {isStale && (
            <div className="bg-card mb-4 flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
              <Info aria-hidden className="text-primary size-5" />
              <p id="stale-notice" role="status" className="min-w-40 flex-1">
                Текст изменён — резюме относится к предыдущей версии
              </p>
              <Button
                type="button"
                variant="outline"
                className="max-md:w-full"
                onClick={() => void submit()}
                disabled={loading || !text || tooLong}
              >
                Обновить резюме
              </Button>
            </div>
          )}
          {view.status === "success" && (
            <SummaryResult
              heading={heading}
              result={view.result}
              isStale={isStale}
            />
          )}
        </div>
      </section>
    </div>
  );
}

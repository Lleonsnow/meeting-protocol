"use client";

import { toast } from "sonner";
import { useEffect, useReducer, useRef } from "react";
import {
  ArrowRight,
  CircleAlert,
  Info,
  LoaderCircle,
  RotateCcw,
  Trash2,
  FileText,
} from "lucide-react";
import { requestSummary } from "@/lib/api-client";
import { errors } from "@/lib/errors";
import { SAMPLE_TRANSCRIPT } from "@/lib/sample-transcript";
import type { ErrorCode, MeetingSummary } from "@/lib/schemas";
import { SummaryResult } from "./summary-result";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { ResultPreview, ResultSkeleton } from "./result-preview";
import { Textarea } from "./ui/textarea";

const draftKey = "meeting-summarizer:draft";

type Success = { status: "success"; result: MeetingSummary; submitted: string };
type Status =
  | { status: "idle" }
  | { status: "loading"; previous?: Success }
  | Success
  | { status: "error"; code: ErrorCode; message: string };

type FormState = Status & { transcript: string; shortcut: string };
type Action =
  | Status
  | { type: "restore"; transcript: string; shortcut: string }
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
  if (action.type === "cancel") {
    if (state.status !== "loading") return state;
    return {
      transcript: state.transcript,
      shortcut: state.shortcut,
      ...(state.previous ?? { status: "idle" }),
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

export function MeetingForm({ maxChars }: { maxChars: number }) {
  const [state, dispatch] = useReducer(reducer, {
    status: "idle",
    transcript: "",
    shortcut: "",
  });
  const field = useRef<HTMLTextAreaElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusTarget = useRef<"submit" | "result" | null>(null);
  const pending = useRef<AbortController | null>(null);
  const { transcript, shortcut, status } = state;
  const loading = status === "loading";
  const text = transcript.trim();
  const isStale = status === "success" && text !== state.submitted;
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
  }, [status]);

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
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") cancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading]);

  async function submit() {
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
    const controller = new AbortController();
    pending.current = controller;
    toast.dismiss("undo-transcript");
    dispatch({
      status: "loading",
      previous:
        status === "success"
          ? { status, result: state.result, submitted: state.submitted }
          : undefined,
    });
    const result = await requestSummary(text, controller.signal);
    if (pending.current !== controller || controller.signal.aborted) return;
    pending.current = null;
    if (!("error" in result)) focusTarget.current = "result";
    dispatch(
      "error" in result
        ? { status: "error", ...result.error }
        : { status: "success", result, submitted: text },
    );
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

  const preview = status === "idle" || empty;
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[5fr_7fr] lg:gap-10">
      <form
        className="min-w-0 lg:sticky lg:top-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-1">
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
          className={`bg-card focus-within:ring-ring focus-within:ring-offset-background overflow-hidden rounded-xl border shadow-xs focus-within:ring-2 focus-within:ring-offset-2 ${hint ? "border-destructive" : "border-input"}`}
        >
          <Textarea
            id="transcript"
            ref={field}
            className="max-h-96 min-h-60 resize-none overflow-y-auto rounded-xl border-0 bg-transparent px-5 pt-4 leading-relaxed shadow-none outline-none! focus-visible:ring-0 md:text-base lg:max-h-[max(324px,52vh)] lg:min-h-[324px] dark:bg-transparent"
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
          <div className="flex min-h-11 flex-wrap items-center justify-end px-3">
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
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Button
            ref={submitButton}
            type="submit"
            className="hover:bg-primary/95 h-13 w-full gap-2 rounded-xl text-base sm:w-auto sm:flex-1"
            disabled={loading || tooLong}
          >
            {loading ? (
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
          {loading && (
            <Button
              type="button"
              variant="outline"
              className="h-13 w-full rounded-xl px-4 sm:w-auto"
              onClick={cancel}
            >
              Отменить
            </Button>
          )}
        </div>
        <div className="text-muted-foreground mt-3 hidden min-h-5 text-center text-sm sm:block">
          <kbd>{shortcut}</kbd>
        </div>
      </form>
      <section aria-label="Результат" className="min-w-0">
        <div aria-live="polite">
          <span className="sr-only">
            {loading
              ? "Готовим резюме…"
              : status === "success"
                ? "Резюме готово"
                : ""}
          </span>
          {status === "error" && !empty && (
            <Card
              role="alert"
              className="border-destructive/70 border py-6 ring-0"
            >
              <CardContent className="flex items-start gap-3 px-5 sm:px-6">
                <CircleAlert
                  aria-hidden
                  className="text-destructive size-6 shrink-0"
                />
                <div className="space-y-4">
                  <p className="text-base leading-6">{state.message}</p>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={tooLong}
                    onClick={submit}
                  >
                    <RotateCcw aria-hidden />
                    Повторить
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
        <div aria-busy={loading}>
          {preview && (
            <ResultPreview onExample={() => replaceText("example")} />
          )}
          {loading && <ResultSkeleton />}
          {isStale && (
            <div className="bg-card mb-4 flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
              <Info aria-hidden className="text-primary size-5" />
              <p id="stale-notice" role="status" className="min-w-40 flex-1">
                Текст изменён — резюме относится к предыдущей версии
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={submit}
                disabled={!text || tooLong}
              >
                Обновить резюме
              </Button>
            </div>
          )}
          {status === "success" && (
            <SummaryResult
              heading={heading}
              result={state.result}
              isStale={isStale}
            />
          )}
        </div>
      </section>
    </div>
  );
}

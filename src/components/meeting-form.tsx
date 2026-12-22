"use client";

import { useEffect, useReducer, useRef } from "react";
import {
  ArrowRight,
  CircleAlert,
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

type Status =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; result: MeetingSummary; submitted: string }
  | { status: "error"; code: ErrorCode; message: string };

type FormState = Status & { transcript: string; shortcut: string };
type Action =
  | Status
  | { type: "restore"; transcript: string; shortcut: string }
  | { type: "clear" }
  | { type: "edit"; transcript: string };

function reducer(state: FormState, action: Action): FormState {
  if ("status" in action)
    return {
      transcript: state.transcript,
      shortcut: state.shortcut,
      ...action,
    };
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
  const pending = useRef<AbortController | null>(null);
  const { transcript, shortcut, status } = state;
  const loading = status === "loading";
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

  async function submit() {
    if (pending.current || loading || tooLong) return;
    const text = transcript.trim();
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
    dispatch({ status: "loading" });
    const result = await requestSummary(text, controller.signal);
    pending.current = null;
    if (controller.signal.aborted) return;
    dispatch(
      "error" in result
        ? { status: "error", ...result.error }
        : { status: "success", result, submitted: transcript },
    );
  }

  function insertExample() {
    dispatch({ type: "edit", transcript: SAMPLE_TRANSCRIPT });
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
              onClick={() => {
                dispatch({ type: "clear" });
                field.current?.focus();
              }}
            >
              <Trash2 aria-hidden />
              Очистить
            </Button>
          </div>
        </div>
        <div
          className={`bg-card focus-within:ring-ring focus-within:ring-offset-background rounded-xl border shadow-xs focus-within:ring-2 focus-within:ring-offset-2 ${hint ? "border-destructive" : "border-input"}`}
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
                onClick={insertExample}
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
        <Button
          type="submit"
          className="hover:bg-primary/95 mt-5 h-13 w-full gap-2 rounded-xl text-base"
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
          {preview && <ResultPreview onExample={insertExample} />}
          {loading && <ResultSkeleton />}
          {status === "success" && transcript !== state.submitted && (
            <p role="status" className="text-muted-foreground mb-4 text-sm">
              Текст изменён — нажмите «Сделать резюме», чтобы обновить
            </p>
          )}
          {status === "success" && <SummaryResult result={state.result} />}
        </div>
      </section>
    </div>
  );
}

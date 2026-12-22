import { getEnv, getMaxTranscriptChars } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { summarize } from "@/lib/llm/summarize";
import {
  SummarizeRequestSchema,
  type ApiError,
  type MeetingSummary,
} from "@/lib/schemas";

export const maxDuration = 60;

const headers = { "Cache-Control": "no-store" };

async function readTranscript(request: Request) {
  const max = getMaxTranscriptChars();
  if (Number(request.headers.get("Content-Length")) > max * 4 + 1024) {
    throw new AppError("TRANSCRIPT_TOO_LONG", { max });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("INVALID_REQUEST");
  }

  const parsed = SummarizeRequestSchema.safeParse(body);
  if (!parsed.success) {
    const empty = parsed.error.issues.some(
      (issue) => issue.path[0] === "transcript" && issue.code === "too_small",
    );
    throw new AppError(empty ? "EMPTY_TRANSCRIPT" : "INVALID_REQUEST");
  }

  const { transcript } = parsed.data;
  if (transcript.length > max) {
    throw new AppError("TRANSCRIPT_TOO_LONG", { max });
  }
  return transcript;
}

function logUnexpectedError(cause: unknown, transcript: string) {
  const { name, message } =
    cause instanceof Error ? cause : new Error("Unknown error");
  let detail = `${name}: ${message}`;
  for (const secret of [transcript, process.env.LLM_API_KEY?.trim()]) {
    if (secret) detail = detail.replaceAll(secret, "[redacted]");
  }
  console.error(detail);
}

export async function POST(request: Request) {
  let transcript = "";
  try {
    transcript = await readTranscript(request);
    getEnv();
    const result: MeetingSummary = await summarize(transcript);
    return Response.json(result, { headers });
  } catch (cause) {
    if (!(cause instanceof AppError)) logUnexpectedError(cause, transcript);
    const { code, message, status } =
      cause instanceof AppError ? cause : new AppError("INTERNAL");
    const body: ApiError = { error: { code, message } };
    return Response.json(body, { status, headers });
  }
}

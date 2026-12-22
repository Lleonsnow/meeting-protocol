import "server-only";

import type { LlmOutput, MeetingSummary } from "../schemas";

export function normalize(text: string) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»„“”"']/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\p{P} ]+|(?<![\p{P} ])[\p{P} ]+$/gu, "");
}

export function verifySources(
  output: LlmOutput,
  transcript: string,
): { result: MeetingSummary; dropped: number } {
  const normalized = normalize(transcript);
  let dropped = 0;
  const tasks = output.tasks.map((task) => {
    const sources = task.sources.filter((source) => {
      const fragment = normalize(source);
      return fragment.length > 0 && normalized.includes(fragment);
    });
    dropped += task.sources.length - sources.length;
    return { ...task, sources };
  });
  return { result: { ...output, tasks }, dropped };
}

import { readFile } from "node:fs/promises";
import { SAMPLE_TRANSCRIPT } from "../src/lib/sample-transcript";
import { getEnv } from "../src/lib/env";
import { AppError } from "../src/lib/errors";
import { summarize } from "../src/lib/llm/summarize";

async function main() {
  getEnv();
  for (const file of ["tz-example.txt", "no-tasks.txt", "sample-transcript"]) {
    const transcript =
      file === "sample-transcript"
        ? SAMPLE_TRANSCRIPT
        : await readFile(`src/lib/llm/__fixtures__/${file}`, "utf8");
    const start = Date.now();
    let cost: number | undefined = 0;
    try {
      const result = await summarize(transcript.trim(), ({ cost: value }) => {
        cost =
          value === undefined || cost === undefined ? undefined : cost + value;
      });
      console.log(
        JSON.stringify(
          { file, ms: Date.now() - start, cost: cost ?? null, result },
          null,
          2,
        ),
      );
    } catch (error) {
      console.error(
        file,
        error instanceof AppError ? error.message : "Ошибка обработки",
      );
      process.exitCode = 1;
    }
  }
}

main().catch(() => {
  console.error(
    "Проверьте настройки .env.local, включая LLM_API_KEY, и наличие файлов примеров.",
  );
  process.exitCode = 1;
});

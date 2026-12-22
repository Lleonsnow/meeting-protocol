import type { ErrorCode } from "./schemas";

export const errors = {
  EMPTY_TRANSCRIPT: {
    status: 400,
    message: "Вставьте текст встречи, чтобы получить резюме",
  },
  TRANSCRIPT_TOO_LONG: {
    status: 413,
    message: (max: number) =>
      `Текст слишком длинный. Сократите его до ${max} символов`,
  },
  INVALID_REQUEST: {
    status: 400,
    message: "Проверьте текст встречи и отправьте его ещё раз",
  },
  LLM_RATE_LIMITED: {
    status: 503,
    message: "Сервис сейчас перегружен. Попробуйте через минуту",
  },
  LLM_UNAVAILABLE: {
    status: 504,
    message: "Не удалось связаться с сервисом обработки. Попробуйте ещё раз",
  },
  LLM_BAD_OUTPUT: {
    status: 502,
    message: "Не получилось разобрать встречу. Попробуйте ещё раз",
  },
  INTERNAL: {
    status: 500,
    message: "Не удалось подготовить резюме. Попробуйте ещё раз",
  },
} satisfies Record<
  ErrorCode,
  { status: number; message: string | ((max: number) => string) }
>;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(
    ...[code, options]:
      | [code: "TRANSCRIPT_TOO_LONG", options: ErrorOptions & { max: number }]
      | [
          code: Exclude<ErrorCode, "TRANSCRIPT_TOO_LONG">,
          options?: ErrorOptions,
        ]
  ) {
    super(
      code === "TRANSCRIPT_TOO_LONG"
        ? errors[code].message(options.max)
        : errors[code].message,
      options,
    );
    this.name = "AppError";
    this.code = code;
    this.status = errors[code].status;
  }
}

export class ModelDeadlineError extends AppError {
  constructor(cause: unknown) {
    super("LLM_UNAVAILABLE", { cause });
    this.message =
      "Модель не ответила вовремя. Попробуйте ещё раз или сократите текст";
  }
}

// @vitest-environment node
import { expect, it } from "vitest";
import { LlmOutputSchema } from "../schemas";
import { toStrictJsonSchema } from "./to-strict-json-schema";

it("requires every property and disallows extra properties at both levels", () => {
  expect(toStrictJsonSchema(LlmOutputSchema)).toMatchInlineSnapshot(`
    {
      "additionalProperties": false,
      "properties": {
        "summary": {
          "description": "Key decisions and topics, one short sentence per item, 1–6 items.",
          "items": {
            "maxLength": 300,
            "minLength": 1,
            "type": "string",
          },
          "maxItems": 6,
          "minItems": 1,
          "type": "array",
        },
        "tasks": {
          "description": "All agreed actions, or an empty array.",
          "items": {
            "additionalProperties": false,
            "properties": {
              "assignee": {
                "description": "The explicitly named owner, otherwise null.",
                "type": [
                  "string",
                  "null",
                ],
              },
              "dueDate": {
                "description": "The deadline stated for this task, verbatim, otherwise null.",
                "type": [
                  "string",
                  "null",
                ],
              },
              "sources": {
                "description": "Verbatim excerpts, each from one utterance, supporting the action, owner or deadline.",
                "items": {
                  "minLength": 1,
                  "type": "string",
                },
                "maxItems": 3,
                "minItems": 1,
                "type": "array",
              },
              "title": {
                "description": "A concrete action someone accepted or was assigned.",
                "minLength": 1,
                "type": "string",
              },
            },
            "required": [
              "title",
              "assignee",
              "dueDate",
              "sources",
            ],
            "type": "object",
          },
          "type": "array",
        },
      },
      "required": [
        "summary",
        "tasks",
      ],
      "type": "object",
    }
  `);
});

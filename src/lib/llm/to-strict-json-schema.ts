import "server-only";

import { z } from "zod";

export function toStrictJsonSchema(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, {
    io: "input",
    override({ jsonSchema }) {
      if (jsonSchema.type === "object") {
        jsonSchema.required = Object.keys(jsonSchema.properties ?? {});
        jsonSchema.additionalProperties = false;
      }
    },
  });
  delete json.$schema;
  return json;
}

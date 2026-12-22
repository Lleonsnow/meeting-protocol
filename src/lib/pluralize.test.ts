import { expect, it } from "vitest";
import { pluralize } from "./pluralize";

it.each([
  [0, "задач"],
  [1, "задача"],
  [2, "задачи"],
  [4, "задачи"],
  [5, "задач"],
  [11, "задач"],
  [14, "задач"],
  [21, "задача"],
  [23, "задачи"],
  [112, "задач"],
] as const)("inflects %i as %s", (n, expected) => {
  expect(pluralize(n, "задача", "задачи", "задач")).toBe(expected);
});

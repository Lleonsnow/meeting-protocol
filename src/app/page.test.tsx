import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import Home from "./page";

it("shows the meeting summary heading and description", () => {
  render(<Home />);
  expect(
    screen.getByRole("heading", { level: 1, name: "Протокол" }),
  ).toBeVisible();
  expect(
    screen.getByText(
      "Вставьте расшифровку встречи — получите короткое резюме и задачи с ответственными",
    ),
  ).toBeVisible();
});

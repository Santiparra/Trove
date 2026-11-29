import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReadingYear } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import NovelAnnual from "./NovelAnnual";

afterEach(cleanup);

it("shows the selected year and opens a highlight by reading position rather than printed label", () => {
  const onNovel = vi.fn();
  render(
    <NovelAnnual
      busy={false}
      onNovel={onNovel}
      years={[
        new ReadingYear({
          year: 2026,
          finished: 1,
          pages: 250,
          estimated: 1,
          startedVolumes: 2,
          finishedStartedVolumes: 1,
          highlights: [
            {
              novelID: "novel",
              number: 7,
              title: "Synthetic novel",
              label: "6.5",
              rating: 9.25,
            },
          ],
        }),
        new ReadingYear({ year: 2025 }),
      ]}
    />,
  );
  expect(screen.getByText("50%")).toBeTruthy();
  expect(screen.getByText(/estimación de 250 páginas/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: /Synthetic novel · Vol. 6.5/ }),
  );
  expect(onNovel).toHaveBeenCalledWith("novel", 7);
  fireEvent.change(screen.getByRole("combobox", { name: "Año de lectura" }), {
    target: { value: "2025" },
  });
  expect(screen.queryByRole("button", { name: /Synthetic novel/ })).toBeNull();
});

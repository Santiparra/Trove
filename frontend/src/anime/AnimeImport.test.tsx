import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AnimeImport from "./AnimeImport";

const api = vi.hoisted(() => ({
  ReviewImport: vi.fn(),
  OpenImport: vi.fn(),
  ApplyReviewedImport: vi.fn(),
  MatchImportBatch: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime",
  () => api,
);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("reviews and imports local Anime records without calling a catalog", async () => {
  api.ReviewImport.mockResolvedValue({ token: "" });
  api.OpenImport.mockResolvedValue({
    file: "synthetic.xml.gz",
    token: "reviewed",
    kept: ["existing"],
    rows: [
      { id: "new", title: "Local film", status: "watched", watched: 1 },
      {
        id: "existing",
        title: "Existing series",
        status: "watching",
        watched: 7,
      },
    ],
  });
  api.ApplyReviewedImport.mockResolvedValue({ count: 1, backup: "" });
  render(<AnimeImport localOnly onBusy={vi.fn()} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Abrir exportación XML de Anime" }),
  );
  expect(await screen.findByText("Local film")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Buscar vínculos por ID" }),
  ).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "Aplicar importación" }));
  expect(await screen.findByText("Entradas aplicadas: 1")).toBeTruthy();
  expect(api.ApplyReviewedImport).toHaveBeenCalledExactlyOnceWith(
    "reviewed",
    false,
  );
  expect(api.MatchImportBatch).not.toHaveBeenCalled();
});

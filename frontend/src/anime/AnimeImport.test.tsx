import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AnimeImport from "./AnimeImport";

const api = vi.hoisted(() => ({
  ReviewImport: vi.fn(),
  OpenImport: vi.fn(),
  ApplyReviewedImport: vi.fn(),
  MatchImportBatch: vi.fn(),
  CloseImport: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime",
  () => api,
);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("discards the server-side review without applying it", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    api.ReviewImport.mockResolvedValue({
      token: "draft",
      rows: [{ id: "new", title: "Draft film", status: "to-watch" }],
      kept: [],
    });
    api.CloseImport.mockResolvedValue(undefined);
    render(<AnimeImport localOnly onBusy={vi.fn()} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancelar importación" }),
    );
    expect(api.CloseImport).toHaveBeenCalledExactlyOnceWith("draft");
    expect(
      await screen.findByRole("button", {
        name: "Abrir exportación XML de Anime",
      }),
    ).toHaveProperty("disabled", false);
    expect(screen.queryByText("Draft film")).toBeNull();
    expect(api.ApplyReviewedImport).not.toHaveBeenCalled();
  } finally {
    confirm.mockRestore();
  }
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

it("matches pending rows before applying an online import", async () => {
  const row = {
    id: "new",
    malID: "42",
    title: "Local film",
    status: "watched",
    watched: 1,
  };
  api.ReviewImport.mockResolvedValue({ token: "" });
  api.OpenImport.mockResolvedValue({ token: "initial", rows: [row], kept: [] });
  api.MatchImportBatch.mockResolvedValue({
    token: "with-catalog",
    kept: [],
    rows: [
      {
        ...row,
        catalog: { provider: "kitsu", id: "17", title: "Catalog film" },
      },
    ],
  });
  api.ApplyReviewedImport.mockResolvedValue({ count: 1, backup: "" });
  render(<AnimeImport localOnly={false} onBusy={vi.fn()} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Abrir exportación XML de Anime" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Aplicar importación" }),
  );
  expect(await screen.findByText("Entradas aplicadas: 1")).toBeTruthy();
  expect(api.MatchImportBatch).toHaveBeenCalledExactlyOnceWith("initial", [
    "new",
  ]);
  expect(api.ApplyReviewedImport).toHaveBeenCalledExactlyOnceWith(
    "with-catalog",
    false,
  );
});

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manga/models";
import MangaWorkspace from "./MangaWorkspace";

const api = vi.hoisted(() => ({
  List: vi.fn(),
  Save: vi.fn(),
  SetProgress: vi.fn(),
  SetStatus: vi.fn(),
  SearchCatalog: vi.fn(),
  PreviewCatalog: vi.fn(),
  ConfirmCatalog: vi.fn(),
  RefreshCatalog: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/manga",
  () => api,
);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("previews a catalog result before linking it to the selected local entry", async () => {
  const local = new Entry({
    id: "local",
    title: "Local manga",
    status: "reading",
    chapter: 8,
  });
  const candidate = {
    id: "123",
    title: "Catalog manga",
    provider: "mangaupdates",
  };
  const snapshot = {
    ...candidate,
    authors: ["Synthetic author"],
    artists: [],
    coverURL: "",
    synopsis: "Example synopsis",
    year: "2021",
    publicationStatus: "ongoing",
    rating: 8,
    classification: { genres: ["Action"], tags: ["School"], hidden: [] },
  };
  api.List.mockResolvedValue([local]);
  api.SearchCatalog.mockResolvedValue([candidate]);
  api.PreviewCatalog.mockResolvedValue({ token: "fixture-token", snapshot });
  api.ConfirmCatalog.mockResolvedValue({ ...local, catalog: snapshot });
  api.RefreshCatalog.mockResolvedValue({ ...local, catalog: snapshot });
  render(
    <MangaWorkspace canLeave={() => true} onDirty={vi.fn()} onBusy={vi.fn()} />,
  );

  fireEvent.click(await screen.findByRole("button", { name: /Local manga/ }));
  fireEvent.click(screen.getByRole("tab", { name: /catálogo y fuentes/i }));
  fireEvent.click(
    screen.getByRole("button", { name: "Vincular ficha de catálogo" }),
  );
  const search = screen.getByRole("searchbox");
  fireEvent.focus(search);
  fireEvent.click(
    await screen.findByRole("button", {
      name: /Catalog manga.*MangaUpdates/,
    }),
  );
  expect(
    await screen.findByRole("heading", { name: "Catalog manga" }),
  ).toBeTruthy();
  expect(screen.getByText("Example synopsis")).toBeTruthy();
  expect(screen.getByText("Action")).toBeTruthy();
  expect(screen.getByText("School")).toBeTruthy();
  expect(api.ConfirmCatalog).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "Vincular ficha de catálogo" }),
  );
  await screen.findByRole("heading", { name: "Local manga" });
  expect(api.ConfirmCatalog).toHaveBeenCalledExactlyOnceWith(
    "fixture-token",
    "local",
  );
  expect(screen.getByLabelText("Último capítulo leído")).toHaveProperty(
    "value",
    "8",
  );
  fireEvent.click(screen.getByRole("tab", { name: /catálogo y fuentes/i }));
  fireEvent.click(screen.getByRole("button", { name: "Refrescar metadatos" }));
  const notice = await screen.findByText("Metadatos del manga actualizados.");
  expect(notice.closest(".success-toast")).toBeTruthy();
});

it("creates a manga, tracks both counters independently, and filters the local list", async () => {
  let saved = new Entry({ id: "fixture", title: "Fixture", status: "to-read" });
  api.List.mockResolvedValue([
    new Entry({ id: "other", title: "Other title", status: "paused" }),
  ]);
  api.Save.mockImplementation(
    async (input: Entry) => (saved = new Entry({ ...input, id: "fixture" })),
  );
  api.SetProgress.mockImplementation(
    async (_id, chapter, volumesRead) =>
      (saved = new Entry({ ...saved, chapter, volumesRead })),
  );
  api.SetStatus.mockImplementation(
    async (_id, status) => (saved = new Entry({ ...saved, status })),
  );
  render(
    <MangaWorkspace canLeave={() => true} onDirty={vi.fn()} onBusy={vi.fn()} />,
  );
  await screen.findByRole("button", { name: "Ver todos los mangas" });
  fireEvent.click(screen.getByRole("button", { name: "Añadir manga" }));
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Fixture" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar manga" }));
  await screen.findByRole("heading", { name: "Fixture" });
  expect(api.Save).toHaveBeenCalledWith(
    expect.objectContaining({ chapter: 0, volumesRead: null }),
  );
  fireEvent.change(screen.getByLabelText("Último capítulo leído"), {
    target: { value: "8" },
  });
  fireEvent.change(screen.getByLabelText("Volúmenes leídos"), {
    target: { value: "0" },
  });
  fireEvent.blur(screen.getByLabelText("Último capítulo leído"), {
    relatedTarget: screen.getByLabelText("Volúmenes leídos"),
  });
  expect(api.SetProgress).not.toHaveBeenCalled();
  fireEvent.blur(screen.getByLabelText("Volúmenes leídos"));
  const toast = await screen.findByRole("status");
  expect(toast.classList.contains("success-toast")).toBe(true);
  expect(toast.textContent).toContain("Progreso guardado.");
  expect(api.SetProgress).toHaveBeenCalledExactlyOnceWith("fixture", 8, 0);
  const tracking = within(screen.getByRole("region", { name: "Seguimiento" }));
  expect(
    tracking.getByRole("combobox", { name: "Puntaje personal" }),
  ).toBeTruthy();
  fireEvent.change(tracking.getByLabelText("Estado de lectura"), {
    target: { value: "caught-up" },
  });
  await screen.findByDisplayValue("Al día");
  fireEvent.click(screen.getByRole("button", { name: "Volver al portal" }));
  fireEvent.click(screen.getByRole("button", { name: /Al día:?\s*1 obras/ }));
  const table = within(screen.getByRole("table", { name: "Listado de manga" }));
  expect(table.getByRole("button", { name: "Fixture" })).toBeTruthy();
  expect(table.queryByRole("button", { name: "Other title" })).toBeNull();
  expect(table.getByRole("cell", { name: "0" })).toBeTruthy();
});

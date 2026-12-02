import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  Entry,
  Snapshot,
} from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import ManhwaWorkspace from "./ManhwaWorkspace";

const api = vi.hoisted(() => ({
  CheckReleases: vi.fn().mockResolvedValue(undefined),
  List: vi.fn(),
  Save: vi.fn(),
  SetChapter: vi.fn(),
  SetStatus: vi.fn(),
  SearchCatalog: vi.fn(),
  PreviewCatalog: vi.fn(),
  LinkCatalog: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/manhwa",
  () => api,
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("abre la ficha del catálogo antes de guardar y separa enlaces y notas", async () => {
  const snapshot = new Snapshot({
    id: "123",
    title: "Obra remota",
    synopsis:
      "Resumen de ejemplo.\n\n**Official Translations:**\n[English](https://example.com/edition)",
    rating: 8.25,
    votes: 12,
  });
  const saved = new Entry({
    id: "local",
    title: snapshot.title,
    catalog: snapshot,
    status: "to-read",
    translationLanguage: "en",
  });
  api.List.mockResolvedValue([]);
  api.SearchCatalog.mockResolvedValue([
    { id: snapshot.id, title: snapshot.title },
  ]);
  api.PreviewCatalog.mockResolvedValue(snapshot);
  api.LinkCatalog.mockResolvedValue(saved);
  api.Save.mockImplementation(async (entry: Entry) => entry);
  render(
    <ManhwaWorkspace
      canLeave={() => true}
      onBusy={vi.fn()}
      onDirty={vi.fn()}
    />,
  );
  fireEvent.change(
    await screen.findByRole("searchbox", { name: "Buscar manhwa" }),
    { target: { value: "Obra remota" } },
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /Obra remota.*MangaUpdates/ }),
  );
  const preview = await screen.findByRole("region", {
    name: "Ficha de catálogo de manhwa",
  });
  expect(api.LinkCatalog).not.toHaveBeenCalled();
  expect(
    within(preview).getByRole("tab", { name: "Identificadores y fuentes" }),
  ).toBeTruthy();
  expect(
    within(preview).getByRole("region", { name: "Seguimiento" }),
  ).toBeTruthy();
  expect(
    within(preview).getByLabelText("Puntaje de MangaUpdates"),
  ).toBeTruthy();
  fireEvent.click(
    within(preview).getByRole("button", { name: "Añadir a mi biblioteca" }),
  );
  await screen.findByRole("region", { name: "Ficha de manhwa" });
  expect(api.LinkCatalog).toHaveBeenCalledWith("", "123");
  expect(screen.queryByRole("link", { name: /example\.com/ })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Enlaces" }));
  expect(screen.getByRole("link", { name: /example\.com/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Copiar enlace/ })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Notas" }));
  fireEvent.change(screen.getByLabelText("Notas personales"), {
    target: { value: "Mi nota" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar notas" }));
  expect(api.Save).toHaveBeenCalledWith(
    expect.objectContaining({ notes: "Mi nota" }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("checkbox", { name: "En propiedad" }),
    ).toHaveProperty("disabled", false),
  );
  fireEvent.click(screen.getByRole("tab", { name: "Seguimiento" }));
  fireEvent.change(screen.getByLabelText("Dónde lo leo"), {
    target: { value: "Mi lector" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Guardar lugar de lectura" }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("region", { name: "Seguimiento" }).textContent,
    ).toContain("Mi lector"),
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Tiene edición R+19" }));
  expect(api.Save).toHaveBeenLastCalledWith(
    expect.objectContaining({
      readingLocation: "Mi lector",
      adultEdition: true,
      notes: "Mi nota",
    }),
  );
});

it("shows a checked release and clears the alert when the reader reaches it", async () => {
  const entry = new Entry({
    id: "synthetic",
    title: "Ejemplo",
    status: "caught-up",
    chapter: 41,
    translationLanguage: "en",
    translationGroupId: "456",
    catalog: new Snapshot({ id: "123" }),
  });
  const checked = new Entry({
    ...entry,
    releaseCheck: { chapter: 42, checkedAt: "2026-11-30T12:00:00Z" },
  });
  api.List.mockResolvedValueOnce([entry]).mockResolvedValueOnce([checked]);
  api.SetChapter.mockResolvedValue(new Entry({ ...checked, chapter: 42 }));
  render(
    <ManhwaWorkspace
      canLeave={() => true}
      onBusy={vi.fn()}
      onDirty={vi.fn()}
    />,
  );
  await screen.findByLabelText("Capítulo nuevo");
  fireEvent.click(screen.getByRole("button", { name: /Ejemplo.*Cap\. 41/ }));
  expect(
    screen.getByText(/Cap\. 42 registrado · leíste hasta el 41/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sumar un capítulo" }));
  await screen.findByDisplayValue("42");
  expect(screen.queryByText(/leíste hasta/)).toBeNull();
  expect(screen.getByLabelText("Estado de lectura")).toHaveProperty(
    "value",
    "caught-up",
  );
  expect(api.SetStatus).not.toHaveBeenCalled();
});

it("creates a local entry, keeps Al día when updating the chapter, and filters the list by state", async () => {
  const saved = new Entry({
    id: "synthetic",
    title: "Ejemplo",
    status: "caught-up",
    chapter: 41,
    translationLanguage: "en",
    translatedChapter: 41,
  });
  api.List.mockResolvedValue([]);
  api.Save.mockResolvedValue(saved);
  api.SetChapter.mockResolvedValue(new Entry({ ...saved, chapter: 42 }));
  render(
    <ManhwaWorkspace
      canLeave={() => true}
      onBusy={vi.fn()}
      onDirty={vi.fn()}
    />,
  );
  await screen.findByText(/Añadí tu primer manhwa/);
  fireEvent.click(screen.getByRole("button", { name: "Añadir manhwa" }));
  expect(screen.getByLabelText("Idioma de traducción")).toHaveProperty(
    "value",
    "en",
  );
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Ejemplo" },
  });
  fireEvent.change(screen.getByLabelText("Estado de lectura"), {
    target: { value: "caught-up" },
  });
  fireEvent.change(screen.getByLabelText("Último capítulo leído"), {
    target: { value: "41" },
  });
  fireEvent.change(screen.getByLabelText("Último capítulo traducido"), {
    target: { value: "41" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar manhwa" }));
  expect(api.Save).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Ejemplo",
      chapter: 41,
      status: "caught-up",
      translatedChapter: 41,
    }),
  );
  const tracking = await screen.findByRole("region", { name: "Seguimiento" });
  fireEvent.change(within(tracking).getByLabelText("Último capítulo leído"), {
    target: { value: "41.5" },
  });
  fireEvent.blur(within(tracking).getByLabelText("Último capítulo leído"));
  expect(api.SetChapter).not.toHaveBeenCalled();
  expect(
    within(tracking).getByLabelText("Último capítulo leído"),
  ).toHaveProperty("value", "41");
  fireEvent.click(
    within(tracking).getByRole("button", { name: "Sumar un capítulo" }),
  );
  await screen.findByDisplayValue("42");
  expect(api.SetChapter).toHaveBeenCalledWith("synthetic", 42);
  expect(within(tracking).getByLabelText("Estado de lectura")).toHaveProperty(
    "value",
    "caught-up",
  );
  expect(api.SetStatus).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Volver al portal" }));
  fireEvent.click(screen.getByRole("button", { name: "Ver al día (1)" }));
  fireEvent.click(screen.getByRole("button", { name: "Al día" }));
  expect(screen.getByRole("row", { name: /Ejemplo.*Cap\. 42/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Leyendo" }));
  expect(screen.queryByRole("button", { name: /Ejemplo/ })).toBeNull();
});

it("explores only the local backlog, combines terms and keeps them when returning from a profile", async () => {
  const make = (
    title: string,
    status: string,
    genres: string[],
    tags: string[],
    originalChapters: number | null,
  ) =>
    new Entry({
      id: title,
      title,
      status,
      originalChapters,
      translatedChapter: 21,
      translationLanguage: "en",
      classification: { genres, tags, hidden: [] },
    });
  api.List.mockResolvedValue([
    new Entry({
      ...make("Atlas", "to-read", ["Fantasía"], ["Intriga"], 150),
      owned: true,
    }),
    make("Brújula", "to-read", ["Romance"], ["Intriga"], 99),
    make("Costa", "to-read", ["Romance"], ["Viajes"], null),
    make("Desierto", "reading", ["Romance"], ["Intriga"], 201),
  ]);
  render(
    <ManhwaWorkspace
      localOnly
      canLeave={() => true}
      onBusy={vi.fn()}
      onDirty={vi.fn()}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "¿Qué leo ahora?" }),
  );
  expect(screen.queryByRole("button", { name: "Desierto" })).toBeNull();
  expect(screen.getByText("150 caps.").getAttribute("data-tone")).toBe("long");
  expect(screen.getByText("99 caps.").getAttribute("data-tone")).toBe("short");
  expect(screen.getByText("150 caps.", { exact: false })).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: "Propiedad" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  const filters = within(
    screen.getByRole("region", { name: "Filtros de lectura" }),
  );
  expect(
    filters.getByRole("combobox", { name: "Estado de publicación" }),
  ).toBeTruthy();
  expect(
    filters.getByRole("combobox", { name: "Longitud del original" }),
  ).toBeTruthy();
  const genres = screen.getByRole("combobox", {
    name: /Agregar filtro de géneros/,
  });
  fireEvent.change(genres, { target: { value: "Fantasía" } });
  fireEvent.change(genres, { target: { value: "Romance" } });
  fireEvent.change(
    screen.getByRole("combobox", { name: /Agregar filtro de etiquetas/ }),
    { target: { value: "Intriga" } },
  );
  expect(screen.getByRole("button", { name: "Atlas" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Brújula" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Costa" })).toBeNull();
  fireEvent.change(filters.getByRole("combobox", { name: "Propiedad" }), {
    target: { value: "not-owned" },
  });
  expect(screen.queryByRole("button", { name: "Atlas" })).toBeNull();
  expect(screen.getByRole("button", { name: "Brújula" })).toBeTruthy();
  fireEvent.change(filters.getByRole("combobox", { name: "Propiedad" }), {
    target: { value: "owned" },
  });
  expect(screen.queryByRole("button", { name: "Brújula" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Atlas" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Volver a ¿Qué leo ahora?" }),
  );
  expect(
    screen.getByRole("button", { name: /Quitar filtro Intriga/ }),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Costa" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Brújula" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  expect(screen.getByRole("button", { name: "Costa" })).toBeTruthy();
  expect(api.CheckReleases).not.toHaveBeenCalled();
});

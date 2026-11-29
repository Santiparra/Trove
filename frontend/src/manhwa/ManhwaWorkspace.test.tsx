import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import ManhwaWorkspace from "./ManhwaWorkspace";

const api = vi.hoisted(() => ({
  List: vi.fn(),
  Save: vi.fn(),
  SetChapter: vi.fn(),
  SetStatus: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/manhwa",
  () => api,
);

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
  expect(
    within(tracking).getByRole("button", { name: "Guardar capítulo" }),
  ).toHaveProperty("disabled", true);
  fireEvent.click(within(tracking).getByRole("button", { name: "Descartar" }));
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
  fireEvent.click(screen.getByRole("button", { name: "Volver al listado" }));
  fireEvent.click(screen.getByRole("button", { name: "Al día" }));
  expect(
    screen.getByRole("button", { name: /Ejemplo.*Cap\. 42/ }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Leyendo" }));
  expect(screen.queryByRole("button", { name: /Ejemplo/ })).toBeNull();
});

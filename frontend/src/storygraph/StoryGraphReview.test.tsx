import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type {
  Impact,
  Review,
  Target,
} from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import StoryGraphReview from "./StoryGraphReview";

const api = vi.hoisted(() => ({
  Current: vi.fn(),
  CloseReview: vi.fn(),
  OpenCSV: vi.fn(),
  SetDestinations: vi.fn(),
  SetPolicies: vi.fn(),
  Decide: vi.fn(),
  DecideManualBatch: vi.fn(),
  FindTargets: vi.fn(),
  PreviewTarget: vi.fn(),
  InspectImpact: vi.fn(),
  ContinueImpact: vi.fn(),
  Apply: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph",
  () => api,
);

const malAPI = vi.hoisted(() => ({
  Current: vi.fn(),
  OpenExport: vi.fn(),
  SetDestinations: vi.fn(),
  SetPolicies: vi.fn(),
  SetQueue: vi.fn(),
  InspectImpact: vi.fn(),
  Apply: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/myanimelist",
  () => malAPI,
);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it("runs a MyAnimeList export through the shared destination, queue, and impact controls", async () => {
  const review = {
    id: "mal-review",
    fileName: "synthetic.xml.gz",
    mangaPolicy: "add",
    novelsPolicy: "update",
    queue: "",
    rows: [
      {
        number: 1,
        malID: "42",
        title: "Synthetic series",
        status: "reading",
        chaptersRead: 0,
        volumesRead: 7,
        destination: "",
      },
    ],
  };
  const assigned = {
    ...review,
    rows: [{ ...review.rows[0], destination: "manga" }],
  };
  const impact: Impact = {
    medium: "manga",
    policy: "add",
    token: "reviewed-impact",
    allowed: true,
    added: 1,
    updated: 0,
    kept: 0,
    pending: 0,
    undecided: 0,
    discarded: 0,
    removed: 0,
    removedVolumes: 0,
    clearsLibrary: false,
    rows: [],
  };
  malAPI.Current.mockResolvedValue(null);
  malAPI.OpenExport.mockResolvedValue(review);
  malAPI.SetDestinations.mockResolvedValue(assigned);
  malAPI.SetQueue.mockResolvedValue({ ...assigned, queue: "paused" });
  malAPI.InspectImpact.mockResolvedValue(impact);
  malAPI.Apply.mockResolvedValue({ impact });

  render(<StoryGraphReview source="myanimelist" onBusy={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Abrir exportación XML" }),
  );
  expect(malAPI.OpenExport).toHaveBeenCalledExactlyOnceWith("");
  const destination = await screen.findByRole("group", {
    name: "Destino de la fila 1",
  });
  fireEvent.click(within(destination).getByRole("button", { name: "Manga" }));
  expect(malAPI.SetDestinations).toHaveBeenCalledExactlyOnceWith(
    "mal-review",
    "manga",
    [1],
  );
  const startQueue = await screen.findByRole("button", {
    name: "Buscar coincidencias",
  });
  await waitFor(() => expect(startQueue).toHaveProperty("disabled", false));
  fireEvent.click(startQueue);
  expect(malAPI.SetQueue).toHaveBeenCalledExactlyOnceWith(
    "mal-review",
    "running",
  );
  expect(
    await screen.findByRole("region", { name: "Conciliación en Manga" }),
  ).toBeTruthy();
  fireEvent.click(
    await screen.findByRole("button", { name: "Revisar impacto en Manga" }),
  );
  expect(malAPI.InspectImpact).toHaveBeenCalledExactlyOnceWith(
    "mal-review",
    "manga",
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Aplicar en Manga" }),
  );
  expect(malAPI.Apply).toHaveBeenCalledExactlyOnceWith(
    "mal-review",
    "manga",
    "reviewed-impact",
  );
  expect(api.Current).not.toHaveBeenCalled();
});

it.each([
  [false, "Cancelar importación"],
  [true, "Finalizar revisión"],
] as const)(
  "closes the saved CSV and restores the empty state (applied: %s)",
  async (applied, label) => {
    api.Current.mockResolvedValue({
      id: "review",
      fileName: "synthetic.csv",
      booksPolicy: "add",
      novelsPolicy: "add",
      applied,
      rows: [
        {
          number: 2,
          fields: { title: "Fixture" },
          destination: "",
          rating: null,
        },
      ],
    });
    api.CloseReview.mockResolvedValue(undefined);
    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    render(<StoryGraphReview onBusy={vi.fn()} />);
    const close = await screen.findByRole("button", { name: label });
    fireEvent.click(close);
    expect(api.CloseReview).not.toHaveBeenCalled();
    fireEvent.click(close);
    expect(
      await screen.findByRole("button", { name: "Abrir CSV" }),
    ).toBeTruthy();
    expect(screen.queryByText("synthetic.csv")).toBeNull();
    expect(api.CloseReview).toHaveBeenCalledExactlyOnceWith("review");
    expect(confirm).toHaveBeenCalledTimes(2);
  },
);

it("identifies the current lookup and highlights matches that need review", async () => {
  api.Current.mockResolvedValue({
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "add",
    novelsPolicy: "add",
    queue: "running",
    processing: { number: 2, medium: "books" },
    rows: [
      {
        number: 2,
        fields: { title: "Active fixture" },
        destination: "books",
        rating: null,
      },
      {
        number: 3,
        fields: { title: "Review fixture" },
        destination: "books",
        rating: null,
        matches: { books: { state: "review", target: null } },
      },
    ],
  });
  render(<StoryGraphReview onBusy={vi.fn()} />);
  expect(
    await screen.findByText("Comprobando Active fixture · Libros"),
  ).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: /Acción pendiente: revisá 1/ })
      .getAttribute("href"),
  ).toBe("#storygraph-matching");
  const matching = within(
    screen.getByRole("region", { name: "2. Conciliación" }),
  );
  fireEvent.click(matching.getByRole("button", { name: /^1 .*revisión/i }));
  expect(matching.getByText("Review fixture")).toBeTruthy();
  expect(matching.queryByText("Active fixture")).toBeNull();
});

it("continues catalog preparation automatically and shows which rows still block a rebuild", async () => {
  api.Current.mockResolvedValue({
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "add",
    novelsPolicy: "replace",
    rows: [
      {
        number: 2,
        fields: { title: "Fixture" },
        destination: "light-novels",
        rating: null,
      },
    ],
  });
  const impact: Impact = {
    medium: "light-novels",
    policy: "replace",
    token: "more",
    allowed: false,
    added: 0,
    updated: 0,
    kept: 0,
    pending: 1,
    undecided: 0,
    discarded: 0,
    removed: 0,
    removedVolumes: 0,
    clearsLibrary: false,
    rows: [
      { number: 2, title: "Fixture", action: "pending", needsCatalog: true },
    ],
  };
  let finish!: (result: Impact) => void;
  api.InspectImpact.mockResolvedValue(impact);
  api.ContinueImpact.mockReturnValue(
    new Promise<Impact>((resolve) => {
      finish = resolve;
    }),
  );

  render(<StoryGraphReview onBusy={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Revisar impacto en Novelas ligeras",
    }),
  );
  expect(
    await screen.findByText(/Cargando datos de catálogo.*1 filas/),
  ).toBeTruthy();
  expect(api.ContinueImpact).toHaveBeenCalledExactlyOnceWith(
    "review",
    "light-novels",
    "more",
  );
  finish({
    ...impact,
    token: "finished",
    rows: [
      { number: 2, title: "Fixture", action: "pending", catalogFailed: true },
    ],
  });
  expect(
    await screen.findByText(/No se pudieron completar 1 consultas/),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Reconstruir Novelas ligeras" }),
  ).toHaveProperty("disabled", true);
  expect(api.InspectImpact).toHaveBeenCalledTimes(1);
  expect(api.ContinueImpact).toHaveBeenCalledTimes(1);
});

it("sorts titles and applies the destination only to checked rows", async () => {
  const review: Review = {
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "add",
    novelsPolicy: "add",
    rows: ["Series 12", "Series 2", "Other"].map((title, i) => ({
      number: i + 2,
      fields: { title },
      destination: "",
      rating: null,
    })),
  };
  api.Current.mockResolvedValue(review);
  api.SetDestinations.mockResolvedValue(review);
  render(<StoryGraphReview onBusy={vi.fn()} />);
  const destinations = within(
    await screen.findByRole("region", { name: "1. Asignar destinos" }),
  );
  const checks = destinations.getAllByRole("checkbox");
  expect(checks.map((box) => box.getAttribute("aria-label"))).toEqual([
    "Seleccionar Other (fila 4)",
    "Seleccionar Series 2 (fila 3)",
    "Seleccionar Series 12 (fila 2)",
  ]);
  fireEvent.click(checks[1]);
  fireEvent.click(checks[2]);
  fireEvent.change(destinations.getByLabelText("Destino en bloque"), {
    target: { value: "light-novels" },
  });
  fireEvent.click(
    destinations.getByRole("button", {
      name: "Asignar a 2 filas seleccionadas",
    }),
  );
  await waitFor(() =>
    expect(api.SetDestinations).toHaveBeenCalledExactlyOnceWith(
      "review",
      "light-novels",
      [2, 3],
    ),
  );
});

it("fetches details only after choosing a candidate and confirms the link separately", async () => {
  const candidate = {
    kind: "hardcover",
    id: "123",
    title: "Edition candidate",
  };
  const review: Review = {
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "add",
    novelsPolicy: "add",
    rows: [
      {
        number: 2,
        fields: { title: "Fixture" },
        destination: "books",
        rating: null,
      },
    ],
  };
  api.Current.mockResolvedValue(review);
  api.FindTargets.mockResolvedValue([candidate]);
  api.PreviewTarget.mockResolvedValue({
    target: candidate,
    authors: ["Synthetic author"],
    publishedOn: "2020",
    isbn: "9780140328721",
  });
  api.Decide.mockResolvedValue(review);
  render(<StoryGraphReview onBusy={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Revisar destino" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Buscar en catálogo" }));
  const result = await screen.findByRole("button", {
    name: /Edition candidate/,
  });
  expect(api.PreviewTarget).not.toHaveBeenCalled();
  fireEvent.click(result);
  expect(await screen.findByText("Synthetic author")).toBeTruthy();
  expect(api.PreviewTarget).toHaveBeenCalledExactlyOnceWith("books", candidate);
  expect(api.Decide).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar vínculo" }));
  await waitFor(() =>
    expect(api.Decide).toHaveBeenCalledExactlyOnceWith(
      "review",
      2,
      "books",
      candidate,
    ),
  );
});

it("blocks a pending reconstruction and requires confirmation after reviewing its new impact", async () => {
  const review: Review = {
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "replace",
    novelsPolicy: "add",
    rows: [
      {
        number: 2,
        fields: { title: "Example" },
        rating: null,
        destination: "books",
      },
    ],
  };
  const impact: Impact = {
    medium: "books",
    policy: "replace",
    token: "blocked",
    allowed: false,
    added: 0,
    updated: 0,
    kept: 0,
    pending: 1,
    undecided: 0,
    discarded: 0,
    removed: 1,
    removedVolumes: 0,
    clearsLibrary: false,
    rows: [],
  };
  const ready = {
    ...impact,
    token: "confirmed",
    allowed: true,
    pending: 0,
    added: 1,
  };
  api.Current.mockResolvedValue(review);
  api.InspectImpact.mockResolvedValueOnce(impact).mockResolvedValueOnce(ready);
  api.Apply.mockResolvedValue({ impact: ready, backupPath: "example.sqlite" });

  render(<StoryGraphReview onBusy={vi.fn()} />);
  const inspect = await screen.findByRole("button", {
    name: "Revisar impacto en Libros",
  });
  fireEvent.click(inspect);
  const name = { name: "Reconstruir Libros" };
  expect(await screen.findByRole("button", name)).toHaveProperty(
    "disabled",
    true,
  );
  expect(api.Apply).not.toHaveBeenCalled();

  fireEvent.click(inspect);
  const confirmation = await screen.findByRole("checkbox", {
    name: /Confirmo reconstruir/,
  });
  expect(screen.getByRole("button", name)).toHaveProperty("disabled", true);
  fireEvent.click(confirmation);
  fireEvent.click(screen.getByRole("button", name));
  expect(api.Apply).toHaveBeenCalledExactlyOnceWith(
    "review",
    "books",
    "confirmed",
  );
  await screen.findByText("Copia previa: example.sqlite");
});

it("confirms a manual novel volume without changing the book match", async () => {
  const review: Review = {
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "add",
    novelsPolicy: "add",
    queue: "paused",
    rows: [
      {
        number: 2,
        fields: { title: "Example" },
        rating: null,
        destination: "both",
        matches: {
          books: {
            state: "ready",
            target: { kind: "local", id: "local-book", title: "Local book" },
          },
          "light-novels": { state: "review", target: null },
        },
      },
    ],
  };
  api.Current.mockResolvedValue(review);
  api.Decide.mockImplementation(
    async (_id, _number, medium, target: Target) => ({
      ...review,
      rows: [
        {
          ...review.rows[0],
          matches: {
            ...review.rows[0].matches,
            [medium]: { state: "ready", target },
          },
        },
      ],
    }),
  );

  render(<StoryGraphReview onBusy={vi.fn()} />);
  const novel = await screen.findByRole("region", {
    name: "Conciliación en Novelas ligeras",
  });
  fireEvent.click(
    within(novel).getByRole("button", { name: "Revisar destino" }),
  );
  fireEvent.click(
    within(novel).getByRole("button", { name: "Añadir sin catálogo" }),
  );
  const confirm = within(novel).getByRole("button", {
    name: "Confirmar destino del volumen",
  });
  expect(confirm).toHaveProperty("disabled", true);
  fireEvent.change(within(novel).getByLabelText("Nombre de la novela local"), {
    target: { value: "Local novel" },
  });
  fireEvent.change(within(novel).getByLabelText("Número de volumen"), {
    target: { value: "3" },
  });
  fireEvent.click(confirm);

  expect(api.Decide).toHaveBeenCalledExactlyOnceWith(
    "review",
    2,
    "light-novels",
    {
      kind: "manual",
      id: "",
      title: "Local novel",
      volume: 3,
    },
  );
  await within(novel).findByText("Local novel · Vol. 3 · Sin catálogo");
  const books = screen.getByRole("region", { name: "Conciliación en Libros" });
  expect(within(books).getByText("Local book")).toBeTruthy();
});

it.each(["storygraph", "myanimelist"] as const)(
  "%s changes only filtered rows in bulk and restores saved decisions after leaving the screen",
  async (source) => {
    const backend = source === "myanimelist" ? malAPI : api;
    const fileName =
      source === "myanimelist" ? "synthetic.xml.gz" : "synthetic.csv";
    let review: Review = {
      id: "review",
      fileName,
      booksPolicy: "add",
      novelsPolicy: "add",
      rows: Array.from({ length: 42 }, (_, i) => ({
        number: i + 2,
        fields: { title: i === 41 ? "Other work" : `Series ${i}` },
        rating: null,
        destination: "",
      })),
    };
    const native = () =>
      source === "storygraph"
        ? review
        : {
            ...review,
            mangaPolicy: review.booksPolicy,
            rows: review.rows.map((row) => ({
              ...row,
              malID: String(row.number),
              title: row.fields.title,
              status: "to-read",
            })),
          };
    backend.Current.mockImplementation(async () => native());
    backend.SetDestinations.mockImplementation(
      async (_id, destination, numbers: number[]) => {
        review = {
          ...review,
          rows: review.rows.map((row) =>
            numbers.includes(row.number) ? { ...row, destination } : row,
          ),
        };
        return native();
      },
    );
    backend.SetPolicies.mockImplementation(
      async (_id, booksPolicy, novelsPolicy) => {
        review = { ...review, booksPolicy, novelsPolicy };
        return native();
      },
    );

    const view = render(<StoryGraphReview source={source} onBusy={vi.fn()} />);
    await screen.findByText(fileName);
    const destinations = screen.getByRole("region", {
      name: "1. Asignar destinos",
    });
    const matching = screen.getByRole("region", { name: "2. Conciliación" });
    fireEvent.change(within(destinations).getByRole("searchbox"), {
      target: { value: "Series" },
    });
    fireEvent.change(screen.getByLabelText("Destino en bloque"), {
      target: { value: "both" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Asignar a 41 filas filtradas" }),
    );
    expect(backend.SetDestinations).toHaveBeenCalledWith(
      "review",
      "both",
      Array.from({ length: 41 }, (_, i) => i + 2),
    );
    await screen.findByText("42 filas · 1 sin decidir");
    fireEvent.change(within(matching).getByRole("searchbox"), {
      target: { value: "Series 40" },
    });
    expect(
      within(matching).getAllByRole("button", { name: "Revisar destino" }),
    ).toHaveLength(2);
    expect(
      within(destinations).queryByRole("button", { name: "Revisar destino" }),
    ).toBeNull();
    expect(
      within(destinations).getByRole("button", { name: "Siguiente" }),
    ).toHaveProperty("disabled", false);
    fireEvent.change(screen.getByLabelText("Política de Novelas ligeras"), {
      target: { value: "update" },
    });
    await waitFor(() =>
      expect(
        screen.getByLabelText("Política de Novelas ligeras"),
      ).toHaveProperty("value", "update"),
    );
    view.unmount();

    render(<StoryGraphReview source={source} onBusy={vi.fn()} />);
    expect(
      await screen.findByLabelText(
        source === "myanimelist" ? "Política para Manga" : "Política de Libros",
      ),
    ).toHaveProperty("value", "add");
    expect(screen.getByLabelText("Política de Novelas ligeras")).toHaveProperty(
      "value",
      "update",
    );
    const first = screen.getByRole("group", { name: "Destino de la fila 2" });
    expect(
      within(first).getByRole("button", { name: "Ambos", pressed: true }),
    ).toBeTruthy();
    fireEvent.click(
      within(
        screen.getByRole("region", { name: "1. Asignar destinos" }),
      ).getByRole("button", { name: "Siguiente" }),
    );
    expect(
      screen.getByRole("group", { name: "Destino de la fila 42" }),
    ).toBeTruthy();
    fireEvent.change(
      within(
        screen.getByRole("region", { name: "1. Asignar destinos" }),
      ).getByRole("searchbox"),
      {
        target: { value: "Other work" },
      },
    );
    const last = screen.getByRole("group", { name: "Destino de la fila 43" });
    expect(
      within(last).getByRole("button", { name: "Sin decidir", pressed: true }),
    ).toBeTruthy();
  },
);

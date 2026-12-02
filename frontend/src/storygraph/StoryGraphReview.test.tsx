import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import StoryGraphReview from "./StoryGraphReview";

const api = vi.hoisted(() => ({
  Current: vi.fn(),
  OpenCSV: vi.fn(),
  SetDestinations: vi.fn(),
  SetPolicies: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph",
  () => api,
);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("changes only filtered rows in bulk and restores saved decisions after leaving the screen", async () => {
  let review: Review = {
    id: "review",
    fileName: "synthetic.csv",
    booksPolicy: "add",
    novelsPolicy: "add",
    rows: Array.from({ length: 42 }, (_, i) => ({
      number: i + 2,
      fields: { title: i === 41 ? "Other work" : `Series ${i}` },
      rating: null,
      destination: "",
    })),
  };
  api.Current.mockImplementation(async () => review);
  api.SetDestinations.mockImplementation(
    async (_id, destination, numbers: number[]) => {
      review = {
        ...review,
        rows: review.rows.map((row) =>
          numbers.includes(row.number) ? { ...row, destination } : row,
        ),
      };
      return review;
    },
  );
  api.SetPolicies.mockImplementation(
    async (_id, booksPolicy, novelsPolicy) =>
      (review = { ...review, booksPolicy, novelsPolicy }),
  );

  const view = render(<StoryGraphReview onBusy={vi.fn()} />);
  await screen.findByText("synthetic.csv");
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "Series" },
  });
  fireEvent.change(screen.getByLabelText("Destino en bloque"), {
    target: { value: "both" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Asignar a 41 filas filtradas" }),
  );
  expect(api.SetDestinations).toHaveBeenCalledWith(
    "review",
    "both",
    Array.from({ length: 41 }, (_, i) => i + 2),
  );
  await screen.findByText("42 filas · 1 sin decidir");
  fireEvent.change(screen.getByLabelText("Política de Novelas ligeras"), {
    target: { value: "update" },
  });
  await waitFor(() =>
    expect(screen.getByLabelText("Política de Novelas ligeras")).toHaveProperty(
      "value",
      "update",
    ),
  );
  view.unmount();

  render(<StoryGraphReview onBusy={vi.fn()} />);
  expect(await screen.findByLabelText("Política de Libros")).toHaveProperty(
    "value",
    "add",
  );
  expect(screen.getByLabelText("Política de Novelas ligeras")).toHaveProperty(
    "value",
    "update",
  );
  const first = screen.getByRole("group", { name: "Destino de la fila 2" });
  expect(
    within(first).getByRole("button", { name: "Ambos", pressed: true }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
  const last = screen.getByRole("group", { name: "Destino de la fila 43" });
  expect(
    within(last).getByRole("button", { name: "Sin decidir", pressed: true }),
  ).toBeTruthy();
});

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  Book,
  Dashboard,
  ReadingYear,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import BookPortal from "./BookPortal";

afterEach(cleanup);

it("limita el estante a cinco portadas y permite explorar meses y destacados por año", () => {
  const books = Array.from(
    { length: 6 },
    (_, i) => new Book({ id: String(i), title: `Libro ${i}` }),
  );
  const year = new ReadingYear({
    year: 2026,
    finished: 3,
    pages: 960,
    estimated: 1,
    startedBooks: 4,
    finishedStartedBooks: 3,
    months: Array.from({ length: 12 }, (_, i) => ({
      finished: i === 1 ? 2 : i === 2 ? 1 : 0,
      pages: i === 1 ? 360 : i === 2 ? 600 : 0,
      estimated: i === 1 ? 1 : 0,
    })),
    highlights: [{ bookId: "0", title: "Libro 0", rating: 9.25 }],
    topAuthors: [{ label: "Autora de ejemplo", count: 2 }],
    languages: [
      { label: "en", count: 2 },
      { label: "", count: 1 },
    ],
    ratings: [{ rating: 9.25, count: 2 }],
    averageRating: 9.25,
  });
  const prior = new ReadingYear({ year: 2025 });
  const onBook = vi.fn();
  const onList = vi.fn();
  render(
    <BookPortal
      summary={
        new Dashboard({
          medium: "books",
          currentlyReading: books,
          annual: [year, prior],
        })
      }
      statuses={[]}
      busy={false}
      onBook={onBook}
      onList={onList}
    />,
  );
  const shelf = within(screen.getByRole("region", { name: "Leyendo ahora" }));
  expect(shelf.getAllByRole("button", { name: /^Abrir Libro/ })).toHaveLength(
    5,
  );
  expect(shelf.queryByRole("combobox")).toBeNull();
  fireEvent.click(shelf.getByRole("button", { name: "Ver listado" }));
  expect(onList).toHaveBeenCalledWith("reading");
  expect(screen.getByText("75%")).toBeTruthy();
  expect(screen.getByText("Autora de ejemplo")).toBeTruthy();
  expect(screen.getByText("inglés")).toBeTruthy();
  expect(screen.getByText("Sin idioma registrado")).toBeTruthy();
  expect(screen.getByText("2 con puntaje · 1 sin puntuar")).toBeTruthy();
  expect(screen.getByText(/Mayor actividad: febrero/i)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Páginas" }));
  expect(screen.getByText(/Mayor actividad: marzo/i)).toBeTruthy();
  const highlights = within(
    screen.getByRole("region", { name: "Destacados del año" }),
  );
  fireEvent.click(highlights.getByRole("button", { name: /Libro 0/ }));
  expect(onBook).toHaveBeenCalledWith({ id: "0" });
  fireEvent.change(screen.getByRole("combobox", { name: "Año de lectura" }), {
    target: { value: "2025" },
  });
  expect(
    screen.getByText(/Sin finalizaciones con fecha registrada/),
  ).toBeTruthy();
  expect(highlights.queryByRole("button")).toBeNull();
  expect(screen.queryByText("Autora de ejemplo")).toBeNull();
  expect(
    screen.getByText(/Todavía no hay calificaciones personales/),
  ).toBeTruthy();
});

it("mantiene accesibles todos los favoritos al cambiar el año", () => {
  const favorites = Array.from({ length: 158 }, (_, i) => ({
    id: `favorite-${i}`,
    title: `Título ${i}`,
    coverURL: "",
  }));
  const onBook = vi.fn();
  render(
    <BookPortal
      summary={
        new Dashboard({
          medium: "books",
          favorites,
          annual: [
            new ReadingYear({ year: 2026 }),
            new ReadingYear({ year: 2025 }),
          ],
        })
      }
      statuses={[]}
      busy={false}
      onBook={onBook}
      onList={vi.fn()}
    />,
  );
  const shelf = within(
    screen.getByRole("region", { name: "Favoritos de todos los tiempos" }),
  );
  expect(shelf.getAllByRole("button")).toHaveLength(158);
  fireEvent.change(screen.getByRole("combobox", { name: "Año de lectura" }), {
    target: { value: "2025" },
  });
  fireEvent.click(
    shelf.getByRole("button", { name: "Abrir favorito Título 157" }),
  );
  expect(onBook).toHaveBeenCalledWith({ id: "favorite-157" });
});

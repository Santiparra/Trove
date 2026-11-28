import type { Book } from "../../bindings/github.com/Santiparra/Trove/internal/books/models";

export type BookColumn = "title" | "series" | "authors" | "rating";
export type BookOrder = {
  column: BookColumn;
  direction: "ascending" | "descending";
};
const compare = new Intl.Collator("es", { numeric: true, sensitivity: "base" })
  .compare;

export function orderBooks(books: Book[], { column, direction }: BookOrder) {
  const value = (book: Book) =>
    column === "series"
      ? book.series?.name
      : column === "authors"
        ? book.authors.join(" · ") || undefined
        : column === "rating"
          ? book.cycle.rating
          : book.title;
  return [...books].sort((a, b) => {
    const x = value(a),
      y = value(b);
    if (x == null && y != null) return 1;
    if (y == null && x != null) return -1;
    let delta =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : compare(String(x ?? ""), String(y ?? ""));
    if (!delta && column === "series" && x != null) {
      const p = a.series?.position,
        q = b.series?.position;
      if (p == null && q != null) return 1;
      if (q == null && p != null) return -1;
      delta = (p ?? 0) - (q ?? 0);
    }
    return (
      delta * (direction === "ascending" ? 1 : -1) ||
      compare(a.title, b.title) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  });
}

import type { Novel } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";

export const novelStatusOrder = [
  "reading",
  "caught-up",
  "up-next",
  "read",
  "paused",
  "did-not-finish",
  "to-read",
];

export type NovelColumn =
  | "title"
  | "authors"
  | "status"
  | "completed"
  | "rating";
export type NovelOrder = {
  column: NovelColumn;
  direction: "ascending" | "descending";
};
export const defaultNovelOrder: NovelOrder = {
  column: "status",
  direction: "ascending",
};
const compareText = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
}).compare;

export function orderNovels(items: Novel[], order = defaultNovelOrder) {
  function value(n: Novel) {
    if (order.column === "authors") return n.authors.join(" · ") || null;
    if (order.column === "status") {
      const rank = novelStatusOrder.indexOf(n.status);
      return rank < 0 ? null : rank;
    }
    return n[order.column];
  }
  return [...items].sort((a, b) => {
    const x = value(a),
      y = value(b);
    if (x == null && y != null) return 1;
    if (x != null && y == null) return -1;
    const delta =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : compareText(String(x ?? ""), String(y ?? ""));
    return (
      delta * (order.direction === "ascending" ? 1 : -1) ||
      compareText(a.title, b.title) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  });
}

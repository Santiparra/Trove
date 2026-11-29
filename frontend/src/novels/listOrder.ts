import type { Novel } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";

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
const compareText = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
}).compare;

export function orderNovels(
  items: Novel[],
  order: NovelOrder,
  statusLabel: (status: string) => string,
) {
  function value(n: Novel) {
    if (order.column === "authors") return n.authors.join(" · ") || null;
    if (order.column === "status") return statusLabel(n.status);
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

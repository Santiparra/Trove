import { useState } from "react";
import type { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";

export type Column<T = Entry> = [
  string,
  (entry: T) => string | number | null | undefined,
];
const collator = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
});

export function useManhwaSort<T extends { id: string; title: string }>(
  entries: T[],
  columns: Column<T>[],
) {
  const [sort, setSort] = useState({ index: 0, ascending: true });
  const value = columns[sort.index][1];
  const rows = [...entries].sort((a, b) => {
    const x = value(a),
      y = value(b);
    if ((x == null || x === "") !== (y == null || y === ""))
      return x == null || x === "" ? 1 : -1;
    const delta =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : collator.compare(String(x ?? ""), String(y ?? ""));
    return (
      delta * (sort.ascending ? 1 : -1) ||
      collator.compare(a.title, b.title) ||
      a.id.localeCompare(b.id)
    );
  });
  const headers = (
    <thead>
      <tr>
        {columns.map(([label], index) => (
          <th
            key={label}
            scope="col"
            aria-sort={
              sort.index === index
                ? sort.ascending
                  ? "ascending"
                  : "descending"
                : undefined
            }
          >
            <button
              className="quiet"
              type="button"
              onClick={() =>
                setSort({
                  index,
                  ascending: sort.index !== index || !sort.ascending,
                })
              }
            >
              {label}
              {sort.index === index && (
                <span aria-hidden="true"> {sort.ascending ? "↑" : "↓"}</span>
              )}
            </button>
          </th>
        ))}
      </tr>
    </thead>
  );
  return { rows, headers };
}

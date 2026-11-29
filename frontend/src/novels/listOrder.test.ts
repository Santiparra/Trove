import { expect, it } from "vitest";
import { Novel } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import { orderNovels } from "./listOrder";

it("orders personal ratings numerically, with stable ties and unrated titles last", () => {
  const input = [
    new Novel({ id: "missing", title: "A" }),
    new Novel({ id: "z", title: "Z", rating: 9.25 }),
    new Novel({ id: "b", title: "B", rating: 9.25 }),
    new Novel({ id: "max", title: "X", rating: 10 }),
  ];
  const ids = (direction: "ascending" | "descending") =>
    orderNovels(input, { column: "rating", direction }, (status) => status).map(
      (novel) => novel.id,
    );
  expect(ids("descending")).toEqual(["max", "b", "z", "missing"]);
  expect(ids("ascending")).toEqual(["b", "z", "max", "missing"]);
});

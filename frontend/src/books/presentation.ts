import type { Book } from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Choice } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import type { Work } from "../../bindings/github.com/Santiparra/Trove/internal/catalog/models";
import { choiceLabel, message, type Language } from "../i18n/LanguageProvider";

export function representedInLibrary(work: Work, books: Book[]) {
  return books.some((book) => {
    const snapshot = book.edition.catalog;
    return (
      snapshot?.provider === "hardcover" &&
      (work.matchedEditionId
        ? snapshot.edition.id === work.matchedEditionId
        : snapshot.work.id === work.id)
    );
  });
}

export function labelFor(
  options: Choice[],
  value: string,
  language: Language = "es",
) {
  return choiceLabel(
    language,
    "status",
    value,
    options.find((item) => item.value === value)?.label ?? value,
  );
}
export function dateLabel(value: string, language: Language = "es") {
  if (!value) return message(language, "common.notRecorded");
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
export function seriesLabel(book: Book) {
  return book.series
    ? `${book.series.name}${book.series.position !== null ? ` · #${book.series.position}` : ""}`
    : "Sin serie";
}
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

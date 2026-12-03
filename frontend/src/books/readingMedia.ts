import type { Language } from "../i18n/LanguageProvider";

// Presentation labels only. Go validates and enforces the medium for every operation.
const books = {
  medium: "books",
  title: "Libros",
  item: "libro",
  itemName: "Libro",
  plural: "libros",
  library: "Biblioteca de libros",
  detail: "Detalle del libro",
  add: "Añadir libro",
  edit: "Editar libro",
};
const novels = {
  medium: "light-novels",
  title: "Novelas ligeras",
  item: "volumen",
  itemName: "Volumen",
  plural: "volúmenes",
  library: "Biblioteca de novelas ligeras",
  detail: "Detalle del volumen",
  add: "Añadir volumen",
  edit: "Editar volumen",
};
const englishBooks = {
  medium: "books",
  title: "Books",
  item: "book",
  itemName: "Book",
  plural: "books",
  library: "Books library",
  detail: "Book details",
  add: "Add book",
  edit: "Edit book",
};
const englishNovels = {
  medium: "light-novels",
  title: "Light Novels",
  item: "volume",
  itemName: "Volume",
  plural: "volumes",
  library: "Light Novels library",
  detail: "Volume details",
  add: "Add volume",
  edit: "Edit volume",
};

export function readingSection(key: string, language: Language = "es") {
  return key === "books"
    ? readingLabels("books", language)
    : key === "novels"
      ? readingLabels("light-novels", language)
      : null;
}
export function readingLabels(medium: string, language: Language = "es") {
  return language === "en"
    ? medium === novels.medium
      ? englishNovels
      : englishBooks
    : medium === novels.medium
      ? novels
      : books;
}

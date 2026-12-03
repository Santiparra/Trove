import { useInterfaceLocale, type MessageKey } from "../i18n/LanguageProvider";
import type {
  Book,
  Series,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Choice } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import Icon from "../components/Icon";
import StatusSelect from "./StatusSelect";
import { readingLabels } from "./readingMedia";
import BookCover from "./BookCover";
import { ratingLabel } from "./RatingEditor";
import { orderBooks, type BookColumn, type BookOrder } from "./listOrder";

const columns: [BookColumn, MessageKey][] = [
  ["title", "books.column.title"],
  ["series", "books.column.series"],
  ["authors", "books.column.authors"],
  ["rating", "books.column.rating"],
];

export default function BookList({
  order,
  onOrder,
  medium,
  books,
  statuses,
  busy,
  loading,
  onBook,
  onStatus,
  onDelete,
  onCreate,
  onSeries,
  compactEmpty = false,
}: {
  order: BookOrder | null;
  onOrder: (order: BookOrder) => void;
  medium: string;
  books: Book[];
  statuses: Choice[];
  busy: boolean;
  loading: boolean;
  onBook: (book: Book) => void;
  onStatus: (book: Book, status: string) => void;
  onDelete: (book: Book) => void;
  onCreate: () => void;
  onSeries: (series: Series) => void;
  compactEmpty?: boolean;
}) {
  const { t: translate, language } = useInterfaceLocale();

  const labels = readingLabels(medium, language);
  return (
    <section
      className="book-list"
      aria-label={labels.library}
      aria-busy={loading}
    >
      {!loading && !books.length ? (
        compactEmpty ? (
          <p className="search-feedback">
            {translate("ui.books.booklist.no-local-matches")}
          </p>
        ) : (
          <div className="empty-state">
            <span className="empty-book">
              <Icon name="books" size={32} />
            </span>
            <h2>
              {translate("ui.books.booklist.no")} {labels.plural}{" "}
              {translate("ui.books.booklist.in-this-list")}
            </h2>
            <p>
              {translate(
                "ui.books.booklist.try-a-different-status-or-search-or",
              )}{" "}
              {labels.item} {translate("ui.books.booklist.manually")}
            </p>
            <button className="secondary" onClick={onCreate}>
              <Icon name="plus" size={16} /> {labels.add}
            </button>
          </div>
        )
      ) : (
        <div className="book-list-table-wrap">
          <table
            className="book-list-table"
            aria-label={translate("ui.books.booklist.list-of", labels.plural)}
          >
            <thead>
              <tr>
                {columns.map(([column, label]) => (
                  <th
                    scope="col"
                    key={column}
                    aria-sort={
                      order?.column === column ? order.direction : undefined
                    }
                  >
                    <button
                      type="button"
                      className="quiet"
                      onClick={() =>
                        onOrder({
                          column,
                          direction:
                            order?.column === column
                              ? order.direction === "ascending"
                                ? "descending"
                                : "ascending"
                              : column === "rating"
                                ? "descending"
                                : "ascending",
                        })
                      }
                    >
                      {translate(label)}
                      {order?.column === column && (
                        <span aria-hidden="true">
                          {" "}
                          {order.direction === "ascending" ? "↑" : "↓"}
                        </span>
                      )}
                    </button>
                  </th>
                ))}
                <th scope="col">
                  {translate("ui.books.booklist.reading-status")}
                </th>
                <th scope="col">
                  <span className="sr-only">
                    {translate("ui.books.booklist.actions")}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(order ? orderBooks(books, order) : books).map((book) => (
                <tr key={book.id}>
                  <td>
                    <button
                      className="quiet book-table-title"
                      aria-label={translate(
                        "ui.books.booklist.open",
                        book.title,
                      )}
                      onClick={() => onBook(book)}
                      disabled={busy}
                    >
                      <span className="book-table-cover" aria-hidden="true">
                        <BookCover book={book} compact lazy />
                      </span>
                      <strong>{book.title}</strong>
                    </button>
                  </td>
                  <td>
                    {book.series ? (
                      <button
                        className="series-title"
                        onClick={() => onSeries(book.series!)}
                        disabled={busy}
                      >
                        {book.series.name}
                        {book.series.position != null
                          ? ` · #${book.series.position}`
                          : ""}
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{book.authors.join(" · ") || "—"}</td>
                  <td>
                    {book.cycle.rating == null
                      ? "—"
                      : ratingLabel(book.cycle.rating, language)}
                  </td>
                  <td>
                    <StatusSelect
                      book={book}
                      options={statuses}
                      disabled={busy}
                      onChange={onStatus}
                    />
                  </td>
                  <td>
                    <button
                      className="icon-button danger-icon"
                      title={translate("ui.books.booklist.delete", labels.item)}
                      aria-label={translate(
                        "ui.books.booklist.delete",
                        book.title,
                      )}
                      onClick={() => onDelete(book)}
                      disabled={busy}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

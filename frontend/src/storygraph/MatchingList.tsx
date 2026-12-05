import { useMemo, useState } from "react";
import { useImportSource } from "./importSource";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { useInterfaceLocale } from "../i18n/LanguageProvider";
import Conciliation, { queueCounts } from "./Conciliation";
import ManualBatch from "./ManualBatch";

const pageSize = 12;

export default function MatchingList({
  review,
  busy,
  save,
  allowRetryAll,
}: {
  review: Review;
  allowRetryAll: boolean;
  busy: boolean;
  save: (work: () => PromiseLike<Review | null>) => Promise<void>;
}) {
  const { t, language } = useInterfaceLocale();
  const { api, first, mal } = useImportSource();
  const [query, setQuery] = useState("");
  const [mediumFilter, setMediumFilter] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(0);
  const counts = useMemo(() => queueCounts(review, first), [review, first]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(language);
    return review.rows.flatMap((row) => {
      if (
        needle &&
        ![
          row.fields.title,
          row.fields.authors,
          row.fields["isbn/uid"],
          row.isbn,
          row.fields["mal id"],
        ].some((field) => field?.toLocaleLowerCase(language).includes(needle))
      )
        return [];
      return [first, "light-novels"].flatMap((medium) => {
        if (
          (row.destination !== medium && row.destination !== "both") ||
          (mediumFilter && mediumFilter !== medium)
        )
          return [];
        const match = row.matches?.[medium];
        return !state || (match?.state || "pending") === state
          ? [{ row, medium, match }]
          : [];
      });
    });
  }, [review.rows, query, language, mediumFilter, state, first]);
  const pageCount = Math.ceil(filtered.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const states = [
    ["review", t("ui.storygraph.storygraphreview.needs-review")],
    ["waiting", t("ui.storygraph.storygraphreview.waiting-2")],
    ["pending", t("ui.storygraph.storygraphreview.queued-2")],
    ["ready", t("ui.storygraph.storygraphreview.resolved-2")],
    ["discarded", t("ui.storygraph.storygraphreview.discarded")],
  ] as const;
  const running = review.queue === "running";

  return (
    <section
      id="storygraph-matching"
      className="storygraph-step portal-card"
      aria-labelledby="storygraph-matching-title"
    >
      <h2 id="storygraph-matching-title">
        2. {t("ui.storygraph.storygraphreview.matching")}
      </h2>
      <p className="card-footnote">
        {t(mal ? "mal.matchHelp" : "storygraph.matchHelp")}
      </p>
      <div className="storygraph-toolbar">
        <button
          type="button"
          className="secondary"
          disabled={busy || (!counts.pending && !counts.waiting && !running)}
          onClick={() =>
            void save(() =>
              api.SetQueue(review.id, running ? "paused" : "running"),
            )
          }
        >
          {running
            ? t("ui.storygraph.storygraphreview.pause")
            : review.queue === "paused"
              ? t("ui.storygraph.storygraphreview.resume")
              : t("ui.storygraph.storygraphreview.find-matches")}
        </button>
        {mal && counts.review > 0 && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void save(() => api.SetQueue(review.id, "retry"))}
          >
            {t("mal.retryMatches")}
          </button>
        )}
        {mal &&
          allowRetryAll &&
          counts.ready +
            counts.review +
            counts.pending +
            counts.waiting +
            counts.discarded >
            0 && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() =>
                void save(() => api.SetQueue(review.id, "retry-all"))
              }
            >
              {t("mal.retryAllMatches")}
            </button>
          )}
      </div>
      <div className="storygraph-state-counts">
        {states.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="secondary"
            data-tone={
              key === "review"
                ? "action"
                : key === "ready"
                  ? "ready"
                  : key === "waiting"
                    ? "waiting"
                    : "neutral"
            }
            aria-pressed={state === key}
            onClick={() => {
              setState(state === key ? "" : key);
              setPage(0);
            }}
          >
            <strong>{counts[key]}</strong> {label}
          </button>
        ))}
      </div>
      <ManualBatch review={review} busy={busy} save={save} />
      <div
        className="storygraph-toolbar"
        role="search"
        aria-label={t("storygraph.searchMatches")}
      >
        <input
          type="search"
          aria-label={t("storygraph.searchMatches")}
          placeholder={t(
            mal
              ? "mal.searchHint"
              : "ui.storygraph.storygraphreview.title-author-or-isbn-uid",
          )}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <label>
          {t("ui.storygraph.storygraphreview.destination")}
          <select
            value={mediumFilter}
            onChange={(e) => {
              setMediumFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("ui.storygraph.storygraphreview.all")}</option>
            <option value={first}>
              {mal ? "Manga" : t("ui.storygraph.storygraphreview.books")}
            </option>
            <option value="light-novels">
              {t("ui.storygraph.storygraphreview.light-novels")}
            </option>
          </select>
        </label>
        <label>
          {t("ui.storygraph.storygraphreview.match-status")}
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("ui.storygraph.storygraphreview.all")}</option>
            {states.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {filtered.length === 0 ? (
        <p>{t("storygraph.noMatches")}</p>
      ) : (
        <ul className="storygraph-grid">
          {filtered
            .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
            .map(({ row, medium, match }) => (
              <li
                key={`${row.number}:${medium}`}
                className="portal-card storygraph-row"
                data-processing={
                  (review.processing?.number === row.number &&
                    review.processing.medium === medium) ||
                  undefined
                }
              >
                <div className="storygraph-work">
                  <div>
                    <h3>{row.fields.title}</h3>
                    <p className="card-footnote">
                      {[
                        row.fields.authors,
                        mal ? `MAL ID: ${row.fields["mal id"]}` : row.isbn,
                      ]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      {t("ui.storygraph.storygraphreview.row")} {row.number}
                    </p>
                  </div>
                </div>
                <Conciliation
                  medium={medium}
                  processing={
                    review.processing?.number === row.number &&
                    review.processing.medium === medium
                  }
                  title={row.fields.title ?? ""}
                  match={match}
                  busy={busy}
                  decide={(target) =>
                    void save(() =>
                      api.Decide(review.id, row.number, medium, target),
                    )
                  }
                />
              </li>
            ))}
        </ul>
      )}
      {pageCount > 1 && (
        <nav
          className="storygraph-toolbar"
          aria-label={t("storygraph.matchPages")}
        >
          <button
            type="button"
            className="secondary"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            {t("ui.storygraph.storygraphreview.previous")}
          </button>
          <span>{t("common.pageCount", currentPage + 1, pageCount)}</span>
          <button
            type="button"
            className="secondary"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            {t("ui.storygraph.storygraphreview.next")}
          </button>
        </nav>
      )}
    </section>
  );
}

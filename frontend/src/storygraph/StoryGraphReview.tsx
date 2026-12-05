import { useBackendText } from "../i18n/useBackendText";
import { choiceLabel, useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ImportSourceContext,
  useImportSource,
  type ImportSource,
} from "./importSource";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { errorMessage } from "../books/presentation";
import MatchingList from "./MatchingList";
import { queueCounts } from "./Conciliation";
import ImportApplication from "./ImportApplication";
import "./storygraph.css";

const pageSize = 40;

export default function StoryGraphReview({
  source = "storygraph",
  onBusy,
  allowRetryAll = false,
}: {
  source?: ImportSource;
  allowRetryAll?: boolean;
  onBusy: (busy: boolean) => void;
}) {
  return (
    <ImportSourceContext.Provider value={source}>
      <ImportReview
        key={source}
        onBusy={onBusy}
        allowRetryAll={allowRetryAll}
      />
    </ImportSourceContext.Provider>
  );
}

function ImportReview({
  onBusy,
  allowRetryAll,
}: {
  onBusy: (busy: boolean) => void;
  allowRetryAll: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();
  const { api, first, mal } = useImportSource();
  const firstLabel = mal
    ? "Manga"
    : translate("ui.storygraph.storygraphreview.books");
  const destinations = [
    ["", translate("ui.storygraph.storygraphreview.undecided-2")],
    [first, firstLabel],
    ["light-novels", translate("ui.storygraph.storygraphreview.light-novels")],
    ["both", translate("ui.storygraph.storygraphreview.both")],
    ["discard", translate("ui.storygraph.storygraphreview.skip")],
  ] as const;
  const policies = [
    ["add", translate("ui.storygraph.storygraphreview.keep-and-add")],
    [
      "update",
      translate("ui.storygraph.storygraphreview.keep-and-update-matches"),
    ],
    ["replace", translate("ui.storygraph.storygraphreview.rebuild")],
  ] as const;
  const fieldLabels: Record<string, string> = {
    "isbn/uid": "ISBN/UID",
    "mal id": "MyAnimeList ID",
    "chapters read": translate("mal.chapters"),
    "volumes read": translate("mal.volumes"),
    "start date": translate("mal.startDate"),
    "finish date": translate("mal.finishDate"),
    contributors: translate("ui.storygraph.storygraphreview.contributors"),
    format: translate("ui.storygraph.storygraphreview.format"),
    "read status": translate("ui.storygraph.storygraphreview.status"),
    "date added": translate(
      "ui.storygraph.storygraphreview.added-in-storygraph",
    ),
    "last date read": translate("ui.storygraph.storygraphreview.last-read"),
    "dates read": translate("ui.storygraph.storygraphreview.reading-dates"),
    "read count": translate(
      "ui.storygraph.storygraphreview.recorded-read-count",
    ),
    "star rating": translate("ui.storygraph.storygraphreview.original-rating"),
    review: translate("ui.storygraph.storygraphreview.review"),
    tags: translate("ui.storygraph.storygraphreview.tags"),
    "owned?": translate("ui.storygraph.storygraphreview.owned"),
  };

  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState("any");
  const [page, setPage] = useState(0);
  const [bulk, setBulk] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  useEffect(() => setSelected(new Set()), [review?.id]);
  const writing = useRef(false);
  const generation = useRef(0);
  const queue = review?.queue;
  useEffect(() => {
    if (queue !== "running") return;
    let active = true,
      polling = false;
    const timer = setInterval(async () => {
      if (writing.current || polling) return;
      const version = generation.current;
      polling = true;
      try {
        const data = await api.Current();
        if (active && !writing.current && version === generation.current)
          setReview(data);
      } catch (err) {
        if (active && version === generation.current && !writing.current)
          setError(errorMessage(err));
      } finally {
        polling = false;
      }
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [api, queue]);

  useEffect(() => {
    let active = true;
    api
      .Current()
      .then((data) => {
        if (active) setReview(data);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  async function save(work: () => PromiseLike<Review | null>, opened = false) {
    if (writing.current) return;
    writing.current = true;
    generation.current++;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const next = await work();
      if (next) {
        setReview(next);
        if (opened) {
          setQuery("");
          setDestination("any");
          setPage(0);
        }
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      writing.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const collator = new Intl.Collator(language, {
      numeric: true,
      sensitivity: "base",
    });
    return (review?.rows ?? [])
      .filter(
        ({ destination: value, fields, isbn }) =>
          (destination === "any" || destination === value) &&
          (!needle ||
            [
              fields.title,
              fields.authors,
              fields["isbn/uid"],
              fields["mal id"],
              isbn,
            ].some((field) => field?.toLocaleLowerCase().includes(needle))),
      )
      .sort(
        (a, b) =>
          collator.compare(a.fields.title ?? "", b.fields.title ?? "") ||
          a.number - b.number,
      );
  }, [review, query, destination, language]);
  const pageCount = Math.ceil(filtered.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const undecided = review?.rows.filter((row) => !row.destination).length ?? 0;
  const counts = review ? queueCounts(review, first) : null;
  const job = review?.processing;
  const activeRow =
    job && review?.rows.find((row) => row.number === job.number);
  function closeReview() {
    if (
      !review ||
      !window.confirm(
        translate(mal ? "mal.closeConfirm" : "storygraph.closeConfirm"),
      )
    )
      return;
    void save(async () => {
      await api.CloseReview(review.id);
      setReview(null);
      setQuery("");
      setDestination("any");
      setPage(0);
      setBulk(null);
      return null;
    });
  }
  function applicationBusy(value: boolean) {
    writing.current = value;
    generation.current++;
    setBusy(value);
    onBusy(value);
  }

  return (
    <section
      className="storygraph"
      aria-label={translate(
        mal ? "mal.review" : "ui.storygraph.storygraphreview.storygraph-review",
      )}
    >
      <div className="page-heading">
        <h1>
          {translate(
            mal
              ? "mal.import"
              : "ui.storygraph.storygraphreview.import-storygraph",
          )}
        </h1>
        <button
          className="primary"
          disabled={loading || busy}
          onClick={() => {
            if (
              review &&
              !window.confirm(
                translate(
                  mal
                    ? "mal.replace"
                    : "ui.storygraph.storygraphreview.replace-the-saved-review-with-another-csv",
                ),
              )
            )
              return;
            void save(() => api.Open(review?.id ?? ""), true);
          }}
        >
          {review
            ? translate(
                mal
                  ? "mal.openAnother"
                  : "ui.storygraph.storygraphreview.open-another-csv",
              )
            : translate(
                mal ? "mal.open" : "ui.storygraph.storygraphreview.open-csv",
              )}
        </button>
        {review && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={closeReview}
          >
            {translate(
              review.applied
                ? "storygraph.finishImport"
                : "storygraph.cancelImport",
            )}
          </button>
        )}
      </div>
      <p className="card-footnote">
        {translate(
          "ui.storygraph.storygraphreview.assign-destinations-and-choose-a-policy-for",
        )}
      </p>
      {loading && (
        <p role="status">
          {translate("ui.storygraph.storygraphreview.loading-saved-review")}
        </p>
      )}
      {error && (
        <p className="error-banner" role="alert">
          {displayBackend(error)}
        </p>
      )}
      {!loading && !review && (
        <p className="empty-state">
          {translate(
            mal
              ? "mal.empty"
              : "ui.storygraph.storygraphreview.choose-a-csv-exported-from-storygraph-to",
          )}
        </p>
      )}
      {review && (
        <>
          <div className="storygraph-overview" role="status">
            {undecided > 0 && (
              <a data-tone="action" href="#storygraph-destinations">
                {translate("storygraph.assignNext", undecided)}
              </a>
            )}
            {job && activeRow ? (
              <p data-tone="active">
                {translate(
                  "storygraph.processingNow",
                  activeRow.fields.title,
                  job.medium === first
                    ? firstLabel
                    : translate("ui.storygraph.storygraphreview.light-novels"),
                )}
              </p>
            ) : (
              !!(counts?.pending || counts?.waiting) && (
                <a data-tone="active" href="#storygraph-matching">
                  {translate(
                    queue === "paused"
                      ? "storygraph.queuePaused"
                      : queue !== "running"
                        ? "storygraph.queueStart"
                        : counts?.pending
                          ? "storygraph.queueRunning"
                          : "storygraph.queueWaiting",
                  )}
                </a>
              )
            )}
            {!!counts?.review && (
              <a data-tone="action" href="#storygraph-matching">
                {translate("storygraph.reviewNext", counts.review)}
              </a>
            )}
            {!!counts?.ready && !review.applied && (
              <a data-tone="ready" href="#storygraph-apply">
                {translate("storygraph.applyNext", counts.ready)}
              </a>
            )}
            {review.applied && (
              <p data-tone="ready">
                {translate(
                  mal ? "mal.appliedNotice" : "storygraph.appliedNotice",
                )}
              </p>
            )}
          </div>
          <nav
            className="storygraph-step-links"
            aria-label={translate("storygraph.steps")}
          >
            <a href="#storygraph-destinations">
              1. {translate("storygraph.assignDestinations")}
            </a>
            <a href="#storygraph-matching">
              2. {translate("ui.storygraph.storygraphreview.matching")}
            </a>
            <a href="#storygraph-apply">
              3. {translate("ui.storygraph.importapplication.apply-import")}
            </a>
          </nav>
          <section
            id="storygraph-destinations"
            className="storygraph-step"
            aria-labelledby="storygraph-destinations-title"
          >
            <h2 id="storygraph-destinations-title">
              1. {translate("storygraph.assignDestinations")}
            </h2>
            <section
              className="portal-card storygraph-policies"
              aria-label={translate(
                "ui.storygraph.storygraphreview.policies-by-library",
              )}
            >
              <div>
                <h2>{review.fileName}</h2>
                <p>
                  {review.rows.length}{" "}
                  {translate("ui.storygraph.storygraphreview.rows")} {undecided}{" "}
                  {translate("ui.storygraph.storygraphreview.undecided")}
                </p>
              </div>
              <label>
                {translate(
                  mal
                    ? "mal.mangaPolicy"
                    : "ui.storygraph.storygraphreview.books-policy",
                )}
                <select
                  disabled={busy}
                  value={review.booksPolicy}
                  onChange={(e) =>
                    void save(() =>
                      api.SetPolicies(
                        review.id,
                        e.target.value,
                        review.novelsPolicy,
                      ),
                    )
                  }
                >
                  {policies.map(([v, text]) => (
                    <option key={v} value={v}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {translate(
                  "ui.storygraph.storygraphreview.light-novels-policy",
                )}
                <select
                  disabled={busy}
                  value={review.novelsPolicy}
                  onChange={(e) =>
                    void save(() =>
                      api.SetPolicies(
                        review.id,
                        review.booksPolicy,
                        e.target.value,
                      ),
                    )
                  }
                >
                  {policies.map(([v, text]) => (
                    <option key={v} value={v}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              {(review.booksPolicy === "replace" ||
                review.novelsPolicy === "replace") && (
                <small>
                  {translate(
                    "ui.storygraph.storygraphreview.rebuild-applies-only-to-the-selected-destination",
                  )}
                </small>
              )}
            </section>
            <div className="storygraph-toolbar">
              <input
                type="search"
                aria-label={translate(
                  mal
                    ? "mal.searchRows"
                    : "ui.storygraph.storygraphreview.search-storygraph-rows",
                )}
                placeholder={translate(
                  mal
                    ? "mal.searchHint"
                    : "ui.storygraph.storygraphreview.title-author-or-isbn-uid",
                )}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                  setBulk(null);
                }}
              />
              <label>
                {translate("ui.storygraph.storygraphreview.destination")}
                <select
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    setPage(0);
                    setBulk(null);
                  }}
                >
                  <option value="any">
                    {translate("ui.storygraph.storygraphreview.all")}
                  </option>
                  {destinations.map(([v, text]) => (
                    <option key={v} value={v}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {translate("ui.storygraph.storygraphreview.bulk-destination")}
                <select
                  disabled={busy || (!filtered.length && !selected.size)}
                  value={bulk ?? "choose"}
                  onChange={(e) =>
                    setBulk(e.target.value === "choose" ? null : e.target.value)
                  }
                >
                  <option value="choose">
                    {translate(
                      "ui.storygraph.storygraphreview.choose-a-destination",
                    )}
                  </option>
                  {destinations.map(([v, text]) => (
                    <option key={v} value={v}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="secondary"
                disabled={busy || bulk === null || !filtered.length}
                onClick={() => {
                  if (bulk === null) return;
                  const numbers = filtered.map((row) => row.number);
                  void save(() =>
                    api.SetDestinations(review.id, bulk, numbers),
                  );
                  setBulk(null);
                }}
              >
                {translate("ui.storygraph.storygraphreview.assign-to")}{" "}
                {filtered.length}{" "}
                {translate("ui.storygraph.storygraphreview.filtered-rows")}
              </button>
              {selected.size > 0 && (
                <>
                  <button
                    className="secondary"
                    disabled={busy || bulk === null}
                    onClick={() => {
                      if (bulk === null) return;
                      void save(async () => {
                        const next = await api.SetDestinations(
                          review.id,
                          bulk,
                          [...selected].sort((a, b) => a - b),
                        );
                        if (next) {
                          setSelected(new Set());
                          setBulk(null);
                        }
                        return next;
                      });
                    }}
                  >
                    {translate("storygraph.assignSelected", selected.size)}
                  </button>
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => setSelected(new Set())}
                  >
                    {translate("storygraph.clearSelected")}
                  </button>
                </>
              )}
            </div>
            {filtered.length ? (
              <ul className="storygraph-grid">
                {filtered
                  .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
                  .map((row) => {
                    const f = row.fields;
                    return (
                      <li
                        className="portal-card storygraph-row"
                        key={row.number}
                      >
                        <div className="storygraph-work">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={selected.has(row.number)}
                            aria-label={translate(
                              "storygraph.selectRow",
                              f.title,
                              row.number,
                            )}
                            onChange={(e) => {
                              const checked = e.currentTarget.checked;
                              setSelected((previous) => {
                                const next = new Set(previous);
                                if (checked) next.add(row.number);
                                else next.delete(row.number);
                                return next;
                              });
                            }}
                          />
                          <span className="storygraph-cover" aria-hidden="true">
                            ▤
                          </span>
                          <div>
                            <h3>{f.title}</h3>
                            <p>
                              {mal
                                ? `MAL ID: ${f["mal id"]}`
                                : f.authors ||
                                  translate(
                                    "ui.storygraph.storygraphreview.unknown-author",
                                  )}{" "}
                              {translate("ui.storygraph.storygraphreview.row")}{" "}
                              {row.number}
                            </p>
                            <small>
                              {(mal && f["read status"]
                                ? choiceLabel(
                                    language,
                                    "status",
                                    f["read status"],
                                    f["read status"],
                                  )
                                : f["read status"]) ||
                                translate(
                                  "ui.storygraph.storygraphreview.no-status",
                                )}
                              {f["isbn/uid"] && (
                                <>
                                  {" "}
                                  · {row.isbn ? "ISBN" : "UID"}: {f["isbn/uid"]}
                                </>
                              )}{" "}
                              {row.rating != null && (
                                <>
                                  {" "}
                                  · {!mal && `${f["star rating"]}/5 → `}
                                  {row.rating}/10
                                  {row.ratingAdjusted && " (ajustado)"}
                                </>
                              )}
                            </small>
                          </div>
                        </div>
                        <details>
                          <summary>
                            {translate(
                              mal
                                ? "mal.sourceData"
                                : "ui.storygraph.storygraphreview.csv-data",
                            )}
                          </summary>
                          <dl>
                            {Object.entries(f)
                              .filter(
                                ([key]) => key !== "title" && key !== "authors",
                              )
                              .map(([key, value]) => (
                                <div key={key}>
                                  <dt>{fieldLabels[key] ?? key}</dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                          </dl>
                        </details>
                        <div
                          className="storygraph-destinations"
                          role="group"
                          aria-label={translate(
                            "ui.storygraph.storygraphreview.destination-for-row",
                            row.number,
                          )}
                        >
                          {destinations.map(([value, text]) => (
                            <button
                              type="button"
                              className="secondary"
                              key={value}
                              aria-pressed={row.destination === value}
                              disabled={busy || row.destination === value}
                              onClick={() =>
                                void save(() =>
                                  api.SetDestinations(review.id, value, [
                                    row.number,
                                  ]),
                                )
                              }
                            >
                              {text}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            ) : (
              <p className="empty-state">
                {translate(
                  "ui.storygraph.storygraphreview.no-rows-match-these-filters",
                )}
              </p>
            )}
            {pageCount > 1 && (
              <nav
                className="storygraph-toolbar"
                aria-label={translate(
                  "ui.storygraph.storygraphreview.review-pages",
                )}
              >
                <button
                  className="secondary"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                >
                  {translate("ui.storygraph.storygraphreview.previous")}
                </button>
                <span>
                  {translate("common.pageCount", currentPage + 1, pageCount)}{" "}
                  {translate("ui.storygraph.storygraphreview.pages")}
                </span>
                <button
                  className="secondary"
                  disabled={currentPage + 1 >= pageCount}
                  onClick={() => setPage(currentPage + 1)}
                >
                  {translate("ui.storygraph.storygraphreview.next")}
                </button>
              </nav>
            )}
          </section>
          <MatchingList
            allowRetryAll={allowRetryAll}
            key={`matching:${review.id}`}
            review={review}
            busy={busy}
            save={save}
          />
          <ImportApplication
            key={`apply:${review.id}`}
            review={review}
            busy={busy}
            onBusy={applicationBusy}
            onApplied={() =>
              setReview((current) =>
                current?.id === review.id
                  ? { ...current, applied: true }
                  : current,
              )
            }
            onFinish={closeReview}
          />
        </>
      )}
    </section>
  );
}

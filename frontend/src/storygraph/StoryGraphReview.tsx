import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import * as StoryGraph from "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { errorMessage } from "../books/presentation";
import Conciliation, { queueCounts } from "./Conciliation";
import ImportApplication from "./ImportApplication";
import "./storygraph.css";

const pageSize = 40;

export default function StoryGraphReview({
  onBusy,
}: {
  onBusy: (busy: boolean) => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();
  const destinations = [
    ["", translate("ui.storygraph.storygraphreview.undecided-2")],
    ["books", translate("ui.storygraph.storygraphreview.books")],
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
  const writing = useRef(false);
  const generation = useRef(0);
  const [matchFilter, setMatchFilter] = useState("");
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
        const data = await StoryGraph.Current();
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
  }, [queue]);

  useEffect(() => {
    let active = true;
    StoryGraph.Current()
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
  }, []);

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
    return (review?.rows ?? []).filter(
      ({ destination: value, fields, isbn, matches }) =>
        (destination === "any" || destination === value) &&
        (!matchFilter ||
          ["books", "light-novels"].some(
            (medium) =>
              (value === medium || value === "both") &&
              (matches?.[medium]?.state || "pending") === matchFilter,
          )) &&
        (!needle ||
          [fields.title, fields.authors, fields["isbn/uid"], isbn].some(
            (field) => field?.toLocaleLowerCase().includes(needle),
          )),
    );
  }, [review, query, destination, matchFilter]);
  const pageCount = Math.ceil(filtered.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const undecided = review?.rows.filter((row) => !row.destination).length ?? 0;
  const counts = review ? queueCounts(review) : null;
  function applicationBusy(value: boolean) {
    writing.current = value;
    generation.current++;
    setBusy(value);
    onBusy(value);
  }

  return (
    <section
      className="storygraph"
      aria-label={translate("ui.storygraph.storygraphreview.storygraph-review")}
    >
      <div className="page-heading">
        <h1>{translate("ui.storygraph.storygraphreview.import-storygraph")}</h1>
        <button
          className="primary"
          disabled={loading || busy}
          onClick={() => {
            if (
              review &&
              !window.confirm(
                translate(
                  "ui.storygraph.storygraphreview.replace-the-saved-review-with-another-csv",
                ),
              )
            )
              return;
            void save(() => StoryGraph.OpenCSV(review?.id ?? ""), true);
          }}
        >
          {review
            ? translate("ui.storygraph.storygraphreview.open-another-csv")
            : translate("ui.storygraph.storygraphreview.open-csv")}
        </button>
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
            "ui.storygraph.storygraphreview.choose-a-csv-exported-from-storygraph-to",
          )}
        </p>
      )}
      {review && (
        <>
          {counts && (
            <section
              className="portal-card"
              aria-label={translate(
                "ui.storygraph.storygraphreview.match-processing",
              )}
            >
              <div className="storygraph-toolbar">
                <strong>
                  {translate("ui.storygraph.storygraphreview.matching")}
                </strong>
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    busy ||
                    (!counts.pending && !counts.waiting && queue !== "running")
                  }
                  onClick={() =>
                    void save(() =>
                      StoryGraph.SetQueue(
                        review.id,
                        queue === "running" ? "paused" : "running",
                      ),
                    )
                  }
                >
                  {queue === "running"
                    ? translate("ui.storygraph.storygraphreview.pause")
                    : queue === "paused"
                      ? translate("ui.storygraph.storygraphreview.resume")
                      : translate(
                          "ui.storygraph.storygraphreview.find-matches",
                        )}
                </button>
              </div>
              <p className="card-footnote">
                {counts.pending}{" "}
                {translate("ui.storygraph.storygraphreview.queued")}{" "}
                {counts.waiting}{" "}
                {translate("ui.storygraph.storygraphreview.waiting")}{" "}
                {counts.review}{" "}
                {translate("ui.storygraph.storygraphreview.to-review")}{" "}
                {counts.ready}{" "}
                {translate("ui.storygraph.storygraphreview.resolved")}{" "}
                {counts.discarded}{" "}
                {translate(
                  "ui.storygraph.storygraphreview.discarded-requests-are-spaced-out-and-can",
                )}
              </p>
              <label>
                {translate("ui.storygraph.storygraphreview.match-status")}
                <select
                  value={matchFilter}
                  onChange={(e) => {
                    setMatchFilter(e.target.value);
                    setPage(0);
                    setBulk(null);
                  }}
                >
                  <option value="">
                    {translate("ui.storygraph.storygraphreview.all")}
                  </option>
                  <option value="review">
                    {translate("ui.storygraph.storygraphreview.needs-review")}
                  </option>
                  <option value="waiting">
                    {translate("ui.storygraph.storygraphreview.waiting-2")}
                  </option>
                  <option value="pending">
                    {translate("ui.storygraph.storygraphreview.queued-2")}
                  </option>
                  <option value="ready">
                    {translate("ui.storygraph.storygraphreview.resolved-2")}
                  </option>
                  <option value="discarded">
                    {translate("ui.storygraph.storygraphreview.discarded")}
                  </option>
                </select>
              </label>
            </section>
          )}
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
              {translate("ui.storygraph.storygraphreview.books-policy")}
              <select
                disabled={busy}
                value={review.booksPolicy}
                onChange={(e) =>
                  void save(() =>
                    StoryGraph.SetPolicies(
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
              {translate("ui.storygraph.storygraphreview.light-novels-policy")}
              <select
                disabled={busy}
                value={review.novelsPolicy}
                onChange={(e) =>
                  void save(() =>
                    StoryGraph.SetPolicies(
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
          <ImportApplication
            key={review.id}
            review={review}
            busy={busy}
            onBusy={applicationBusy}
          />
          <div className="storygraph-toolbar">
            <input
              type="search"
              aria-label={translate(
                "ui.storygraph.storygraphreview.search-storygraph-rows",
              )}
              placeholder={translate(
                "ui.storygraph.storygraphreview.title-author-or-isbn-uid",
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
                disabled={busy || !filtered.length}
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
                  StoryGraph.SetDestinations(review.id, bulk, numbers),
                );
                setBulk(null);
              }}
            >
              {translate("ui.storygraph.storygraphreview.assign-to")}{" "}
              {filtered.length}{" "}
              {translate("ui.storygraph.storygraphreview.filtered-rows")}
            </button>
          </div>
          {filtered.length ? (
            <ul className="storygraph-grid">
              {filtered
                .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
                .map((row) => {
                  const f = row.fields;
                  return (
                    <li className="portal-card storygraph-row" key={row.number}>
                      <div className="storygraph-work">
                        <span className="storygraph-cover" aria-hidden="true">
                          ▤
                        </span>
                        <div>
                          <h3>{f.title}</h3>
                          <p>
                            {f.authors ||
                              translate(
                                "ui.storygraph.storygraphreview.unknown-author",
                              )}{" "}
                            {translate("ui.storygraph.storygraphreview.row")}{" "}
                            {row.number}
                          </p>
                          <small>
                            {f["read status"] ||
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
                                · {f["star rating"]}/5 → {row.rating}/10
                                {row.ratingAdjusted && " (ajustado)"}
                              </>
                            )}
                          </small>
                        </div>
                      </div>
                      <details>
                        <summary>
                          {translate("ui.storygraph.storygraphreview.csv-data")}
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
                      {(["books", "light-novels"] as const)
                        .filter(
                          (medium) =>
                            row.destination === medium ||
                            row.destination === "both",
                        )
                        .map((medium) => (
                          <Conciliation
                            key={`${review.id}:${medium}`}
                            medium={medium}
                            title={f.title ?? ""}
                            match={row.matches?.[medium]}
                            busy={busy}
                            decide={(target) =>
                              void save(() =>
                                StoryGraph.Decide(
                                  review.id,
                                  row.number,
                                  medium,
                                  target,
                                ),
                              )
                            }
                          />
                        ))}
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
                                StoryGraph.SetDestinations(review.id, value, [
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
        </>
      )}
    </section>
  );
}

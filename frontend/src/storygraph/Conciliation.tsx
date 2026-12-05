import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import { useImportSource } from "./importSource";
import type { StoryTargetDetails } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import CatalogImage from "../catalog/CatalogImage";
import type {
  Match,
  Review,
  Target,
} from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { errorMessage } from "../books/presentation";

export default function Conciliation({
  medium,
  title,
  match,
  busy,
  decide,
  processing = false,
}: {
  medium: string;
  title: string;
  match?: Match;
  busy: boolean;
  decide: (target: Target) => void;
  processing?: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();
  const { api, mal } = useImportSource();
  const targetEditions = api.TargetEditions;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(title);
  const [results, setResults] = useState<Target[]>([]);
  const [preview, setPreview] = useState<StoryTargetDetails>();
  const previewCard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preview) previewCard.current?.focus();
  }, [preview]);
  const [manual, setManual] = useState(false);
  const [name, setName] = useState("");
  const [volume, setVolume] = useState("");
  const [local, setLocal] = useState<Target>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function search(work: () => PromiseLike<Target[]>) {
    setPreview(undefined);
    setLoading(true);
    setError("");
    setResults([]);
    setLocal(undefined);
    try {
      const items = await work();
      setResults(items);
      if (!items.length)
        setError(translate("ui.storygraph.conciliation.no-matches"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function inspect(target: Target) {
    setPreview(undefined);
    setError("");
    setLoading(true);
    try {
      setPreview(await api.PreviewTarget(medium, target));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }
  const label =
    medium === "manga"
      ? "Manga"
      : medium === "books"
        ? translate("ui.storygraph.conciliation.books")
        : translate("ui.storygraph.conciliation.light-novels");
  const state = match?.state;
  const validVolume = /^\d+$/.test(volume) && +volume >= 1 && +volume <= 10000;
  return (
    <section
      className="storygraph-match"
      aria-label={translate("ui.storygraph.conciliation.matching-in", label)}
    >
      <strong
        className="storygraph-status"
        data-tone={
          processing
            ? "active"
            : state === "review"
              ? "action"
              : state === "waiting"
                ? "waiting"
                : state === "ready"
                  ? "ready"
                  : "neutral"
        }
      >
        {label} ·{" "}
        {processing
          ? translate("storygraph.checkingMatch")
          : state === "ready"
            ? translate("ui.storygraph.conciliation.resolved")
            : state === "discarded"
              ? translate("ui.storygraph.conciliation.discarded")
              : state === "review"
                ? translate("ui.storygraph.conciliation.needs-review")
                : state === "waiting"
                  ? translate("ui.storygraph.conciliation.waiting")
                  : translate("ui.storygraph.conciliation.queued")}
      </strong>
      {match?.detail && <small>{displayBackend(match.detail)}</small>}
      {match?.target && (
        <small>
          {match.target.title || title}
          {match.target.volume ? ` · Vol. ${match.target.volume}` : ""}
          {match.target.kind === "manual"
            ? translate("ui.storygraph.conciliation.no-catalog-link")
            : ""}
        </small>
      )}
      <button
        className="quiet"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {translate("ui.storygraph.conciliation.review-destination")}
      </button>
      {open && (
        <div className="storygraph-match-controls">
          <input
            aria-label={translate(
              "ui.storygraph.conciliation.search-for-a-destination-in",
              label,
            )}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="storygraph-destinations">
            <button
              className="secondary"
              disabled={busy || loading || query.trim().length < 2}
              onClick={() =>
                void search(() => api.FindTargets(medium, query, false))
              }
            >
              {translate("ui.storygraph.conciliation.search-library")}
            </button>
            <button
              className="secondary"
              disabled={busy || loading || query.trim().length < 2}
              onClick={() =>
                void search(() => api.FindTargets(medium, query, true))
              }
            >
              {translate("ui.storygraph.conciliation.search-catalog")}
            </button>
          </div>
          {loading && (
            <small role="status">
              {translate("ui.storygraph.conciliation.searching-for-matches")}
            </small>
          )}
          {error && <small role="alert">{displayBackend(error)}</small>}
          {preview && (
            <div
              className="storygraph-link-preview"
              ref={previewCard}
              tabIndex={-1}
              role="group"
              aria-label={translate("storygraph.inspectLink")}
            >
              <div className="storygraph-preview-cover">
                <CatalogImage
                  url={preview.coverURL ?? ""}
                  fallback={<span aria-hidden="true">▤</span>}
                />
              </div>
              <div>
                <strong>{preview.target.title}</strong>
                {!!preview.authors?.length && (
                  <p>{preview.authors.join(", ")}</p>
                )}
                {!!preview.target.volume && (
                  <p>
                    Vol. {preview.target.volume}
                    {preview.volumeTitle ? ` · ${preview.volumeTitle}` : ""}
                  </p>
                )}
                {medium === "books" && (
                  <>
                    <p>
                      {[
                        preview.publisher,
                        preview.publishedOn,
                        preview.language,
                        preview.format,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {preview.isbn && <small>ISBN: {preview.isbn}</small>}
                  </>
                )}
                <div className="storygraph-destinations">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || loading}
                    onClick={() => {
                      decide(preview.target);
                      setPreview(undefined);
                    }}
                  >
                    {translate("ui.storygraph.conciliation.confirm-link")}
                  </button>
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => setPreview(undefined)}
                  >
                    {translate("storygraph.cancelPreview")}
                  </button>
                </div>
              </div>
            </div>
          )}
          {[...(match?.choices ?? []), ...results].map((item, i) => (
            <div key={`${item.kind}:${item.id}:${item.volume}:${i}`}>
              {item.kind === "evidence" ? (
                <small>{item.title}</small>
              ) : (
                <button
                  className="quiet"
                  disabled={busy || loading}
                  onClick={() => {
                    setManual(false);
                    if (item.kind === "local-novel") {
                      setLocal(item);
                      setVolume("");
                    } else if (
                      targetEditions &&
                      (item.kind === "hardcover-work" ||
                        item.kind === "ranobedb-series")
                    ) {
                      void search(() => targetEditions(item.kind, item.id));
                    } else void inspect(item);
                  }}
                >
                  {item.kind === "hardcover-work"
                    ? translate("ui.storygraph.conciliation.view-editions")
                    : !mal && item.kind === "ranobedb-series"
                      ? translate("ui.storygraph.conciliation.view-volumes")
                      : item.kind === "local-novel"
                        ? translate(
                            "ui.storygraph.conciliation.choose-local-volume",
                          )
                        : translate("storygraph.inspectLink")}{" "}
                  · {item.title}
                  {item.volume ? ` · Vol. ${item.volume}` : ""}
                </button>
              )}
            </div>
          ))}
          <div className="storygraph-destinations">
            <button
              className="secondary"
              disabled={busy || loading}
              onClick={() => {
                setLocal(undefined);
                if (mal || medium === "books")
                  decide({ kind: "manual", id: "", title });
                else {
                  setManual(true);
                  setVolume("");
                }
              }}
            >
              {translate(
                "ui.storygraph.conciliation.add-without-a-catalog-link",
              )}
            </button>
            <button
              className="quiet"
              disabled={busy || loading}
              onClick={() => decide({ kind: "discard", id: "", title: "" })}
            >
              {translate("ui.storygraph.conciliation.discard-this-destination")}
            </button>
          </div>
          {(local || manual) && (
            <>
              {manual ? (
                <label>
                  {translate("ui.storygraph.conciliation.local-novel-name")}
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              ) : (
                <small>{local?.title}</small>
              )}
              <label>
                {translate("ui.storygraph.conciliation.volume-number")}
                <input
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                />
              </label>
              <button
                className="secondary"
                disabled={
                  busy || loading || !validVolume || (manual && !name.trim())
                }
                onClick={() => {
                  if (local) void inspect({ ...local, volume: +volume });
                  else
                    decide({
                      kind: "manual",
                      id: "",
                      title: name.trim(),
                      volume: +volume,
                    });
                }}
              >
                {translate(
                  local
                    ? "storygraph.inspectLink"
                    : "ui.storygraph.conciliation.confirm-volume-destination",
                )}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function queueCounts(review: Review, first: string) {
  const counts = { pending: 0, review: 0, waiting: 0, ready: 0, discarded: 0 };
  for (const row of review.rows)
    for (const medium of [first, "light-novels"]) {
      if (row.destination !== medium && row.destination !== "both") continue;
      const state = row.matches?.[medium]?.state as
        | keyof typeof counts
        | undefined;
      counts[state && Object.hasOwn(counts, state) ? state : "pending"]++;
    }
  return counts;
}

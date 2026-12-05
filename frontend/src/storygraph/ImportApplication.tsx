import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useState } from "react";
import { useImportSource } from "./importSource";
import type {
  Applied,
  Impact,
  Review,
} from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { errorMessage } from "../books/presentation";

export default function ImportApplication({
  review,
  busy,
  onBusy,
  onApplied,
  onFinish,
}: {
  review: Review;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onApplied: () => void;
  onFinish: () => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();
  const { api, first, mal } = useImportSource();
  const destinations = [
    [first, mal ? "Manga" : translate("ui.storygraph.importapplication.books")],
    ["light-novels", translate("ui.storygraph.importapplication.light-novels")],
  ] as const;
  const actions: Record<string, string> = {
    added: translate("ui.storygraph.importapplication.add"),
    updated: translate("ui.storygraph.importapplication.refresh"),
    kept: translate("ui.storygraph.importapplication.keep"),
    discarded: translate("ui.storygraph.importapplication.discard"),
    pending: translate("ui.storygraph.importapplication.pending-2"),
  };

  const [impact, setImpact] = useState<Impact>();
  const [result, setResult] = useState<Applied>();
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [page, setPage] = useState(0);
  const [operation, setOperation] = useState<"check" | "apply">();
  const label = destinations.find(([id]) => id === impact?.medium)?.[1];
  const policy =
    impact?.medium === first ? review.booksPolicy : review.novelsPolicy;
  const stale = impact && impact.policy !== policy;
  const pageSize = 30;
  const [pendingOnly, setPendingOnly] = useState(false);
  const rows = impact?.rows ?? [];
  const catalogPending = rows.filter((row) => row.needsCatalog).length;
  const catalogFailed = rows.filter((row) => row.catalogFailed).length;
  const decisionPending =
    (impact?.pending ?? 0) - catalogPending - catalogFailed;
  const visibleRows = pendingOnly
    ? rows.filter((row) => row.action === "pending")
    : rows;

  async function inspect(medium: string) {
    setImpact(undefined);
    setResult(undefined);
    setConfirmed(false);
    setPage(0);
    setPendingOnly(false);
    let next = await api.InspectImpact(review.id, medium);
    for (;;) {
      setImpact(next);
      const remaining = next.rows.filter((row) => row.needsCatalog).length;
      if (!remaining || !api.ContinueImpact) break;
      next = await api.ContinueImpact(review.id, medium, next.token);
      if (next.rows.filter((row) => row.needsCatalog).length >= remaining) {
        setImpact(next);
        break;
      }
    }
  }

  async function run(kind: "check" | "apply", work: () => Promise<void>) {
    setOperation(kind);
    onBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setOperation(undefined);
      onBusy(false);
    }
  }

  return (
    <section
      id="storygraph-apply"
      className="portal-card storygraph-step storygraph-application"
      aria-label={translate(
        mal
          ? "mal.apply"
          : "ui.storygraph.importapplication.apply-storygraph-import",
      )}
    >
      <h2>3. {translate("ui.storygraph.importapplication.apply-import")}</h2>
      <p className="card-footnote">
        {translate(
          "ui.storygraph.importapplication.review-the-impact-on-each-library-before",
        )}
      </p>
      <div className="storygraph-toolbar">
        {destinations.map(([medium, name]) => (
          <button
            key={medium}
            type="button"
            className="secondary"
            disabled={
              busy ||
              !review.rows.some(
                (row) =>
                  row.destination === medium || row.destination === "both",
              )
            }
            onClick={() => void run("check", () => inspect(medium))}
          >
            {translate("ui.storygraph.importapplication.review-impact-for")}{" "}
            {name}
          </button>
        ))}
      </div>
      {operation && (
        <p role="status" className="storygraph-status" data-tone="active">
          {translate(
            operation === "apply"
              ? "storygraph.applying"
              : "storygraph.checkingImpact",
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="error-banner">
          {displayBackend(error)}
        </p>
      )}
      {result && (
        <div role="status">
          <p>
            {translate("ui.storygraph.importapplication.import-applied")}{" "}
            {result.impact.added}{" "}
            {translate("ui.storygraph.importapplication.additions")}{" "}
            {result.impact.updated}{" "}
            {translate("ui.storygraph.importapplication.updates-and")}{" "}
            {result.impact.pending}{" "}
            {translate("ui.storygraph.importapplication.pending")}
          </p>
          {result.backupPath && (
            <small>
              {translate("ui.storygraph.importapplication.recovery-copy")}{" "}
              {result.backupPath}
            </small>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onFinish}
          >
            {translate("storygraph.finishImport")}
          </button>
        </div>
      )}
      {impact && (
        <div>
          {impact.pending > 0 && (
            <div className="storygraph-overview" role="status">
              {!!catalogPending && (
                <p data-tone="active">
                  {translate(
                    operation === "check"
                      ? "storygraph.catalogPreparing"
                      : "storygraph.catalogDeferred",
                    catalogPending,
                  )}
                </p>
              )}
              {!!catalogFailed && (
                <p data-tone="waiting">
                  {translate("storygraph.catalogRetry", catalogFailed)}
                </p>
              )}
              {decisionPending > 0 && (
                <p data-tone="action">
                  {translate("storygraph.impactNeedsReview", decisionPending)}
                </p>
              )}
            </div>
          )}
          <h3>
            {translate("ui.storygraph.importapplication.impact-on")} {label}
          </h3>
          <p>
            {impact.added}{" "}
            {translate("ui.storygraph.importapplication.additions-2")}{" "}
            {impact.updated}{" "}
            {translate("ui.storygraph.importapplication.updates")} {impact.kept}{" "}
            {translate("ui.storygraph.importapplication.unchanged")}{" "}
            {impact.discarded}{" "}
            {translate("ui.storygraph.importapplication.discarded")}{" "}
            {impact.pending}{" "}
            {translate("ui.storygraph.importapplication.pending")}
          </p>
          {impact.policy === "replace" && (
            <>
              <p>
                {translate("ui.storygraph.importapplication.this-will-remove")}{" "}
                {impact.removed}{" "}
                {translate("ui.storygraph.importapplication.records")}
                {impact.medium === "light-novels"
                  ? translate(
                      "ui.storygraph.importapplication.and-volumes",
                      impact.removedVolumes,
                    )
                  : ""}
                {translate(
                  "ui.storygraph.importapplication.a-recovery-copy-of-the-library-will",
                )}
              </p>
              {impact.clearsLibrary && (
                <p>
                  <strong>
                    {translate(
                      "ui.storygraph.importapplication.this-rebuild-would-empty-the-library-for",
                    )}{" "}
                    {label}.
                  </strong>
                </p>
              )}
              {!impact.allowed && (
                <p>
                  {translate(
                    "ui.storygraph.importapplication.to-rebuild-assign-or-skip-undecided-rows",
                  )}
                </p>
              )}
              {impact.undecided > 0 && (
                <p>
                  {impact.undecided}{" "}
                  {translate(
                    "ui.storygraph.importapplication.rows-still-have-no-destination",
                  )}
                </p>
              )}
              {impact.allowed && (
                <label className="storygraph-replace-confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={busy}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <span>
                    {translate(
                      "ui.storygraph.importapplication.i-confirm-that-i-want-to-rebuild",
                    )}{" "}
                    {label}{" "}
                    {translate(
                      "ui.storygraph.importapplication.using-the-reviewed-entries",
                    )}
                  </span>
                </label>
              )}
            </>
          )}
          {stale && (
            <p>
              {translate(
                "ui.storygraph.importapplication.the-policy-changed-review-the-impact-again",
              )}
            </p>
          )}
          <button
            type="button"
            className="primary"
            disabled={
              busy ||
              !!stale ||
              !impact.allowed ||
              (impact.policy === "replace" && !confirmed)
            }
            onClick={() =>
              void run("apply", async () => {
                const applied = await api.Apply(
                  review.id,
                  impact.medium,
                  impact.token,
                );
                setImpact(undefined);
                setResult(applied);
                onApplied();
              })
            }
          >
            {impact.policy === "replace"
              ? translate("ui.storygraph.importapplication.rebuild", label)
              : impact.pending > 0
                ? translate(
                    "ui.storygraph.importapplication.apply-resolved-rows-in",
                    label,
                  )
                : translate("ui.storygraph.importapplication.apply-in", label)}
          </button>
          <details className="storygraph-impact-details">
            <summary>
              {translate("ui.storygraph.importapplication.view-impact-by-row")}
            </summary>
            {impact.pending > 0 && (
              <label className="storygraph-replace-confirm">
                <input
                  type="checkbox"
                  checked={pendingOnly}
                  onChange={(e) => {
                    setPendingOnly(e.target.checked);
                    setPage(0);
                  }}
                />
                <span>{translate("storygraph.pendingOnly")}</span>
              </label>
            )}
            <ul>
              {visibleRows
                .slice(page * pageSize, (page + 1) * pageSize)
                .map((row) => (
                  <li key={row.number}>
                    <strong>
                      {translate("ui.storygraph.importapplication.row")}{" "}
                      {row.number} · {row.title} · {actions[row.action]}
                    </strong>
                    {row.detail && <p>{displayBackend(row.detail)}</p>}
                    {!!row.changes?.length && (
                      <ul>
                        {row.changes.map((c, index) => (
                          <li key={`${c.field}:${index}`}>
                            {displayBackend(c.field)}:{" "}
                            {c.before ? `${displayBackend(c.before)} → ` : ""}
                            {displayBackend(c.after) || "—"}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
            </ul>
            {visibleRows.length > pageSize && (
              <nav
                className="storygraph-toolbar"
                aria-label={translate(
                  "ui.storygraph.importapplication.impact-pages",
                )}
              >
                <button
                  className="secondary"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  {translate("ui.storygraph.importapplication.previous")}
                </button>
                <span>
                  {translate(
                    "common.pageCount",
                    page + 1,
                    Math.ceil(visibleRows.length / pageSize),
                  )}
                </span>
                <button
                  className="secondary"
                  disabled={(page + 1) * pageSize >= visibleRows.length}
                  onClick={() => setPage(page + 1)}
                >
                  {translate("ui.storygraph.importapplication.next")}
                </button>
              </nav>
            )}
          </details>
        </div>
      )}
    </section>
  );
}

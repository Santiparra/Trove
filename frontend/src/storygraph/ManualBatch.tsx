import { useState } from "react";
import { useImportSource } from "./importSource";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { useInterfaceLocale } from "../i18n/LanguageProvider";

export default function ManualBatch({
  review,
  busy,
  save,
}: {
  review: Review;
  busy: boolean;
  save: (work: () => PromiseLike<Review | null>) => Promise<void>;
}) {
  const { t } = useInterfaceLocale();
  const { api, first } = useImportSource();
  const [batch, setBatch] = useState<{
    medium: string;
    rows: { number: number; label: string; title: string; volume: string }[];
  }>();
  function remaining(medium: string) {
    return review.rows.filter(
      (row) =>
        (row.destination === medium || row.destination === "both") &&
        ["", "review", "waiting"].includes(row.matches?.[medium]?.state ?? ""),
    );
  }
  return (
    <>
      <div className="storygraph-toolbar">
        {([first, "light-novels"] as const).map((medium) => {
          const rows = remaining(medium);
          if (!rows.length) return null;
          const label =
            medium === "manga"
              ? "Manga"
              : t(
                  medium === "books"
                    ? "ui.storygraph.storygraphreview.books"
                    : "ui.storygraph.storygraphreview.light-novels",
                );
          return (
            <button
              type="button"
              className="secondary"
              key={medium}
              disabled={busy || !!batch}
              onClick={() =>
                setBatch({
                  medium,
                  rows: rows.map((row) => ({
                    number: row.number,
                    label: row.fields.title ?? "",
                    title: "",
                    volume: "",
                  })),
                })
              }
            >
              {t("storygraph.manualRemaining", label, rows.length)}
            </button>
          );
        })}
      </div>
      {batch && (
        <div className="storygraph-link-preview storygraph-batch">
          <div>
            <p>{t("storygraph.manualBatchScope", batch.rows.length)}</p>
            {first === "books" && batch.medium === "light-novels" && (
              <div className="storygraph-batch-fields">
                {batch.rows.map((row, index) => (
                  <div key={row.number}>
                    <strong>
                      {row.label} · #{row.number}
                    </strong>
                    <label>
                      {t("ui.storygraph.conciliation.local-novel-name")}
                      <input
                        value={row.title}
                        disabled={busy}
                        onChange={(e) => {
                          const title = e.currentTarget.value;
                          setBatch({
                            ...batch,
                            rows: batch.rows.map((r, i) =>
                              i === index ? { ...r, title } : r,
                            ),
                          });
                        }}
                      />
                    </label>
                    <label>
                      {t("ui.storygraph.conciliation.volume-number")}
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        step={1}
                        value={row.volume}
                        disabled={busy}
                        onChange={(e) => {
                          const volume = e.currentTarget.value;
                          setBatch({
                            ...batch,
                            rows: batch.rows.map((r, i) =>
                              i === index ? { ...r, volume } : r,
                            ),
                          });
                        }}
                      />
                    </label>
                  </div>
                ))}
              </div>
            )}
            <div className="storygraph-toolbar">
              <button
                type="button"
                className="secondary"
                disabled={
                  busy ||
                  (first === "books" &&
                    batch.medium === "light-novels" &&
                    batch.rows.some(
                      (r) =>
                        !r.title.trim() ||
                        !Number.isInteger(Number(r.volume)) ||
                        Number(r.volume) < 1 ||
                        Number(r.volume) > 10000,
                    ))
                }
                onClick={() =>
                  void save(async () => {
                    const result = await api.DecideManualBatch(
                      review.id,
                      batch.medium,
                      batch.rows.map((r) => ({
                        number: r.number,
                        title: r.title,
                        volume: Number(r.volume),
                      })),
                    );
                    setBatch(undefined);
                    return result;
                  })
                }
              >
                {t("storygraph.confirmManualBatch")}
              </button>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => setBatch(undefined)}
              >
                {t("storygraph.cancelPreview")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

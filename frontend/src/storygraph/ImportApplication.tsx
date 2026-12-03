import { useState } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph";
import type {
  Applied,
  Impact,
  Review,
} from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { errorMessage } from "../books/presentation";

const destinations = [
  ["books", "Libros"],
  ["light-novels", "Novelas ligeras"],
] as const;
const actions: Record<string, string> = {
  added: "Agregar",
  updated: "Actualizar",
  kept: "Conservar",
  discarded: "Descartar",
  pending: "Pendiente",
};

export default function ImportApplication({
  review,
  busy,
  onBusy,
}: {
  review: Review;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [impact, setImpact] = useState<Impact>();
  const [result, setResult] = useState<Applied>();
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [page, setPage] = useState(0);
  const label = destinations.find(([id]) => id === impact?.medium)?.[1];
  const policy =
    impact?.medium === "books" ? review.booksPolicy : review.novelsPolicy;
  const stale = impact && impact.policy !== policy;
  const pageSize = 30;

  async function run(work: () => Promise<void>) {
    onBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      onBusy(false);
    }
  }

  return (
    <section
      className="portal-card storygraph-application"
      aria-label="Aplicación de StoryGraph"
    >
      <h2>Aplicar importación</h2>
      <p className="card-footnote">
        Revisá el impacto de cada biblioteca antes de confirmar. Las políticas
        de conservación permiten aplicar las filas resueltas y dejar las demás
        pendientes.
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
            onClick={() =>
              void run(async () => {
                setImpact(undefined);
                setResult(undefined);
                setConfirmed(false);
                setPage(0);
                setImpact(await API.InspectImpact(review.id, medium));
              })
            }
          >
            Revisar impacto en {name}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      {result && (
        <div role="status">
          <p>
            Importación aplicada: {result.impact.added} altas,{" "}
            {result.impact.updated} actualizaciones y {result.impact.pending}{" "}
            pendientes.
          </p>
          {result.backupPath && (
            <small>Copia previa: {result.backupPath}</small>
          )}
        </div>
      )}
      {impact && (
        <div>
          <h3>Impacto en {label}</h3>
          <p>
            {impact.added} altas · {impact.updated} actualizaciones ·{" "}
            {impact.kept} sin cambios · {impact.discarded} descartadas ·{" "}
            {impact.pending} pendientes.
          </p>
          {impact.policy === "replace" && (
            <>
              <p>
                Se quitarán {impact.removed} registros
                {impact.medium === "light-novels"
                  ? ` y ${impact.removedVolumes} volúmenes`
                  : ""}
                . Se guardará una copia previa de la biblioteca.
              </p>
              {impact.clearsLibrary && (
                <p>
                  <strong>
                    Esta reconstrucción dejaría vacía la biblioteca de {label}.
                  </strong>
                </p>
              )}
              {!impact.allowed && (
                <p>
                  Para reconstruir, asigná o desestimá las filas sin decidir y
                  resolvé o descartá las pendientes de este destino.
                </p>
              )}
              {impact.undecided > 0 && (
                <p>{impact.undecided} filas todavía sin destino.</p>
              )}
              {impact.allowed && (
                <label className="storygraph-replace-confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={busy}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Confirmo reconstruir la biblioteca de {label} con el contenido
                  revisado.
                </label>
              )}
            </>
          )}
          {stale && <p>La política cambió. Volvé a revisar el impacto.</p>}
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
              void run(async () => {
                const applied = await API.Apply(
                  review.id,
                  impact.medium,
                  impact.token,
                );
                setImpact(undefined);
                setResult(applied);
              })
            }
          >
            {impact.policy === "replace"
              ? `Reconstruir ${label}`
              : impact.pending > 0
                ? `Aplicar filas resueltas en ${label}`
                : `Aplicar en ${label}`}
          </button>
          <details className="storygraph-impact-details">
            <summary>Ver impacto por fila</summary>
            <ul>
              {impact.rows
                .slice(page * pageSize, (page + 1) * pageSize)
                .map((row) => (
                  <li key={row.number}>
                    <strong>
                      Fila {row.number} · {row.title} · {actions[row.action]}
                    </strong>
                    {row.detail && <p>{row.detail}</p>}
                    {!!row.changes?.length && (
                      <ul>
                        {row.changes.map((c, index) => (
                          <li key={`${c.field}:${index}`}>
                            {c.field}: {c.before ? `${c.before} → ` : ""}
                            {c.after || "—"}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
            </ul>
            {impact.rows.length > pageSize && (
              <nav
                className="storygraph-toolbar"
                aria-label="Páginas de impacto"
              >
                <button
                  className="secondary"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  Anterior
                </button>
                <span>
                  {page + 1} de {Math.ceil(impact.rows.length / pageSize)}
                </span>
                <button
                  className="secondary"
                  disabled={(page + 1) * pageSize >= impact.rows.length}
                  onClick={() => setPage(page + 1)}
                >
                  Siguiente
                </button>
              </nav>
            )}
          </details>
        </div>
      )}
    </section>
  );
}

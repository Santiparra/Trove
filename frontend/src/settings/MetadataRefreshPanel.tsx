import { useEffect, useRef, useState } from "react";
import * as Refresh from "../../bindings/github.com/Santiparra/Trove/internal/desktop/metadatarefresh";
import type { MetadataRefreshStatus } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { errorMessage } from "../books/presentation";

const media = [
  ["books", "Libros"],
  ["light-novels", "Novelas ligeras"],
  ["manhwa", "Manhwa"],
] as const;
const phases: Record<string, string> = {
  running: "Refrescando metadatos…",
  cancelling: "Terminando la obra actual…",
  finished: "Refresco terminado.",
  cancelled: "Refresco cancelado.",
  interrupted: "Refresco interrumpido.",
  failed: "No se pudo iniciar el refresco.",
};

export default function MetadataRefreshPanel({
  localOnly,
}: {
  localOnly: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<MetadataRefreshStatus>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const active = status?.phase === "running" || status?.phase === "cancelling";

  useEffect(() => {
    let mounted = true;
    let reading = false;
    async function read() {
      if (reading || sending) return;
      reading = true;
      const current = ++sequence.current;
      try {
        const value = await Refresh.State();
        if (mounted && sequence.current === current) setStatus(value);
      } catch (reason) {
        if (mounted && sequence.current === current)
          setError(errorMessage(reason));
      } finally {
        reading = false;
      }
    }
    if (!status || active) void read();
    const timer = active
      ? window.setInterval(() => void read(), 750)
      : undefined;
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [active, sending, !!status]);

  async function send(action: () => PromiseLike<MetadataRefreshStatus>) {
    const current = ++sequence.current;
    setSending(true);
    setError("");
    try {
      const value = await action();
      if (sequence.current === current) setStatus(value);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="settings-card" aria-labelledby="metadata-title">
      <h2 id="metadata-title">Refrescar metadatos</h2>
      <p>
        Actualizá los datos de catálogo de tus obras vinculadas. En Novelas
        ligeras se refrescan la serie y sus volúmenes vinculados.
      </p>
      <fieldset
        className="settings-metadata-media"
        disabled={active || sending}
      >
        <legend>Medios</legend>
        {media.map(([id, label]) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={selected.includes(id)}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setSelected((previous) =>
                  checked
                    ? [...previous, id]
                    : previous.filter((value) => value !== id),
                );
              }}
            />{" "}
            {label}
          </label>
        ))}
      </fieldset>
      {localOnly && (
        <p>Desactivá el modo solo local para iniciar el refresco.</p>
      )}
      <div className="settings-nav">
        <button
          type="button"
          className="primary"
          disabled={
            !status || !selected.length || active || sending || localOnly
          }
          onClick={() => void send(() => Refresh.Start(selected))}
        >
          Refrescar todo
        </button>
        {active && (
          <button
            type="button"
            className="secondary"
            disabled={sending || status.phase === "cancelling"}
            onClick={() => void send(Refresh.Cancel)}
          >
            Cancelar pendientes
          </button>
        )}
      </div>
      {status && status.phase !== "idle" && (
        <div className="metadata-refresh-result" role="status">
          <strong>{phases[status.phase]}</strong>
          {status.current && <p>En curso: {status.current}</p>}
          {status.total > 0 && (
            <progress
              aria-label="Avance del refresco"
              value={status.total - status.pending}
              max={status.total}
            />
          )}
          <p>
            {status.updated} actualizadas · {status.skipped} omitidas ·{" "}
            {status.failed} fallidas · {status.pending} pendientes
          </p>
          {status.paused > 0 && (
            <p>Omitidas por pausa del proveedor: {status.paused}.</p>
          )}
          {status.detail && <p>{status.detail}</p>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

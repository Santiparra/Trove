import { useState } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph";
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
}: {
  medium: string;
  title: string;
  match?: Match;
  busy: boolean;
  decide: (target: Target) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(title);
  const [results, setResults] = useState<Target[]>([]);
  const [manual, setManual] = useState(false);
  const [name, setName] = useState("");
  const [volume, setVolume] = useState("");
  const [local, setLocal] = useState<Target>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function search(work: () => PromiseLike<Target[]>) {
    setLoading(true);
    setError("");
    setResults([]);
    setLocal(undefined);
    try {
      const items = await work();
      setResults(items);
      if (!items.length) setError("No hay coincidencias.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }
  const label = medium === "books" ? "Libros" : "Novelas ligeras";
  const state = match?.state;
  const validVolume = /^\d+$/.test(volume) && +volume >= 1 && +volume <= 10000;
  return (
    <section
      className="storygraph-match"
      aria-label={`Conciliación en ${label}`}
    >
      <strong>
        {label} ·{" "}
        {state === "ready"
          ? "Resuelta"
          : state === "discarded"
            ? "Descartada"
            : state === "review"
              ? "Necesita revisión"
              : state === "waiting"
                ? "En espera"
                : "En cola"}
      </strong>
      {match?.detail && <small>{match.detail}</small>}
      {match?.target && (
        <small>
          {match.target.title || title}
          {match.target.volume ? ` · Vol. ${match.target.volume}` : ""}
          {match.target.kind === "manual" ? " · Sin catálogo" : ""}
        </small>
      )}
      <button
        className="quiet"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Revisar destino
      </button>
      {open && (
        <div className="storygraph-match-controls">
          <input
            aria-label={`Buscar destino en ${label}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="storygraph-destinations">
            <button
              className="secondary"
              disabled={busy || loading || query.trim().length < 2}
              onClick={() =>
                void search(() => API.FindTargets(medium, query, false))
              }
            >
              Buscar en biblioteca
            </button>
            <button
              className="secondary"
              disabled={busy || loading || query.trim().length < 2}
              onClick={() =>
                void search(() => API.FindTargets(medium, query, true))
              }
            >
              Buscar en catálogo
            </button>
          </div>
          {loading && <small role="status">Buscando coincidencias…</small>}
          {error && <small role="alert">{error}</small>}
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
                      item.kind === "hardcover-work" ||
                      item.kind === "ranobedb-series"
                    )
                      void search(() => API.TargetEditions(item.kind, item.id));
                    else decide(item);
                  }}
                >
                  {item.kind === "hardcover-work"
                    ? "Ver ediciones"
                    : item.kind === "ranobedb-series"
                      ? "Ver volúmenes"
                      : item.kind === "local-novel"
                        ? "Elegir volumen local"
                        : "Confirmar vínculo"}{" "}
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
                if (medium === "books")
                  decide({ kind: "manual", id: "", title });
                else {
                  setManual(true);
                  setVolume("");
                }
              }}
            >
              Añadir sin catálogo
            </button>
            <button
              className="quiet"
              disabled={busy || loading}
              onClick={() => decide({ kind: "discard", id: "", title: "" })}
            >
              Descartar este destino
            </button>
          </div>
          {(local || manual) && (
            <>
              {manual ? (
                <label>
                  Nombre de la novela local
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              ) : (
                <small>{local?.title}</small>
              )}
              <label>
                Número de volumen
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
                disabled={busy || !validVolume || (manual && !name.trim())}
                onClick={() =>
                  decide(
                    local
                      ? { ...local, volume: +volume }
                      : {
                          kind: "manual",
                          id: "",
                          title: name.trim(),
                          volume: +volume,
                        },
                  )
                }
              >
                Confirmar destino del volumen
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function queueCounts(review: Review) {
  const counts = { pending: 0, review: 0, waiting: 0, ready: 0, discarded: 0 };
  for (const row of review.rows)
    for (const medium of ["books", "light-novels"]) {
      if (row.destination !== medium && row.destination !== "both") continue;
      const state = row.matches?.[medium]?.state as
        | keyof typeof counts
        | undefined;
      counts[state && Object.hasOwn(counts, state) ? state : "pending"]++;
    }
  return counts;
}

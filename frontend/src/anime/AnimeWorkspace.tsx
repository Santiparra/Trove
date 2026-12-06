import { useEffect, useState, type FormEvent } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime";
import {
  type Entry,
  type CatalogEntry,
} from "../../bindings/github.com/Santiparra/Trove/internal/anime/models";
import CatalogImage from "../catalog/CatalogImage";
import { errorMessage } from "../books/presentation";

export const animeStatuses = [
  ["watching", "Viendo"],
  ["caught-up", "Al día"],
  ["up-next", "A continuación"],
  ["watched", "Visto"],
  ["paused", "Pausado"],
  ["did-not-finish", "Sin terminar"],
  ["to-watch", "Por ver"],
];

export default function AnimeWorkspace({
  localOnly,
  onBusy,
  onDirty,
  canLeave,
}: {
  localOnly: boolean;
  onBusy: (value: boolean) => void;
  onDirty: (value: boolean) => void;
  canLeave: () => boolean;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [view, setView] = useState<"portal" | "list">("portal");
  const [status, setStatus] = useState("");
  const [format, setFormat] = useState("");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Entry>();
  const [candidates, setCandidates] = useState<CatalogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [catalogSearched, setCatalogSearched] = useState(false);
  const [linkQuery, setLinkQuery] = useState("");
  useEffect(() => {
    let active = true;
    API.List()
      .then((rows) => {
        if (active) setEntries(rows ?? []);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, []);
  const refresh = async () => {
    const rows = (await API.List()) ?? [];
    setEntries(rows);
    return rows;
  };
  async function run(work: () => Promise<void>) {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  function open(e?: Entry) {
    if (!canLeave()) return;
    setDraft(e ?? { id: "", title: "", status: "to-watch" });
    setLinkQuery(e?.title ?? "");
    setCandidates([]);
    setCatalogSearched(false);
    setError("");
    onDirty(false);
  }
  function change(patch: Partial<Entry>) {
    setDraft((old) => old && { ...old, ...patch });
    onDirty(true);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft)
      void run(async () => {
        await API.Save(draft);
        onDirty(false);
        setDraft(undefined);
        await refresh();
      });
  }
  const search = (value = query) =>
    run(async () => {
      setCandidates((await API.Search(value)) ?? []);
      setCatalogSearched(true);
    });
  function link(provider: string, id: string) {
    if (!canLeave()) return;
    void run(async () => {
      await API.LinkCatalog(draft?.id ?? "", provider, id);
      const rows = await refresh();
      if (draft?.id) {
        setDraft(rows.find((row) => row.id === draft.id));
        onDirty(false);
      }
      setCandidates([]);
      setCatalogSearched(false);
    });
  }
  const visible = entries
    .filter(
      (e) =>
        (!status || e.status === status) &&
        (!format || (e.format || e.catalog?.format) === format) &&
        `${e.title} ${e.catalog?.title ?? ""}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()),
    )
    .sort(
      (a, b) =>
        animeStatuses.findIndex(([s]) => s === a.status) -
          animeStatuses.findIndex(([s]) => s === b.status) ||
        a.title.localeCompare(b.title),
    );
  const formats = [
    ...new Set(
      entries.map((e) => e.format || e.catalog?.format).filter(Boolean),
    ),
  ];
  return (
    <section aria-label="Biblioteca de Anime">
      <h1>Anime</h1>
      {error && <p role="alert">{error}</p>}
      {draft ? (
        <>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              if (canLeave()) {
                onDirty(false);
                setDraft(undefined);
              }
            }}
          >
            Volver a Anime
          </button>
          <form className="portal-card" onSubmit={submit}>
            <h2>{draft.id ? draft.title : "Añadir anime"}</h2>
            <fieldset disabled={busy}>
              <label>
                Título
                <input
                  required
                  value={draft.title}
                  onChange={(e) => change({ title: e.target.value })}
                />
              </label>
              <label>
                Formato
                <input
                  value={draft.format ?? ""}
                  onChange={(e) => change({ format: e.target.value })}
                />
              </label>
              <label>
                Estado
                <select
                  value={draft.status}
                  onChange={(e) => change({ status: e.target.value })}
                >
                  {animeStatuses.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Episodios vistos
                <input
                  type="number"
                  min={0}
                  value={draft.watched ?? ""}
                  onChange={(e) =>
                    change({
                      watched:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                Total de episodios
                <input
                  type="number"
                  min={1}
                  placeholder={draft.catalog?.total?.toString()}
                  value={draft.total ?? ""}
                  onChange={(e) =>
                    change({
                      total:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                Puntaje
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={0.25}
                  value={draft.rating ?? ""}
                  onChange={(e) =>
                    change({
                      rating:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                Fecha de inicio
                <input
                  type="date"
                  value={draft.startedOn ?? ""}
                  onChange={(e) => change({ startedOn: e.target.value })}
                />
              </label>
              <label>
                Fecha de finalización
                <input
                  type="date"
                  value={draft.finishedOn ?? ""}
                  onChange={(e) => change({ finishedOn: e.target.value })}
                />
              </label>
              <label>
                Notas
                <textarea
                  value={draft.notes ?? ""}
                  onChange={(e) => change({ notes: e.target.value })}
                />
              </label>
              <label>
                Etiquetas (separadas por comas)
                <input
                  value={draft.tags?.join(",") ?? ""}
                  onChange={(e) => change({ tags: e.target.value.split(",") })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.favorite ?? false}
                  onChange={(e) => change({ favorite: e.target.checked })}
                />{" "}
                Favorito
              </label>
              <button className="primary" type="submit">
                Guardar anime
              </button>
            </fieldset>
          </form>
          {draft.catalog && (
            <p>
              Catálogo: {draft.catalog.title} · {draft.catalog.provider}
            </p>
          )}
          {draft.id && !localOnly && (
            <section className="portal-card">
              <h2>Vincular al catálogo</h2>
              <label>
                Buscar título en catálogo
                <input
                  type="search"
                  disabled={busy}
                  value={linkQuery}
                  onChange={(e) => {
                    setLinkQuery(e.target.value);
                    setCandidates([]);
                    setCatalogSearched(false);
                  }}
                />
              </label>
              <button
                className="secondary"
                disabled={busy || !linkQuery.trim()}
                onClick={() => void search(linkQuery)}
              >
                Buscar en catálogo
              </button>
              {catalogSearched && !candidates.length && <p>Sin resultados.</p>}
              {candidates.map((c) => (
                <p key={`${c.provider}:${c.id}`}>
                  {c.title} · {c.format} · {c.provider}{" "}
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => link(c.provider, c.id)}
                  >
                    Vincular {c.title}
                  </button>
                </p>
              ))}
            </section>
          )}
          {draft.malID && (
            <button
              className="secondary"
              disabled={busy || localOnly}
              onClick={() => link("", "")}
            >
              Vincular por ID de MyAnimeList
            </button>
          )}
        </>
      ) : (
        <>
          <div className="storygraph-toolbar">
            <button
              className="secondary"
              aria-pressed={view === "portal"}
              onClick={() => setView("portal")}
            >
              Portal
            </button>
            <button
              className="secondary"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              Listado
            </button>
            <button className="primary" disabled={busy} onClick={() => open()}>
              Añadir anime
            </button>
          </div>
          <div className="storygraph-toolbar">
            <label>
              Buscar anime
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCandidates([]);
                  setCatalogSearched(false);
                }}
              />
            </label>
            <button
              className="secondary"
              disabled={busy || localOnly || !query.trim()}
              onClick={() => void search()}
            >
              Buscar en catálogo
            </button>
            <label>
              Formato
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value="">Todos</option>
                {formats.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            {view === "list" && (
              <label>
                Estado
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Todos</option>
                  {animeStatuses.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {catalogSearched && (
            <section className="portal-card">
              <h2>Resultados del catálogo</h2>
              {candidates.length === 0 && <p>Sin resultados.</p>}
              {candidates.map((c) => (
                <p key={`${c.provider}:${c.id}`}>
                  {c.title} · {c.format} · {c.provider}{" "}
                  {
                    <button
                      disabled={busy}
                      className="secondary"
                      onClick={() => link(c.provider, c.id)}
                    >
                      Añadir {c.title}
                    </button>
                  }
                </p>
              ))}
            </section>
          )}
          {view === "portal" && (
            <section className="portal-card">
              <h2>Estados</h2>
              <div className="storygraph-toolbar">
                {animeStatuses.map(([id, label]) => (
                  <button
                    key={id}
                    className="secondary"
                    onClick={() => {
                      setStatus(id);
                      setView("list");
                    }}
                  >
                    {label} · {entries.filter((e) => e.status === id).length}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="portal-card">
            <h2>{view === "portal" ? "Viendo" : "Mi lista"}</h2>
            <ul>
              {(view === "portal"
                ? entries.filter((e) => e.status === "watching").slice(0, 12)
                : visible
              ).map((e) => (
                <li key={e.id}>
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => open(e)}
                  >
                    {e.title}
                  </button>{" "}
                  · {e.watched ?? "—"}/{e.total ?? e.catalog?.total ?? "?"}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {draft?.catalog?.coverURL && (
        <div className="cover-frame">
          <CatalogImage url={draft.catalog.coverURL} fallback={null} />
        </div>
      )}
    </section>
  );
}

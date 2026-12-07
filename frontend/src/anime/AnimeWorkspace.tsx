import { useEffect, useRef, useState } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime";
import type {
  Entry,
  CatalogEntry,
} from "../../bindings/github.com/Santiparra/Trove/internal/anime/models";
import { NovelCover } from "../novels/NovelPortal";
import Icon from "../components/Icon";
import RatingEditor from "../books/RatingEditor";
import ClassificationFilters, {
  emptyTerms,
  type TermFilters,
} from "../catalog/ClassificationFilters";
import { useBackendText } from "../i18n/useBackendText";
import { errorMessage } from "../books/presentation";
import {
  statuses,
  viewingStatus,
  useAnimeText,
  communityScore,
} from "./presentation";
import "../books/reading-layout.css";
import "../novels/novels.css";
import "../manhwa/manhwa.css";
import "../books/rating.css";
import "../catalog/classification.css";
import "./anime.css";

const termKey = (term: string) =>
  term.trim().replace(/\s+/g, " ").toLowerCase();
const matchesTerms = (selected: string[], actual: string[]) =>
  !selected.length ||
  selected.some((term) =>
    actual.some((value) => termKey(term) === termKey(value)),
  );

type Column = "title" | "format" | "status" | "watched" | "rating";
const catalogDate = (date?: { year: number; month: number; day: number }) =>
  date?.year
    ? [date.year, date.month || null, (date.month && date.day) || null]
        .filter(Boolean)
        .map((v, i) => (i === 0 ? String(v) : String(v).padStart(2, "0")))
        .join("-")
    : "";
const formatOf = (e: Entry) =>
  (e.format || e.catalog?.format || "").toLowerCase().replaceAll(" ", "_");
const totalOf = (e: Entry) => e.total ?? e.catalog?.total;
const statusColors = [
  "#40d98b",
  "#bb91ff",
  "#5aa9ff",
  "#f4c34f",
  "#f1747e",
  "#9caac0",
];

export default function AnimeWorkspace({
  localOnly,
  onBusy,
  onDirty,
  canLeave,
}: {
  localOnly: boolean;
  onBusy: (v: boolean) => void;
  onDirty: (v: boolean) => void;
  canLeave: () => boolean;
}) {
  const { tr, statusLabel, seasonLabel, relationLabel, language } =
    useAnimeText();
  const displayBackend = useBackendText();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [view, setView] = useState<"portal" | "list">("portal");
  const [status, setStatus] = useState("");
  const [format, setFormat] = useState("");
  const [terms, setTerms] = useState<TermFilters>(emptyTerms);
  const availableTerms = {
    genres: entries.flatMap((e) => e.catalog?.genres ?? []),
    tags: entries.flatMap((e) => [
      ...(e.catalog?.themes ?? []),
      ...(e.tags ?? []),
    ]),
  };
  const [progress, setProgress] = useState("");
  const [rating, setRating] = useState("");
  const [query, setQuery] = useState("");
  const [committed, setCommitted] = useState("");
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<CatalogEntry[]>([]);
  const [sort, setSort] = useState<{ column: Column; asc: boolean }>({
    column: "status",
    asc: true,
  });
  const [profile, setProfile] = useState<Entry>();
  const [draft, setDraft] = useState<Entry>();
  const [tab, setTab] = useState("summary");
  const [quickWatched, setQuickWatched] = useState("");
  const [quickNotes, setQuickNotes] = useState("");
  useEffect(() => {
    setQuickWatched(profile?.watched?.toString() ?? "");
    setQuickNotes(profile?.notes ?? "");
  }, [profile]);
  const [linkQuery, setLinkQuery] = useState("");
  const [linkResults, setLinkResults] = useState<CatalogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const load = async () => {
    const rows = (await API.List()) ?? [];
    setEntries(rows);
    return rows;
  };
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);
  useEffect(() => {
    setRemote([]);
    if (localOnly || query.trim().length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      API.Search(query.trim())
        .then((r) => {
          if (active) setRemote(r ?? []);
        })
        .catch(() => {});
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, localOnly]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  function show(e: Entry) {
    setProfile(e);
    setDraft(undefined);
    setLinkQuery(e.title);
    setLinkResults([]);
    setTab("summary");
    setOpen(false);
    onDirty(false);
  }
  function showCatalog(c: CatalogEntry) {
    const existing = entries.find(
      (e) =>
        (c.malID && e.malID === c.malID) ||
        (e.catalog?.provider === c.provider && e.catalog.id === c.id),
    );
    if (existing) {
      show(existing);
      return;
    }
    show({ id: "", title: c.title, status: "to-watch", catalog: c });
    void run(async () => {
      const detail = await API.CatalogDetail(c.provider, c.id);
      const local = entries.find(
        (e) => detail.malID && e.malID === detail.malID,
      );
      show(
        local ?? {
          id: "",
          title: detail.title,
          status: "to-watch",
          catalog: detail,
        },
      );
    });
  }
  const filterTitle = (e: Entry, value: string) =>
    `${e.title} ${e.catalog?.title ?? ""}`
      .toLocaleLowerCase()
      .includes(value.trim().toLocaleLowerCase());
  const localSuggestions = entries
    .filter((e) => filterTitle(e, query))
    .slice(0, 5);
  const all = () => {
    setCommitted(query.trim());
    setStatus("");
    setAiring("");
    setTerms(emptyTerms);
    setFormat("");
    setProgress("");
    setRating("");
    setView("list");
    setOpen(false);
  };
  const list = (s: string) => {
    setStatus(s);
    setAiring("");
    setTerms(emptyTerms);
    setCommitted("");
    setQuery("");
    setFormat("");
    setProgress("");
    setRating("");
    setView("list");
  };
  const airingLabel = (status?: string) => {
    switch (status) {
      case "current":
      case "ongoing":
        return tr("Airing", "En emisión");
      case "finished":
      case "released":
        return tr("Finished", "Finalizado");
      case "upcoming":
      case "anons":
      case "unreleased":
      case "tba":
        return tr("Not yet aired", "Aún no emitido");
      default:
        return "—";
    }
  };
  const [airing, setAiring] = useState("");
  const labels: Record<Column, string> = {
    title: tr("Title", "Título"),
    format: tr("Type", "Tipo"),
    status: tr("Airing status", "Estado de emisión"),
    watched: tr("Progress", "Progreso"),
    rating: tr("Personal rating", "Puntaje personal"),
  };
  const columns = Object.keys(labels) as Column[];
  function value(e: Entry, c: Column) {
    switch (c) {
      case "format":
        return formatOf(e);
      case "status":
        return e.catalog?.status ? airingLabel(e.catalog.status) : null;
      case "watched":
        return e.watched;
      case "rating":
        return e.rating;
      default:
        return e.title;
    }
  }
  const visible = entries
    .filter(
      (e) =>
        filterTitle(e, committed) &&
        (!status || viewingStatus(e.status) === status) &&
        (!airing || airingLabel(e.catalog?.status) === airing) &&
        matchesTerms(terms.genres, e.catalog?.genres ?? []) &&
        matchesTerms(terms.tags, [
          ...(e.catalog?.themes ?? []),
          ...(e.tags ?? []),
        ]) &&
        (!format || formatOf(e) === format) &&
        (!progress ||
          (progress === "unknown"
            ? e.watched == null
            : progress === "zero"
              ? e.watched === 0
              : (e.watched ?? 0) > 0)) &&
        (!rating ||
          (rating === "unrated"
            ? e.rating == null
            : e.rating != null && e.rating >= Number(rating))),
    )
    .sort((a, b) => {
      const x = value(a, sort.column),
        y = value(b, sort.column);
      if (x == null || y == null)
        return (
          (x == null ? 1 : 0) - (y == null ? 1 : 0) ||
          a.title.localeCompare(b.title)
        );
      return (
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), undefined, { numeric: true })) *
          (sort.asc ? 1 : -1) || a.title.localeCompare(b.title)
      );
    });
  const formatLabel = (f: string) =>
    (
      ({
        tv: "TV",
        ova: "OVA",
        ona: "ONA",
        movie: tr("Movie", "Película"),
        special: tr("Special", "Especial"),
        tv_special: tr("TV special", "Especial de TV"),
        music: tr("Music", "Música"),
      }) as Record<string, string>
    )[f] ??
    (f || "—");
  const watchProgress = (e: Entry) =>
    `${e.watched ?? "—"}/${totalOf(e) ?? "?"}`;
  const cover = (e: Entry, lazy = true) => (
    <NovelCover url={e.catalog?.coverURL ?? ""} label={e.title} lazy={lazy} />
  );
  const shelf = (title: string, rows: Entry[], s?: string) => (
    <section className="portal-card novel-cover-shelf">
      <div className="card-heading">
        <h2>{title}</h2>
        {s && (
          <button className="quiet" onClick={() => list(s)}>
            {tr("View list", "Ver listado")} ›
          </button>
        )}
      </div>
      <div className="anime-covers">
        {rows.map((e) => (
          <button
            key={e.id}
            className="quiet"
            onClick={() => show(e)}
            title={e.title}
          >
            {cover(e)}
            <span>{e.title}</span>
          </button>
        ))}
      </div>
      {!rows.length && (
        <p className="management-hint">
          {tr("Nothing here yet.", "Todavía no hay entradas.")}
        </p>
      )}
    </section>
  );
  const recent = entries
    .filter((e) => e.status === "watching")
    .sort(
      (a, b) =>
        (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") ||
        a.title.localeCompare(b.title),
    )
    .slice(0, 5);
  const [isNew, setIsNew] = useState(false);
  function add() {
    setIsNew(true);
    setProfile(undefined);
    setDraft({ id: "", title: "", status: "to-watch" });
    setOpen(false);
  }
  function edit(e: Entry) {
    setIsNew(false);
    setDraft({ ...e, status: viewingStatus(e.status) });
  }
  function change(p: Partial<Entry>) {
    setDraft((d) => d && { ...d, ...p });
    onDirty(true);
  }
  function save(e: Entry) {
    return run(async () => {
      await API.Save(e);
      const rows = await load();
      onDirty(false);
      setDraft(undefined);
      setIsNew(false);
      if (e.id) {
        setProfile(rows.find((r) => r.id === e.id));
      } else list("");
    });
  }
  function link(provider: string, id: string) {
    void run(async () => {
      await API.LinkCatalog(profile?.id ?? "", provider, id);
      const rows = await load();
      const found = rows.find((e) =>
        profile?.id
          ? e.id === profile.id
          : e.catalog?.provider === provider && e.catalog.id === id,
      );
      if (found) show(found);
    });
  }
  const back = () => {
    if (canLeave()) {
      setDraft(undefined);
      setProfile(undefined);
      setIsNew(false);
      onDirty(false);
      setError("");
    }
  };
  return (
    <section className="anime-workspace manhwa-workspace" aria-label="Anime">
      {error && (
        <p role="alert" className="error-banner">
          {displayBackend(error)}
        </p>
      )}
      {profile || draft ? (
        <>
          <button className="back-link" disabled={busy} onClick={back}>
            ‹ {tr("Back to Anime", "Volver a Anime")}
          </button>
          {profile && (
            <div className="manhwa-profile anime-profile">
              <div className="anime-profile-cover">{cover(profile, false)}</div>
              <section className="portal-card manhwa-summary">
                <div className="card-heading profile-heading-row">
                  <div className="profile-heading-copy">
                    <h1>{profile.title}</h1>
                  </div>
                  {profile.catalog?.communityRating && (
                    <div
                      className="external-rating is-badge"
                      aria-label={tr(
                        "Community rating",
                        "Puntaje de la comunidad",
                      )}
                    >
                      <strong>
                        {communityScore(
                          profile.catalog.communityRating,
                          language,
                        )}
                      </strong>
                      <small>
                        {profile.catalog.communityRating.split(" / ")[1]
                          ? `/ ${profile.catalog.communityRating.split(" / ")[1].replace(/^100\b/, "10")}`
                          : ""}
                      </small>
                      {!!profile.catalog.communityVotes && (
                        <small>
                          {new Intl.NumberFormat().format(
                            profile.catalog.communityVotes,
                          )}{" "}
                          {tr("votes", "votos")}
                        </small>
                      )}
                    </div>
                  )}
                </div>
                <nav
                  className="status-tabs"
                  aria-label={tr(
                    "Anime profile sections",
                    "Secciones de la ficha",
                  )}
                >
                  {[
                    ["summary", tr("Overview", "Resumen")],
                    ["notes", tr("Notes", "Notas")],
                    ["catalog", tr("Catalog", "Catálogo")],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      aria-pressed={tab === id}
                      onClick={() => setTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                {tab === "summary" && (
                  <dl className="profile-facts anime-facts">
                    <div>
                      <dt>{labels.format}</dt>
                      <dd>{formatLabel(formatOf(profile))}</dd>
                    </div>
                    {!profile.id && (
                      <div>
                        <dt>{tr("Total episodes", "Total de episodios")}</dt>
                        <dd>{totalOf(profile) ?? "?"}</dd>
                      </div>
                    )}
                    {profile.catalog &&
                      [
                        [
                          tr("Airing status", "Estado de emisión"),
                          (
                            {
                              current: tr("Airing", "En emisión"),
                              ongoing: tr("Airing", "En emisión"),
                              finished: tr("Finished", "Finalizado"),
                              released: tr("Finished", "Finalizado"),
                              upcoming: tr("Upcoming", "Próximamente"),
                              anons: tr("Upcoming", "Próximamente"),
                              unreleased: tr("Upcoming", "Próximamente"),
                            } as Record<string, string>
                          )[profile.catalog.status ?? ""] ??
                            profile.catalog.status,
                        ],
                        [tr("Year", "Año"), profile.catalog.year],
                        [
                          tr("First aired", "Primera emisión"),
                          catalogDate(profile.catalog.airedOn),
                        ],
                        [
                          tr("Last aired", "Última emisión"),
                          catalogDate(profile.catalog.releasedOn),
                        ],
                        [
                          tr("Duration", "Duración"),
                          profile.catalog.duration
                            ? `${profile.catalog.duration} min`
                            : "",
                        ],
                        [
                          tr("Episodes aired", "Episodios emitidos"),
                          profile.catalog.episodesAired,
                        ],
                        [
                          tr("Age rating", "Clasificación por edad"),
                          profile.catalog.ageRating,
                        ],
                        [
                          tr("Season", "Temporada"),
                          seasonLabel(profile.catalog.season),
                        ],
                        [
                          tr("Censored", "Censurado"),
                          profile.catalog.censored == null
                            ? ""
                            : profile.catalog.censored
                              ? tr("Yes", "Sí")
                              : tr("No", "No"),
                        ],
                        [
                          tr("Catalog updated", "Actualización del catálogo"),
                          profile.catalog.updatedAt?.slice(0, 10),
                        ],
                        [
                          tr("Studios", "Estudios"),
                          profile.catalog.studios?.join(", "),
                        ],
                        [
                          tr("Alternative titles", "Títulos alternativos"),
                          profile.catalog.aliases?.join(" · "),
                        ],
                      ].map(([label, value]) =>
                        value ? (
                          <div
                            key={label}
                            className={
                              label ===
                                tr(
                                  "Alternative titles",
                                  "Títulos alternativos",
                                ) || label === tr("Studios", "Estudios")
                                ? "anime-fact-wide"
                                : undefined
                            }
                          >
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                          </div>
                        ) : null,
                      )}
                  </dl>
                )}
                {tab === "summary" && profile.catalog && (
                  <>
                    <p className="anime-synopsis">
                      {profile.catalog.synopsis &&
                      !/\p{Script=Cyrillic}/u.test(profile.catalog.synopsis)
                        ? profile.catalog.synopsis
                        : tr(
                            "No synopsis available.",
                            "Sin sinopsis disponible.",
                          )}
                    </p>
                    {[
                      [tr("Genres", "Géneros"), profile.catalog.genres],
                      [tr("Themes", "Temas"), profile.catalog.themes],
                    ].map(
                      ([label, terms], index) =>
                        Array.isArray(terms) &&
                        terms.length > 0 && (
                          <div
                            key={String(label)}
                            className={`classification-row manhwa-profile-terms ${index === 0 ? "is-genre" : "is-tag"}`}
                          >
                            <h2>{label}</h2>
                            <div className="classification-terms">
                              {terms.map((term) => (
                                <span
                                  className="classification-chip"
                                  key={term}
                                >
                                  {term}
                                </span>
                              ))}
                            </div>
                          </div>
                        ),
                    )}
                    {!!profile.catalog.related?.length && (
                      <div>
                        <h2>{tr("Related anime", "Anime relacionado")}</h2>
                        <ul className="anime-results">
                          {profile.catalog.related.map((r) => (
                            <li key={`${r.id}:${r.kind}`}>
                              <button
                                className="quiet anime-related-link"
                                disabled={busy || localOnly}
                                onClick={() =>
                                  showCatalog({
                                    provider: "shikimori",
                                    id: r.id,
                                    title: r.title,
                                    format: "",
                                    coverURL: r.coverURL,
                                  })
                                }
                              >
                                <span className="novel-list-cover">
                                  <NovelCover
                                    url={r.coverURL ?? ""}
                                    label={r.title}
                                    lazy
                                  />
                                </span>
                                <span>
                                  {r.title}
                                  <small>{relationLabel(r.kind)}</small>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
                {tab === "notes" && (
                  <>
                    {profile.id ? (
                      <form
                        className="anime-notes"
                        onSubmit={(e) => {
                          e.preventDefault();
                          save({ ...profile, notes: quickNotes });
                        }}
                      >
                        <label>
                          {tr("Notes", "Notas")}
                          <textarea
                            value={quickNotes}
                            disabled={busy || !!draft}
                            onChange={(e) => {
                              setQuickNotes(e.target.value);
                              onDirty(e.target.value !== (profile.notes ?? ""));
                            }}
                          />
                        </label>
                        <button
                          className="secondary"
                          disabled={
                            busy ||
                            !!draft ||
                            quickNotes === (profile.notes ?? "")
                          }
                        >
                          {tr("Save notes", "Guardar notas")}
                        </button>
                      </form>
                    ) : (
                      <p>
                        {tr(
                          "No personal notes yet.",
                          "Todavía no hay notas personales.",
                        )}
                      </p>
                    )}
                    <div className="classification-row is-tag">
                      <div className="classification-terms">
                        {profile.tags?.map((tag) => (
                          <span key={tag} className="classification-chip">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {tab === "catalog" && (
                  <>
                    <p>
                      {profile.catalog
                        ? `${profile.catalog.title} · ${profile.catalog.provider}`
                        : tr("No catalog link", "Sin vínculo de catálogo")}
                    </p>
                    {profile.malID && <p>MyAnimeList · {profile.malID}</p>}
                    {profile.id && !localOnly && !draft && (
                      <div className="catalog-actions">
                        <label>
                          {tr("Search catalog", "Buscar en catálogo")}
                          <input
                            type="search"
                            value={linkQuery}
                            onChange={(e) => {
                              setLinkQuery(e.target.value);
                              setLinkResults([]);
                            }}
                          />
                        </label>
                        <button
                          className="secondary"
                          disabled={busy || !linkQuery.trim()}
                          onClick={() =>
                            void run(async () =>
                              setLinkResults(
                                (await API.Search(linkQuery)) ?? [],
                              ),
                            )
                          }
                        >
                          {tr("Search catalog", "Buscar en catálogo")}
                        </button>
                        {profile.malID && (
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() => link("", "")}
                          >
                            {tr(
                              "Link by MyAnimeList ID",
                              "Vincular por ID de MyAnimeList",
                            )}
                          </button>
                        )}
                      </div>
                    )}
                    {linkResults.map((c) => (
                      <button
                        className="secondary"
                        key={`${c.provider}:${c.id}`}
                        disabled={busy}
                        onClick={() => link(c.provider, c.id)}
                      >
                        {tr("Link", "Vincular")} · {c.title}
                      </button>
                    ))}
                  </>
                )}
              </section>
              <section className="portal-card manhwa-tracking">
                <h2>{tr("Tracking", "Seguimiento")}</h2>
                {profile.id ? (
                  <fieldset disabled={busy || !!draft}>
                    <label>
                      {tr("Viewing status", "Estado de seguimiento")}
                      <select
                        value={viewingStatus(profile.status)}
                        onChange={(e) =>
                          save({ ...profile, status: e.target.value })
                        }
                      >
                        {statuses.map((s) => (
                          <option key={s} value={s}>
                            {statusLabel(s)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="anime-quick-number">
                      {tr("Episodes watched", "Episodios vistos")}
                      <span className="anime-episode-input">
                        <input
                          type="number"
                          min={0}
                          max={totalOf(profile) ?? undefined}
                          step={1}
                          value={quickWatched}
                          onChange={(e) => setQuickWatched(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                          onBlur={(e) => {
                            const field = e.currentTarget;
                            if (!field.validity.valid) {
                              setQuickWatched(
                                profile.watched?.toString() ?? "",
                              );
                              return;
                            }
                            const watched =
                              field.value === "" ? null : field.valueAsNumber;
                            if (watched !== (profile.watched ?? null))
                              save({ ...profile, watched });
                          }}
                        />
                        <span>/ {totalOf(profile) ?? "?"}</span>
                      </span>
                    </label>
                    <RatingEditor
                      value={profile.rating ?? null}
                      busy={busy}
                      onSave={(_, rating) => save({ ...profile, rating })}
                    />
                    <div className="catalog-actions anime-favorite-action">
                      <button
                        className="secondary"
                        onClick={() =>
                          save({ ...profile, favorite: !profile.favorite })
                        }
                      >
                        {profile.favorite
                          ? tr("Remove favorite", "Quitar favorito")
                          : tr("Add favorite", "Marcar favorito")}
                      </button>
                    </div>
                    <button className="primary" onClick={() => edit(profile)}>
                      {tr("Edit anime", "Editar anime")}
                    </button>
                  </fieldset>
                ) : (
                  profile.catalog && (
                    <button
                      className="primary"
                      disabled={busy || localOnly}
                      onClick={() =>
                        link(profile.catalog!.provider, profile.catalog!.id)
                      }
                    >
                      {tr("Add anime", "Añadir anime")}
                    </button>
                  )
                )}
              </section>
            </div>
          )}
          {draft && (
            <form
              className="portal-card manhwa-editor"
              onSubmit={(e) => {
                e.preventDefault();
                save(draft);
              }}
            >
              <h2>
                {isNew
                  ? tr("Add anime", "Añadir anime")
                  : tr("Edit anime", "Editar anime")}
              </h2>
              <fieldset disabled={busy} className="manhwa-fields">
                <label>
                  {labels.title}
                  <input
                    required
                    value={draft.title}
                    onChange={(e) => change({ title: e.target.value })}
                  />
                </label>
                <label>
                  {labels.format}
                  <input
                    value={draft.format ?? ""}
                    onChange={(e) => change({ format: e.target.value })}
                  />
                </label>
                <label>
                  {tr("Viewing status", "Estado de seguimiento")}
                  <select
                    value={draft.status}
                    onChange={(e) => change({ status: e.target.value })}
                  >
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {statusLabel(s)}
                      </option>
                    ))}
                  </select>
                </label>
                {(
                  [
                    ["watched", tr("Episodes watched", "Episodios vistos"), 0],
                    ["total", tr("Total episodes", "Total de episodios"), 1],
                  ] as const
                ).map(([key, label, min]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min={min}
                      max={
                        key === "watched"
                          ? (totalOf(draft) ?? undefined)
                          : undefined
                      }
                      step={1}
                      value={draft[key] ?? ""}
                      onChange={(e) =>
                        change({
                          [key]:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
                <RatingEditor
                  value={draft.rating}
                  busy={busy}
                  onSave={async (_, rating) => {
                    change({ rating });
                    return true;
                  }}
                />
                <label>
                  {tr("Start date", "Fecha de inicio")}
                  <input
                    type="date"
                    value={draft.startedOn ?? ""}
                    onChange={(e) => change({ startedOn: e.target.value })}
                  />
                </label>
                <label>
                  {tr("Finish date", "Fecha de finalización")}
                  <input
                    type="date"
                    value={draft.finishedOn ?? ""}
                    onChange={(e) => change({ finishedOn: e.target.value })}
                  />
                </label>
                <label>
                  {tr("Notes", "Notas")}
                  <textarea
                    value={draft.notes ?? ""}
                    onChange={(e) => change({ notes: e.target.value })}
                  />
                </label>
                <label>
                  {tr(
                    "Tags (comma-separated)",
                    "Etiquetas (separadas por comas)",
                  )}
                  <input
                    value={draft.tags?.join(",") ?? ""}
                    onChange={(e) =>
                      change({ tags: e.target.value.split(",") })
                    }
                  />
                </label>
                <button className="primary">
                  {tr("Save anime", "Guardar anime")}
                </button>
                {profile && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      if (canLeave()) {
                        setDraft(undefined);
                        onDirty(false);
                      }
                    }}
                  >
                    {tr("Cancel", "Cancelar")}
                  </button>
                )}
              </fieldset>
            </form>
          )}
        </>
      ) : (
        <>
          {view === "list" && (
            <div className="list-navigation">
              <button
                className="back-link list-back"
                onClick={() => {
                  setView("portal");
                  setQuery("");
                }}
              >
                ‹ {tr("Anime portal", "Portal de Anime")}
              </button>
              <nav
                className="status-tabs"
                aria-label={tr("Viewing status", "Estado de seguimiento")}
              >
                <button aria-pressed={!status} onClick={() => setStatus("")}>
                  {tr("All", "Todos")}
                </button>
                {statuses.map((s) => (
                  <button
                    key={s}
                    aria-pressed={status === s}
                    onClick={() => setStatus(s)}
                  >
                    {statusLabel(s)}
                  </button>
                ))}
              </nav>
            </div>
          )}
          <div className="page-heading">
            <h1>
              {view === "list"
                ? status
                  ? statusLabel(status)
                  : tr("Anime library", "Biblioteca de Anime")
                : "Anime"}
            </h1>
            <button className="primary" onClick={add}>
              {tr("Add anime", "Añadir anime")}
            </button>
          </div>
          <div className="anime-search-row reading-list-toolbar">
            <div className="search-root search-box" ref={root}>
              <Icon name="search" size={17} />
              <input
                type="search"
                aria-label={tr("Search Anime", "Buscar anime")}
                placeholder={tr("Search Anime", "Buscar anime")}
                value={query}
                onFocus={() => setOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setOpen(false);
                  if (e.key === "Enter") all();
                }}
              />
              {open && query.trim() && (
                <div className="search-popover">
                  <ul>
                    {localSuggestions.map((e) => (
                      <li key={e.id}>
                        <button className="quiet" onClick={() => show(e)}>
                          <span>{e.title}</span>
                        </button>
                      </li>
                    ))}
                    {remote.slice(0, 5).map((c) => (
                      <li key={`${c.provider}:${c.id}`}>
                        <button
                          className="quiet"
                          onClick={() => showCatalog(c)}
                        >
                          <span>
                            {c.title}
                            <small>{c.provider}</small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button className="search-all" onClick={all}>
                    {tr("View all results", "Ver todos los resultados")} ›
                  </button>
                </div>
              )}
            </div>
            {view === "list" && (
              <ClassificationFilters
                value={terms}
                onChange={setTerms}
                available={availableTerms}
                busy={busy}
                scopeLabel={tr(
                  "Any within each group; both groups together.",
                  "Cualquiera dentro de cada grupo; ambos grupos juntos.",
                )}
                hasExtraFilters={
                  !!(committed || format || airing || progress || rating)
                }
                onClear={() => {
                  setTerms(emptyTerms);
                  setCommitted("");
                  setQuery("");
                  setFormat("");
                  setAiring("");
                  setProgress("");
                  setRating("");
                }}
                extraOptions={
                  <>
                    <label>
                      {labels.title}
                      <input
                        type="search"
                        value={committed}
                        onChange={(e) => setCommitted(e.target.value)}
                      />
                    </label>
                    <label>
                      {labels.format}
                      <select
                        value={format}
                        onChange={(e) => setFormat(e.target.value)}
                      >
                        <option value="">{tr("All", "Todos")}</option>
                        {[...new Set(entries.map(formatOf))]
                          .filter(Boolean)
                          .sort()
                          .map((f) => (
                            <option key={f} value={f}>
                              {formatLabel(f)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      {labels.status}
                      <select
                        value={airing}
                        onChange={(e) => setAiring(e.target.value)}
                      >
                        <option value="">{tr("All", "Todos")}</option>
                        {["current", "finished", "upcoming", ""].map((s) => (
                          <option key={s} value={airingLabel(s)}>
                            {s ? airingLabel(s) : tr("Unknown", "Desconocido")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {labels.watched}
                      <select
                        value={progress}
                        onChange={(e) => setProgress(e.target.value)}
                      >
                        <option value="">{tr("All", "Todos")}</option>
                        <option value="progress">
                          {tr("Started", "Empezados")}
                        </option>
                        <option value="zero">0</option>
                        <option value="unknown">
                          {tr("Unknown", "Desconocido")}
                        </option>
                      </select>
                    </label>
                    <label>
                      {labels.rating}
                      <select
                        value={rating}
                        onChange={(e) => setRating(e.target.value)}
                      >
                        <option value="">{tr("All", "Todos")}</option>
                        <option value="unrated">
                          {tr("Unrated", "Sin puntaje")}
                        </option>
                        {[6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n}+
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                }
              />
            )}
          </div>
          {view === "portal" ? (
            <div className="novel-portal anime-portal">
              <section className="portal-card novel-library-summary">
                <div className="card-heading">
                  <h2>{tr("Your library", "Tu biblioteca")}</h2>
                  <strong className="novel-library-total">
                    {entries.length}
                  </strong>
                </div>
                <div className="novel-state-counts">
                  {statuses.map((s, index) => (
                    <button key={s} onClick={() => list(s)}>
                      <span
                        className="volume-state-dot"
                        style={{ background: statusColors[index] }}
                      />
                      <span>{statusLabel(s)}</span>
                      <strong>
                        {
                          entries.filter((e) => viewingStatus(e.status) === s)
                            .length
                        }
                      </strong>
                    </button>
                  ))}
                </div>
                <button
                  className="quiet novel-library-all"
                  onClick={() => list("")}
                >
                  {tr("View all anime", "Ver todos los animes")} ›
                </button>
              </section>
              <section className="portal-card anime-stats">
                <h2>
                  {tr("Viewing statistics", "Estadísticas de visualización")}
                </h2>
                <p className="management-hint">
                  {tr(
                    "Statistics coming later.",
                    "Estadísticas disponibles más adelante.",
                  )}
                </p>
              </section>
              <div className="anime-shelves">
                {shelf(statusLabel("watching"), recent, "watching")}
                {shelf(
                  statusLabel("upcoming"),
                  entries.filter((e) => e.status === "upcoming").slice(0, 5),
                  "upcoming",
                )}
              </div>
              {shelf(
                tr("Favorites", "Favoritos"),
                entries.filter((e) => e.favorite),
              )}
            </div>
          ) : (
            <>
              {committed &&
                query.trim() === committed &&
                remote.length > 0 &&
                !localOnly && (
                  <section className="portal-card">
                    <h2>{tr("Catalog results", "Resultados del catálogo")}</h2>
                    <ul className="anime-results">
                      {remote.map((c) => (
                        <li key={`${c.provider}:${c.id}`}>
                          <button
                            className="quiet"
                            onClick={() => showCatalog(c)}
                          >
                            {c.title} · {c.provider}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              <div className="novel-list-table-wrap">
                <table className="novel-list-table">
                  <thead>
                    <tr>
                      {columns.map((c) => (
                        <th
                          key={c}
                          scope="col"
                          aria-sort={
                            sort.column === c
                              ? sort.asc
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          <button
                            className="quiet"
                            onClick={() =>
                              setSort({
                                column: c,
                                asc:
                                  sort.column === c
                                    ? !sort.asc
                                    : c !== "rating" && c !== "watched",
                              })
                            }
                          >
                            {labels[c]}
                            {sort.column === c && (sort.asc ? " ↑" : " ↓")}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <button
                            className="quiet novel-list-title"
                            onClick={() => show(e)}
                          >
                            <span className="novel-list-cover">{cover(e)}</span>
                            {e.title}
                          </button>
                        </td>
                        <td>{formatLabel(formatOf(e))}</td>
                        <td>{airingLabel(e.catalog?.status)}</td>
                        <td>{watchProgress(e)}</td>
                        <td>{e.rating ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!visible.length && (
                <p className="empty-state">
                  {tr(
                    "No matching titles in your library.",
                    "No hay títulos que coincidan en tu biblioteca.",
                  )}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

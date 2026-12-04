import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useState } from "react";
import { Browser } from "@wailsio/runtime";
import * as Manhwa from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manhwa";
import type {
  Candidate,
  Entry,
} from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import { errorMessage } from "../books/presentation";

type SearchEntry = {
  id: string;
  title: string;
  authors?: string[];
  artists?: string[];
  alternativeTitles?: string[];
  catalog?: {
    id: string;
    title: string;
    authors?: string[];
    alternativeTitles?: string[];
    provider?: string;
  } | null;
};

export function CatalogSearch<
  T extends SearchEntry = Entry,
  C extends Candidate & { provider?: string } = Candidate,
>({
  entry,
  busy,
  localOnly = false,
  items = [],
  onLocal,
  onPreview,
  onAll,
  onQueryChange,
  initialQuery = "",
  searchCatalog,
  manga = false,
}: {
  entry?: T;
  busy: boolean;
  localOnly?: boolean;
  items?: T[];
  onLocal?: (item: T) => void;
  onPreview: (item: C) => void;
  searchCatalog?: (query: string) => PromiseLike<C[]>;
  manga?: boolean;
  onAll?: (query: string) => void;
  onQueryChange?: (query: string) => void;
  initialQuery?: string;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();

  const [query, setQuery] = useState(entry?.title ?? initialQuery);
  const [results, setResults] = useState<C[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const term = query.trim();
  const local =
    term.length < 2
      ? []
      : items.filter((item) =>
          [
            item.title,
            ...(item.alternativeTitles ?? []),
            ...(item.authors ?? []),
            ...(item.artists ?? []),
            item.catalog?.title ?? "",
            ...(item.catalog?.alternativeTitles ?? []),
            ...(item.catalog?.authors ?? []),
          ].some((text) => text.toLowerCase().includes(term.toLowerCase())),
        );
  useEffect(() => {
    setResults(null);
    setError("");
    setLoading(false);
    if (!open || localOnly || term.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const hits = await (searchCatalog?.(term) ??
          Manhwa.SearchCatalog(term));
        if (active) setResults(hits as C[]);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, localOnly, term, searchCatalog]);
  const remote = localOnly
    ? []
    : (results?.filter(
        (result) =>
          !items.some(
            (item) =>
              item.catalog?.id === result.id &&
              item.catalog?.provider === result.provider,
          ),
      ) ?? []);
  function select(action: () => void) {
    setOpen(false);
    action();
  }
  return (
    <div
      className="search-root manhwa-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <form
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (onAll && term) select(() => onAll(term));
          else setOpen(true);
        }}
      >
        <input
          type="search"
          aria-label={
            entry
              ? translate("ui.manhwa.manhwacatalog.search-catalogs-to-link")
              : translate(
                  manga
                    ? "manga.search"
                    : "ui.manhwa.manhwacatalog.search-manhwa",
                )
          }
          placeholder={translate(
            "ui.manhwa.manhwacatalog.title-alternate-title-or-author",
          )}
          value={query}
          maxLength={200}
          disabled={busy}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            onQueryChange?.(e.target.value);
            setResults(null);
            setOpen(true);
          }}
        />
      </form>
      {open && term.length >= 2 && (
        <div
          className="manhwa-search-results"
          aria-label={translate("ui.manhwa.manhwacatalog.manhwa-results")}
        >
          {local.map((item) => (
            <button
              key={item.id}
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => select(() => onLocal?.(item))}
            >
              {item.title}
              <small>{translate("ui.manhwa.manhwacatalog.your-library")}</small>
            </button>
          ))}
          {remote.map((item) => (
            <button
              key={item.id}
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => select(() => onPreview(item))}
            >
              {item.title}
              <small>
                {item.provider === "mangadex" || item.id.startsWith("mangadex:")
                  ? "MangaDex"
                  : "MangaUpdates"}
              </small>
            </button>
          ))}
          {onAll && (
            <button
              type="button"
              className="quiet"
              onClick={() => select(() => onAll(term))}
            >
              {translate("ui.manhwa.manhwacatalog.see-all-local-results")}
            </button>
          )}
          {loading && (
            <p role="status">
              {translate("ui.manhwa.manhwacatalog.searching-catalogs")}
            </p>
          )}
          {error && <p role="alert">{displayBackend(error)}</p>}
          {!loading &&
            !local.length &&
            !remote.length &&
            (localOnly || results) && (
              <p>
                {translate(
                  manga
                    ? "manga.noResults"
                    : "ui.manhwa.manhwacatalog.no-matching-manhwa",
                )}
              </p>
            )}
        </div>
      )}
    </div>
  );
}

function MangaDexAvailability({
  id,
  language,
  blocked,
}: {
  id: string;
  language: string;
  blocked: boolean;
}) {
  const { t: translate } = useInterfaceLocale();

  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  return (
    <div className="manhwa-dex-availability">
      <button
        type="button"
        className="secondary"
        disabled={blocked || loading}
        onClick={async () => {
          setLoading(true);
          setStatus("");
          try {
            const chapter = await Manhwa.MangaDexAvailability(id, language);
            setStatus(
              chapter == null
                ? `Sin capítulos numerados en MangaDex (${language}).`
                : `MangaDex (${language}) · hasta el cap. ${chapter} registrado.`,
            );
          } catch (err) {
            setStatus(errorMessage(err));
          } finally {
            setLoading(false);
          }
        }}
      >
        {loading
          ? translate("ui.manhwa.manhwacatalog.checking-mangadex")
          : translate("ui.manhwa.manhwacatalog.check-mangadex-availability")}
      </button>
      {status && <p role="status">{status}</p>}
      <small>
        {translate(
          "ui.manhwa.manhwacatalog.mangadex-availability-by-language-independent-of-the",
        )}
      </small>
    </div>
  );
}

export function CatalogSources({
  entry,
  busy,
  localOnly,
  onGroup,
  onRefresh,
  panel,
}: {
  entry: Entry;
  busy: boolean;
  localOnly: boolean;
  onGroup: (id: string) => void;
  onRefresh: () => void;
  panel: "official" | "groups" | "tracking" | "metadata";
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();

  const catalog = entry.catalog;
  const [error, setError] = useState("");
  if (!catalog) return null;
  const open = (url: string) =>
    void Browser.OpenURL(url).catch(() =>
      setError(translate("ui.manhwa.manhwacatalog.could-not-open-the-link")),
    );
  const seasons = catalog.publicationNotes
    .split("\n")
    .filter((line) => /^\s*(season\s+\d+|s\d+)\s*:/i.test(line));
  return (
    <section
      className="portal-card manhwa-notes manhwa-catalog"
      aria-label={translate("ui.manhwa.manhwacatalog.catalog-and-translations")}
    >
      {panel === "metadata" && (
        <div className="card-heading">
          <h2>
            {translate("ui.manhwa.manhwacatalog.catalog-and-translations")}
          </h2>
          <div className="catalog-actions">
            {catalog.url && (
              <button className="quiet" onClick={() => open(catalog.url)}>
                {translate("ui.manhwa.manhwacatalog.view-on")}{" "}
                {catalog.id.startsWith("mangadex:")
                  ? "MangaDex"
                  : "MangaUpdates"}
              </button>
            )}
            <button
              className="secondary"
              disabled={busy || localOnly}
              onClick={onRefresh}
            >
              {translate("ui.manhwa.manhwacatalog.refresh-metadata")}
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert">{displayBackend(error)}</p>}
      {panel === "metadata" && seasons.length > 0 && (
        <div>
          <h3>{translate("ui.manhwa.manhwacatalog.seasons")}</h3>
          <ol className="manhwa-seasons">
            {seasons.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </div>
      )}
      {panel === "tracking" && catalog.mangaDexId && (
        <MangaDexAvailability
          key={`${catalog.mangaDexId}:${entry.translationLanguage || "en"}`}
          id={catalog.mangaDexId}
          language={entry.translationLanguage || "en"}
          blocked={localOnly || busy}
        />
      )}
      <div className="manhwa-source-columns">
        {panel === "official" && (
          <div>
            <h3>
              {translate("ui.manhwa.manhwacatalog.official-translations")}
            </h3>
            {catalog.official?.length ? (
              <ul>
                {catalog.official.map((source, i) => (
                  <li key={`${source.id}:${i}`}>
                    {source.url ? (
                      <button
                        className="quiet"
                        onClick={() => open(source.url)}
                      >
                        {source.name}
                      </button>
                    ) : (
                      source.name
                    )}{" "}
                    · {source.language}
                    {source.notes && <small>{source.notes}</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card-footnote">
                {translate(
                  "ui.manhwa.manhwacatalog.no-translation-publishers-recorded",
                )}
              </p>
            )}
          </div>
        )}
        {(panel === "groups" || panel === "tracking") && (
          <div>
            {panel === "groups" && (
              <>
                <h3>
                  {translate("ui.manhwa.manhwacatalog.scanlation-groups")}
                </h3>
                {catalog.groups?.length ? (
                  <ul>
                    {catalog.groups.map((group) => (
                      <li key={group.id}>
                        {group.url ? (
                          <button
                            className="quiet"
                            onClick={() => open(group.url)}
                          >
                            {group.name}
                          </button>
                        ) : (
                          group.name
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="card-footnote">
                    {translate(
                      "ui.manhwa.manhwacatalog.no-groups-in-recent-records",
                    )}
                  </p>
                )}
              </>
            )}
            {panel === "tracking" &&
              !!(catalog.groups?.length || entry.translationGroupId) && (
                <label className="manhwa-field">
                  <span>
                    {translate(
                      "ui.manhwa.manhwacatalog.followed-english-group",
                    )}
                  </span>
                  <select
                    disabled={
                      busy || entry.translationLanguage.toLowerCase() !== "en"
                    }
                    value={entry.translationGroupId ?? ""}
                    onChange={(e) => onGroup(e.target.value)}
                  >
                    <option value="">
                      {translate(
                        "ui.manhwa.manhwacatalog.no-automatic-tracking",
                      )}
                    </option>
                    {entry.translationGroupId &&
                      !catalog.groups?.some(
                        ({ id }) => id === entry.translationGroupId,
                      ) && (
                        <option value={entry.translationGroupId}>
                          {entry.translationSource}
                        </option>
                      )}
                    {catalog.groups?.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                  <small>
                    {translate(
                      "ui.manhwa.manhwacatalog.mangaupdates-does-not-identify-the-language-of",
                    )}
                  </small>
                </label>
              )}
          </div>
        )}
      </div>
    </section>
  );
}

import {
  choiceLabel,
  useInterfaceLocale,
  type Language,
} from "../i18n/LanguageProvider";
import { useManhwaSort } from "./ManhwaSort";
import type { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import CatalogImage from "../catalog/CatalogImage";
import ClassificationFilters, {
  type TermFilters,
} from "../catalog/ClassificationFilters";
import { ratingLabel } from "../books/RatingEditor";
import Icon from "../components/Icon";
import { novelColors } from "../novels/presentation";

export function manhwaStatuses(
  legacy = false,
  language: Language = "es",
): [string, string][] {
  const statuses: [string, string][] = [
    ["reading", "Leyendo"],
    ["caught-up", "Al día"],
    ["paused", "Pausado"],
    ["read", "Completado"],
    ["did-not-finish", "Sin terminar"],
    ["to-read", "Por leer"],
    ...(legacy
      ? [["up-next", "A continuación (anterior)"] as [string, string]]
      : []),
  ];
  return statuses.map(([value, label]) => [
    value,
    choiceLabel(
      language,
      "status",
      value === "read" ? "completed" : value,
      label,
    ),
  ]);
}

const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const categories = ["genres", "tags"] as const;
export const publication = {
  ongoing: "manhwa.publication.ongoing",
  completed: "manhwa.publication.completed",
  hiatus: "manhwa.publication.hiatus",
  cancelled: "manhwa.publication.cancelled",
} as const;

export function publicationKey(status: string) {
  return Object.hasOwn(publication, status)
    ? publication[status as keyof typeof publication]
    : undefined;
}

type ReadingEntry = Pick<
  Entry,
  "id" | "title" | "chapter" | "status" | "favorite"
> &
  Partial<
    Pick<
      Entry,
      | "releaseCheck"
      | "translationGroupId"
      | "translationLanguage"
      | "translationSource"
    >
  >;
type CoveredEntry = {
  title: string;
  cover?: string;
  catalog?: { coverURL: string } | null;
};

export function hasNewChapter(entry: ReadingEntry) {
  return (
    entry.status === "caught-up" &&
    (entry.releaseCheck?.chapter ?? 0) > entry.chapter
  );
}

export function entryTerms(entry: Entry, kind: keyof TermFilters) {
  const names = new Map<string, string>();
  for (const name of [
    ...(entry.classification[kind] ?? []),
    ...(entry.catalog?.classification[kind] ?? []),
  ]) {
    if (!names.has(key(name))) names.set(key(name), name);
  }
  return [...names.values()];
}

export function Cover({ entry }: { entry: CoveredEntry }) {
  return entry.cover ? (
    <img className="manhwa-cover" src={entry.cover} alt="" />
  ) : (
    <CatalogImage
      url={entry.catalog?.coverURL ?? ""}
      lazy
      fallback={
        <div
          className="manhwa-cover manhwa-cover-placeholder"
          aria-hidden="true"
        >
          {entry.title || "Manhwa"}
        </div>
      }
    />
  );
}

export function ReleaseBadge({ entry }: { entry: ReadingEntry }) {
  const { t: translate } = useInterfaceLocale();

  return hasNewChapter(entry) ? (
    <span
      className="manhwa-release-alert"
      aria-label={translate("ui.manhwa.manhwaportal.new-chapter")}
      title={translate("manhwa.chapterRecorded", entry.releaseCheck?.chapter)}
    >
      !
    </span>
  ) : null;
}

export function ManhwaPortal<T extends ReadingEntry & CoveredEntry>({
  entries,
  open,
  browse,
  explore,
  manga = false,
}: {
  entries: T[];
  open: (entry: T) => void;
  browse: (status: string) => void;
  explore?: () => void;
  manga?: boolean;
}) {
  const { t: translate, language } = useInterfaceLocale();

  const updates = manga ? [] : entries.filter(hasNewChapter);
  const favorites = entries.filter((entry) => entry.favorite);
  const counts = manhwaStatuses(
    entries.some((item) => item.status === "up-next"),
    language,
  ).map(([status, label]) => ({
    status,
    label,
    count: entries.filter((item) => item.status === status).length,
  }));
  const color = (status: string) =>
    status === "caught-up" ? "#54b9af" : novelColors[status];
  return (
    <section
      className="manhwa-portal"
      aria-label={translate(
        manga ? "manga.overview" : "ui.manhwa.manhwaportal.manhwa-overview",
      )}
    >
      <section className="portal-card novel-library-summary">
        <div className="card-heading">
          <h2>{translate("ui.manhwa.manhwaportal.your-library")}</h2>
          <strong className="novel-library-total">
            {entries.length}
            <small className="sr-only">
              {" "}
              {translate("ui.manhwa.manhwaportal.works")}
            </small>
          </strong>
        </div>
        <div className="novel-state-counts">
          {counts.map(({ status, label, count }) => (
            <button key={status} onClick={() => browse(status)}>
              <span
                className="volume-state-dot"
                style={{ background: color(status) }}
              />
              <span>{label}</span>
              <strong>{count}</strong>
            </button>
          ))}
        </div>
        <div
          className="novel-distribution"
          aria-label={translate("ui.manhwa.manhwaportal.status-breakdown")}
        >
          {counts
            .filter(({ count }) => count > 0)
            .map(({ status, label, count }) => (
              <button
                key={status}
                type="button"
                style={{ background: color(status), flex: count }}
                title={`${label}: ${count}`}
                aria-label={translate(
                  "ui.manhwa.manhwaportal.works-2",
                  label,
                  count,
                )}
                onClick={() => browse(status)}
              />
            ))}
        </div>
        <button className="novel-library-all" onClick={() => browse("")}>
          <Icon name="books" size={17} />
          <span>
            {translate(
              manga ? "manga.browse" : "ui.manhwa.manhwaportal.view-all-manhwa",
            )}
          </span>
          <Icon name="chevron" size={15} />
        </button>
        {explore && (
          <button className="novel-library-all" onClick={explore}>
            <span>
              {translate("ui.manhwa.manhwaportal.what-should-i-read-next")}
            </span>
            <Icon name="chevron" size={15} />
          </button>
        )}
      </section>
      <div className="manhwa-portal-shelves">
        {(
          [
            ["reading", translate("ui.manhwa.manhwaportal.reading")],
            ["caught-up", translate("ui.manhwa.manhwaportal.caught-up")],
          ] as const
        ).map(([status, title]) => {
          const shelf = entries
            .filter((entry) => entry.status === status)
            .sort((a, b) =>
              !manga && status === "caught-up"
                ? Number(hasNewChapter(b)) - Number(hasNewChapter(a))
                : 0,
            );
          return (
            <section className="portal-card" key={status} aria-label={title}>
              <div className="card-heading">
                <h2>{title}</h2>
                <button className="quiet" onClick={() => browse(status)}>
                  {translate("ui.manhwa.manhwaportal.view")}{" "}
                  {title.toLowerCase()} ({shelf.length})
                </button>
              </div>
              {shelf.length ? (
                <ul className="manhwa-list">
                  {shelf.slice(0, 5).map((entry) => (
                    <li key={entry.id}>
                      <button className="quiet" onClick={() => open(entry)}>
                        <Cover entry={entry} />
                        <span>
                          <strong>{entry.title}</strong>
                          {!manga && <ReleaseBadge entry={entry} />}
                          <small>
                            {translate("ui.manhwa.manhwaportal.ch")}{" "}
                            {entry.chapter}
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="card-footnote">
                  {translate(
                    "ui.manhwa.manhwaportal.no-works-with-this-status-yet",
                  )}
                </p>
              )}
            </section>
          );
        })}
        {!manga && (
          <section
            className="portal-card manhwa-updates"
            aria-label={translate("ui.manhwa.manhwaportal.reading-updates")}
          >
            <div className="card-heading">
              <h2>{translate("ui.manhwa.manhwaportal.reading-updates")}</h2>
              {updates.length > 3 && (
                <button className="quiet" onClick={() => browse("caught-up")}>
                  {translate("ui.manhwa.manhwaportal.view-caught-up-titles")}
                </button>
              )}
            </div>
            {updates.length ? (
              <ul className="manhwa-list">
                {updates.slice(0, 3).map((entry) => (
                  <li key={entry.id}>
                    <button className="quiet" onClick={() => open(entry)}>
                      <strong>{entry.title}</strong>
                      <span>
                        <small>
                          {translate(
                            "ui.manhwa.manhwaportal.you-ve-read-through",
                          )}{" "}
                          {entry.chapter} ·{" "}
                          {translate(
                            "manhwa.chapterRecorded",
                            entry.releaseCheck?.chapter,
                          )}{" "}
                        </small>
                        {entry.translationSource && (
                          <small>{entry.translationSource}</small>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card-footnote">
                {translate("ui.manhwa.manhwaportal.no-confirmed-new-chapters")}
              </p>
            )}
            {entries.some(
              (entry) =>
                entry.status === "caught-up" &&
                (!entry.translationGroupId ||
                  entry.translationLanguage?.toLowerCase() !== "en"),
            ) && (
              <p className="card-footnote">
                {translate(
                  "ui.manhwa.manhwaportal.some-caught-up-titles-are-not-followed",
                )}
              </p>
            )}
          </section>
        )}
      </div>
      <section
        className="portal-card book-favorites"
        aria-label={translate("ui.manhwa.manhwaportal.all-time-favorites")}
      >
        <div className="card-heading">
          <h2>{translate("ui.manhwa.manhwaportal.all-time-favorites")}</h2>
          <span>{favorites.length}</span>
        </div>
        {favorites.length ? (
          <div className="book-favorite-covers">
            {favorites.map((entry) => (
              <button
                key={entry.id}
                className="cover-button book-favorite-cover"
                aria-label={translate(
                  "ui.manhwa.manhwaportal.open-favorite",
                  entry.title,
                )}
                title={entry.title}
                onClick={() => open(entry)}
              >
                <Cover entry={entry} />
              </button>
            ))}
          </div>
        ) : (
          <p className="card-footnote">
            {translate(
              manga
                ? "manga.favoriteEmpty"
                : "ui.manhwa.manhwaportal.mark-a-manhwa-as-a-favorite-to",
            )}
          </p>
        )}
      </section>
    </section>
  );
}

function lengthBand(chapters: number | null | undefined) {
  if (chapters == null) return ["unknown", "Sin dato"];
  if (chapters < 100) return ["short", "Menos de 100"];
  if (chapters < 150) return ["medium", "100–149"];
  if (chapters <= 200) return ["long", "150–200"];
  return ["extended", "Más de 200"];
}

export type ReadingFacets = {
  publication: string;
  length: string;
  ownership: string;
};
export const defaultReadingFacets: ReadingFacets = {
  publication: "all",
  length: "all",
  ownership: "all",
};

export function ReadingChoices({
  facets,
  onFacets,
  entries,
  terms,
  onTerms,
  open,
}: {
  facets: ReadingFacets;
  onFacets: (facets: ReadingFacets) => void;
  entries: Entry[];
  terms: TermFilters;
  onTerms: (terms: TermFilters) => void;
  open: (entry: Entry) => void;
}) {
  const { t: translate, language } = useInterfaceLocale();

  const queue = entries.filter((entry) => entry.status === "to-read");
  const { publication: stateFilter, length: lengthFilter, ownership } = facets;
  const originalOf = (e: Entry) =>
    e.originalChapters ?? e.catalog?.originalChapters;
  const stateOf = (e: Entry) =>
    e.publicationStatus || e.catalog?.publicationStatus || "";
  const translationOf = (e: Entry) => {
    const original = originalOf(e),
      translated = e.translatedChapter ?? e.releaseCheck?.chapter;
    return original == null || translated == null
      ? undefined
      : Number(translated >= original);
  };
  const available: TermFilters = {
    genres: queue.flatMap((entry) => entryTerms(entry, "genres")),
    tags: queue.flatMap((entry) => entryTerms(entry, "tags")),
  };
  const matches = queue.filter(
    (entry) =>
      (stateFilter === "all" || stateOf(entry) === stateFilter) &&
      (ownership === "all" || !!entry.owned === (ownership === "owned")) &&
      (lengthFilter === "all" ||
        lengthBand(originalOf(entry))[0] === lengthFilter) &&
      categories.every(
        (kind) =>
          !terms[kind].length ||
          entryTerms(entry, kind).some((name) =>
            terms[kind].some((term) => key(term) === key(name)),
          ),
      ),
  );
  const table = useManhwaSort(matches, [
    [translate("ui.manhwa.manhwaportal.title"), (e) => e.title],
    [translate("ui.manhwa.manhwaportal.year"), (e) => e.catalog?.year],
    [
      translate("ui.manhwa.manhwaportal.publication"),
      (e) => {
        const key = publicationKey(stateOf(e));
        return key ? translate(key) : undefined;
      },
    ],
    [
      translate("ui.manhwa.manhwaportal.community-rating"),
      (e) => e.catalog?.rating,
    ],
    ["Original", originalOf],
    [translate("ui.manhwa.manhwaportal.translated"), translationOf],
    [
      translate("ui.manhwa.manhwaportal.genres"),
      (e) => entryTerms(e, "genres").join(", "),
    ],
    [
      translate("ui.manhwa.manhwaportal.edition"),
      (e) => Number(!!e.adultEdition),
    ],
  ]);
  return (
    <section
      className="manhwa-choices"
      aria-label={translate("ui.manhwa.manhwaportal.what-should-i-read-next")}
    >
      <p className="card-footnote">
        {translate("status.to-read")} ·{" "}
        {translate("common.pageCount", matches.length, queue.length)}
      </p>
      <ClassificationFilters
        value={terms}
        available={available}
        onChange={onTerms}
        busy={false}
        scopeLabel={translate("ui.manhwa.manhwaportal.to-read-titles-only")}
        hasExtraFilters={Object.values(facets).some((value) => value !== "all")}
        onClear={() => {
          onTerms({ genres: [], tags: [] });
          onFacets(defaultReadingFacets);
        }}
        extraOptions={
          <>
            <label>
              {translate("ui.manhwa.manhwaportal.publication-status")}{" "}
              <select
                value={stateFilter}
                onChange={(e) =>
                  onFacets({ ...facets, publication: e.target.value })
                }
              >
                <option value="all">
                  {translate("ui.manhwa.manhwaportal.all")}
                </option>
                {Object.entries(publication).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                <option value="">
                  {translate("ui.manhwa.manhwaportal.unknown")}
                </option>
              </select>
            </label>
            <label>
              {translate("ui.manhwa.manhwaportal.original-length")}{" "}
              <select
                value={lengthFilter}
                onChange={(e) =>
                  onFacets({ ...facets, length: e.target.value })
                }
              >
                <option value="all">
                  {translate("ui.manhwa.manhwaportal.all-2")}
                </option>
                <option value="short">
                  {translate("ui.manhwa.manhwaportal.short-under-100")}
                </option>
                <option value="medium">
                  {translate("ui.manhwa.manhwaportal.medium-100-149")}
                </option>
                <option value="long">
                  {translate("ui.manhwa.manhwaportal.medium-long-150-200")}
                </option>
                <option value="extended">
                  {translate("ui.manhwa.manhwaportal.long-over-200")}
                </option>
                <option value="unknown">
                  {translate("ui.manhwa.manhwaportal.unknown")}
                </option>
              </select>
            </label>
            <label>
              {translate("ui.manhwa.manhwaportal.ownership")}{" "}
              <select
                value={ownership}
                onChange={(e) =>
                  onFacets({ ...facets, ownership: e.target.value })
                }
              >
                <option value="all">
                  {translate("ui.manhwa.manhwaportal.all-2")}
                </option>
                <option value="owned">
                  {translate("ui.manhwa.manhwaportal.owned")}
                </option>
                <option value="not-owned">
                  {translate("ui.manhwa.manhwaportal.not-owned")}
                </option>
              </select>
            </label>
          </>
        }
      />
      {matches.length ? (
        <div className="novel-list-table-wrap">
          <table
            className="novel-list-table manhwa-table manhwa-choices-table"
            aria-label={translate("ui.manhwa.manhwaportal.reading-shortlist")}
          >
            {table.headers}
            <tbody>
              {table.rows.map((entry) => {
                const original =
                  entry.originalChapters ?? entry.catalog?.originalChapters;
                const translated =
                  entry.translatedChapter ?? entry.releaseCheck?.chapter;
                const state =
                  entry.publicationStatus ||
                  entry.catalog?.publicationStatus ||
                  "";
                const rating = entry.catalog?.rating;
                const [length] = lengthBand(original);
                const translation =
                  translated == null || original == null
                    ? "unknown"
                    : translated >= original
                      ? "high"
                      : "mid";
                return (
                  <tr className="manhwa-choice" key={entry.id}>
                    <td>
                      <button
                        className="quiet manhwa-choice-title"
                        onClick={() => open(entry)}
                      >
                        <span className="manhwa-table-cover" aria-hidden="true">
                          <Cover entry={entry} />
                        </span>
                        <strong>{entry.title}</strong>
                      </button>
                    </td>
                    <td>{entry.catalog?.year || "—"}</td>
                    <td>
                      <span data-tone={state}>
                        {translate(
                          publicationKey(state) ??
                            "ui.manhwa.manhwaportal.unknown-publication-status",
                        )}
                      </span>
                    </td>
                    <td>
                      <span
                        data-tone={
                          rating == null
                            ? "unknown"
                            : rating >= 8
                              ? "high"
                              : rating >= 6
                                ? "mid"
                                : "low"
                        }
                      >
                        {rating == null
                          ? translate(
                              "ui.manhwa.manhwaportal.no-community-rating",
                            )
                          : `★ ${ratingLabel(rating, language)} · ${entry.catalog?.votes ?? 0} ${translate(entry.catalog?.votes === 1 ? "rating.vote" : "rating.votes")}`}
                      </span>
                    </td>
                    <td>
                      <span data-tone={length}>
                        {original == null
                          ? translate("ui.manhwa.manhwaportal.unknown")
                          : `${original} caps.`}
                      </span>
                    </td>
                    <td>
                      <span data-tone={translation}>
                        {translation === "unknown"
                          ? translate("ui.manhwa.manhwaportal.unknown")
                          : translation === "high"
                            ? translate("ui.manhwa.manhwaportal.caught-up")
                            : translate("ui.manhwa.manhwaportal.in-progress")}
                      </span>
                      {entry.translationLanguage && (
                        <small>
                          {entry.translationLanguage.toLowerCase() === "en"
                            ? translate("ui.manhwa.manhwaportal.english")
                            : entry.translationLanguage}
                        </small>
                      )}
                    </td>
                    <td>
                      {(["genres"] as const).map((kind) => {
                        const names = entryTerms(entry, kind);
                        const chips = (values: string[]) => (
                          <div className="classification-terms">
                            {values.map((name) => (
                              <button
                                type="button"
                                className="classification-chip quiet"
                                key={name}
                                aria-pressed={terms[kind].some(
                                  (term) => key(term) === key(name),
                                )}
                                onClick={() => {
                                  const active = terms[kind].some(
                                    (term) => key(term) === key(name),
                                  );
                                  onTerms({
                                    ...terms,
                                    [kind]: active
                                      ? terms[kind].filter(
                                          (term) => key(term) !== key(name),
                                        )
                                      : [...terms[kind], name],
                                  });
                                }}
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        );
                        return (
                          <div
                            key={kind}
                            className="manhwa-choice-terms classification-row is-genre"
                          >
                            {names.length ? (
                              chips(names.slice(0, 3))
                            ) : (
                              <span className="card-footnote">
                                {translate("ui.manhwa.manhwaportal.unknown")}
                              </span>
                            )}
                            {names.length > 3 && (
                              <details>
                                <summary>
                                  {translate("ui.manhwa.manhwaportal.view")}{" "}
                                  {names.length - 3}{" "}
                                  {translate("ui.manhwa.manhwaportal.more")}
                                </summary>
                                {chips(names.slice(3))}
                              </details>
                            )}
                          </div>
                        );
                      })}
                    </td>
                    <td>
                      {entry.adultEdition ? (
                        <span data-tone="adult">R+19</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-state">
          {queue.length
            ? translate(
                "ui.manhwa.manhwaportal.no-to-read-titles-match-these-filters",
              )
            : translate("ui.manhwa.manhwaportal.mark-a-title-as-to-read-to")}
        </p>
      )}
    </section>
  );
}

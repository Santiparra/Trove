import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import * as Novels from "../../bindings/github.com/Santiparra/Trove/internal/desktop/novels";
import type {
  NovelPreview,
  Info,
} from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { Novel } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import {
  Publication,
  type Release,
} from "../../bindings/github.com/Santiparra/Trove/internal/novelcatalog/models";
import type { Book } from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import BookProfile from "../books/BookProfile";
import ClassificationEditor from "../catalog/ClassificationEditor";
import { ExternalRating } from "../books/RatingEditor";
import { errorMessage } from "../books/presentation";
import { novelStatusLabel, printedLabel } from "./presentation";
import VolumeGallery from "./VolumeGallery";

export function publicationFormat(format: string) {
  return (
    (
      { print: "Impreso", digital: "Digital", audio: "Audiolibro" } as Record<
        string,
        string
      >
    )[format] || format
  );
}
export function PublicationSources({
  publication: p,
}: {
  publication: Publication;
}) {
  const { t: translate, language } = useInterfaceLocale();

  return (
    <>
      <p>
        {translate("ui.novels.catalognovel.light-novel-ranobedb-series")}{" "}
        {p.seriesID} {translate("ui.novels.catalognovel.book")} {p.bookID}
        {p.releaseID
          ? ` · Publicación ${p.releaseID}`
          : translate("ui.novels.catalognovel.no-publication-selected")}
      </p>
      <p>
        {translate("ui.novels.catalognovel.original-order")} {p.order}{" "}
        {translate("ui.novels.catalognovel.retrieved")}{" "}
        {new Date(p.fetchedAt).toLocaleString(language)}
      </p>
      {p.releaseTitle && (
        <p>
          {translate("ui.novels.catalognovel.publication-title")}{" "}
          {p.releaseTitle}
        </p>
      )}
      {p.hardcoverCategory && (
        <p>
          {translate("ui.novels.catalognovel.verified-hardcover-category")}{" "}
          {p.hardcoverCategory}
        </p>
      )}
      {p.isbn && <p>ISBN-13: {p.isbn}</p>}
      {Object.entries(p.sources || {}).map(
        ([field, source]) =>
          source && (
            <p key={field}>
              {field}: {source.provider} · {source.entity} {source.id}
            </p>
          ),
      )}
    </>
  );
}

export default function CatalogNovel({
  initial,
  target,
  info,
  localOnly,
  onBack,
  onDone,
  onBusy,
  onSearch,
  onTrackVolume,
  loadingSeries = false,
  browseError = "",
}: {
  initial: NovelPreview;
  target: Novel | null;
  info: Info;
  localOnly: boolean;
  onBack: () => void;
  onDone: (novel: Novel, message: string, number: number) => void;
  onBusy: (value: boolean) => void;
  onSearch: (name: string) => void;
  onTrackVolume?: (novel: Novel, number: number, finish: boolean) => void;
  loadingSeries?: boolean;
  browseError?: string;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();

  const [preview, setPreview] = useState(initial);
  const [number, setNumber] = useState(initial.publication.number || 1);
  const [choices, setChoices] = useState<Release[]>([]);
  const [picking, setPicking] = useState(false);
  const [choicesLoading, setChoicesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [status, setStatus] = useState("to-read");
  const [completed, setCompleted] = useState("0");
  const cache = useRef(new Map<string, { value: NovelPreview; at: number }>());
  const request = useRef(0);
  const series = preview.series;
  const ready =
    !!preview.publication.bookID && preview.publication.number === number;
  const ref = series.books.find((book) => book.number === number);
  const p = ready
    ? preview.publication
    : new Publication({
        number,
        title: ref?.title || "",
        originalTitle: ref?.originalTitle || "",
        label: ref?.label || "",
        coverURL: ref?.coverURL || series.coverURL,
      });
  const local = target || preview.match.novel;
  useEffect(() => {
    if (initial.publication.bookID) {
      const item = { value: initial, at: Date.now() };
      cache.current.set(`${initial.publication.number}:`, item);
      cache.current.set(
        `${initial.publication.number}:${initial.publication.releaseID}`,
        item,
      );
    }
  }, [initial]);
  async function load(selected: number, releaseID: string) {
    if (localOnly || loadingSeries || !preview.token) return;
    const key = `${selected}:${releaseID}`;
    const saved = cache.current.get(key);
    const generation = ++request.current;
    setError("");
    setNumber(selected);
    if (saved && Date.now() - saved.at < 120000) {
      setPreview(saved.value);
      setMetadataLoading(false);
      return;
    }
    setMetadataLoading(true);
    try {
      const value = await Novels.PreviewPublication(
        preview.token,
        selected,
        releaseID,
      );
      if (generation !== request.current) return;
      cache.current.set(key, { value, at: Date.now() });
      cache.current.set(`${selected}:${value.publication.releaseID}`, {
        value,
        at: Date.now(),
      });
      setPreview(value);
    } catch (reason) {
      if (generation === request.current) setError(errorMessage(reason));
    } finally {
      if (generation === request.current) setMetadataLoading(false);
    }
  }
  useEffect(() => {
    if (!loadingSeries && preview.token && !initial.publication.bookID)
      void load(number, initial.publication.releaseID || "");
    return () => {
      request.current++;
    };
  }, [initial.token, loadingSeries, localOnly]);
  useEffect(() => {
    let active = true;
    setChoices([]);
    setChoicesLoading(false);
    if (!picking || localOnly || loadingSeries || !preview.token) return;
    setChoicesLoading(true);
    Novels.CatalogReleases(preview.token, number)
      .then((items) => {
        if (active) setChoices(items);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setChoicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [picking, number, localOnly, loadingSeries]);
  async function action(operation: () => PromiseLike<void>) {
    if (busy) return;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await operation();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  function add(selected: string) {
    if (!ready) return;
    setStatus(selected);
    void action(async () => {
      const match = await Novels.AddCatalog(
        preview.token,
        selected,
        completed === "" ? null : Number(completed),
      );
      if (match.kind === "review") setPreview({ ...preview, match });
      else if (match.novel)
        onDone(
          match.novel,
          match.message,
          target ? number : (match.novel.completed || 0) > 0 ? 0 : number,
        );
    });
  }
  const book: Book = {
    id: "",
    medium: "light-novels",
    title: series.title,
    authors: series.authors.map((author) => author.name),
    series: null,
    edition: {
      id: "",
      language: ready ? p.language : "",
      format: ready ? p.format : "",
      identifier: "",
      identifiers: [],
      catalog: null,
      owned: false,
    },
    cycle: { id: "", status: "to-read", startedOn: "", finishedOn: "" },
    notes: "",
    favorite: false,
    addedOn: "",
  };
  const gallery = new Novel({
    id: local?.id || "",
    title: series.title,
    catalog: series,
    volumes: local?.volumes || [],
    completed: local?.completed ?? 0,
    status: local?.status || "to-read",
  });
  const label =
    p.label || printedLabel(p.title, p.originalTitle) || `Lectura #${number}`;
  return (
    <BookProfile
      profileTabs={{ key: series.id, panels: [] }}
      classification={
        <div className="profile-classification-grid">
          <ClassificationEditor
            compact
            title={translate("ui.novels.catalognovel.novel-classification")}
            effective={series.classification}
          />
          {ready && (
            <ClassificationEditor
              compact
              title={translate(
                "ui.novels.catalognovel.classification-for-volume",
                label,
              )}
              effective={p.classification}
            />
          )}
        </div>
      }
      metadataLast
      beforeBody={
        ready &&
        !!p.warnings.length && (
          <ul className="catalog-warnings">
            {p.warnings.map((warning, i) => (
              <li key={i}>{displayBackend(warning)}</li>
            ))}
          </ul>
        )
      }
      compactManagement
      ratingBadge={
        !loadingSeries ? (
          <div className="profile-rating-stack">
            <ExternalRating
              rating={series.rating}
              provider="RanobeDB · novela"
            />
            {ready && (
              <ExternalRating
                secondary
                caption={`Vol. ${label}`}
                rating={p.rating}
                provider={translate(
                  "ui.novels.catalognovel.ranobedb-volume",
                  label,
                )}
              />
            )}
          </div>
        ) : null
      }
      book={book}
      ariaLabel={translate("ui.novels.catalognovel.catalog-novel-details")}
      subtitle={`${loadingSeries ? translate("ui.novels.catalognovel.looking-up-novel") : translate("ui.novels.catalognovel.light-novel")} · ${translate("novel.volumeNumber", label)}${p.title ? ` · ${p.title}` : ""}`}
      description={ready ? p.description || series.description : undefined}
      coverURL={p.coverURL}
      editionInfo={ready ? p : undefined}
      formatLabel={
        p.releaseFormat === "print" && p.format === "other"
          ? translate("ui.novels.catalognovel.print")
          : undefined
      }
      sourceDetails={ready ? <PublicationSources publication={p} /> : undefined}
      loading={
        loadingSeries || metadataLoading || (!ready && !error && !browseError)
      }
      busy={busy}
      onBack={onBack}
      onSearch={onSearch}
      management={
        <>
          <section
            className="management-group"
            aria-label={translate("ui.novels.catalognovel.library-management")}
          >
            <h3>{translate("ui.novels.catalognovel.your-library")}</h3>
            {local ? (
              <>
                <p className="local-match">
                  {target
                    ? translate("ui.novels.catalognovel.link-to")
                    : translate("ui.novels.catalognovel.local-match")}
                  : <strong>{local.title}</strong>
                </p>
                {preview.match.message && (
                  <p className="management-hint">
                    {displayBackend(preview.match.message)}
                  </p>
                )}
                {(!preview.match.novel ||
                  preview.match.novel.id === local.id ||
                  preview.match.kind !== "existing") && (
                  <button
                    className="primary"
                    disabled={
                      busy || !ready || metadataLoading || loadingSeries
                    }
                    onClick={() =>
                      void action(async () =>
                        onDone(
                          await Novels.LinkCatalog(local.id, preview.token),
                          translate(
                            "ui.novels.catalognovel.publication-linked-without-changing-your-progress",
                          ),
                          number,
                        ),
                      )
                    }
                  >
                    {translate("ui.novels.catalognovel.link-publication")}
                  </button>
                )}
                {preview.match.novel && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => onDone(preview.match.novel!, "", number)}
                  >
                    {translate("ui.novels.catalognovel.open-existing-entry")}
                  </button>
                )}
                {onTrackVolume &&
                  ready &&
                  !localOnly &&
                  !local.activeRunID &&
                  !local.activeVolumeID &&
                  local.status !== "read" &&
                  local.status !== "reading" &&
                  number > (local.completed ?? 0) &&
                  (local.total == null || number <= local.total) &&
                  !local.volumes.some((v) => v.number === number) && (
                    <>
                      <button
                        className="secondary"
                        disabled={busy || metadataLoading}
                        onClick={() => onTrackVolume(local, number, false)}
                      >
                        {translate("ui.novels.novelworkspace.start-volume")}{" "}
                        {number}
                      </button>
                      <button
                        className="secondary"
                        disabled={busy || metadataLoading}
                        onClick={() => onTrackVolume(local, number, true)}
                      >
                        {translate("ui.novels.novelworkspace.volume-finished")}{" "}
                        · {number}
                      </button>
                    </>
                  )}
              </>
            ) : (
              <>
                <div className="add-status">
                  <button
                    className="primary"
                    disabled={
                      busy || !ready || metadataLoading || loadingSeries
                    }
                    onClick={() => add(status)}
                  >
                    {translate("ui.novels.catalognovel.add")}{" "}
                    {
                      info.statuses.find((option) => option.value === status)
                        ?.label
                    }
                  </button>
                  <select
                    aria-label={translate(
                      "ui.novels.catalognovel.status-when-adding-the-novel",
                    )}
                    disabled={
                      busy || !ready || metadataLoading || loadingSeries
                    }
                    value={status}
                    onChange={(event) => add(event.target.value)}
                  >
                    {info.statuses.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.value === "read"
                          ? translate("ui.novels.catalognovel.read")
                          : novelStatusLabel(
                              language,
                              option.value,
                              option.label,
                            )}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="catalog-series">
                  {translate("ui.novels.catalognovel.completed-volumes")}
                  <input
                    aria-label={translate(
                      "ui.novels.catalognovel.completed-volumes-when-adding",
                    )}
                    type="number"
                    min={0}
                    max={10000}
                    step={1}
                    placeholder={translate("ui.novels.catalognovel.unknown")}
                    value={completed}
                    disabled={busy || loadingSeries}
                    onChange={(event) => setCompleted(event.target.value)}
                  />
                </label>
                <small className="management-hint">
                  {translate(
                    "ui.novels.catalognovel.the-catalog-does-not-set-your-total",
                  )}
                </small>
              </>
            )}
          </section>
          <section
            className="management-group"
            aria-label={translate("ui.novels.catalognovel.volume-publication")}
          >
            <h3>
              {translate("ui.novels.catalognovel.volume-and-publication")}
            </h3>
            <strong className="management-hint">
              {ready
                ? p.releaseID
                  ? `${p.language} · ${publicationFormat(p.releaseFormat)}`
                  : translate(
                      "ui.novels.catalognovel.no-verified-preferred-publication",
                    )
                : translate("ui.novels.catalognovel.looking-up-publication")}
            </strong>
            <button
              className="secondary"
              disabled={busy || localOnly || loadingSeries || !preview.token}
              onClick={() => setPicking((value) => !value)}
            >
              {translate("ui.novels.catalognovel.choose-volume-or-publication")}
            </button>
          </section>
          {(error || browseError) && (
            <p className="error-banner" role="alert">
              {browseError || error}
            </p>
          )}
        </>
      }
    >
      {picking && (
        <section
          className="edition-picker"
          aria-label={translate("ui.novels.catalognovel.novel-publications")}
        >
          <div className="card-heading">
            <h2>
              {translate("ui.novels.catalognovel.volume-and-publication")}
            </h2>
            <button
              className="quiet"
              disabled={busy}
              onClick={() => setPicking(false)}
            >
              {translate("ui.novels.catalognovel.close-publications")}
            </button>
          </div>
          <label className="catalog-series">
            {translate("ui.novels.catalognovel.reading-order")}
            <select
              aria-label={translate("ui.novels.catalognovel.catalog-volume")}
              value={number}
              disabled={busy || localOnly}
              onChange={(event) => void load(Number(event.target.value), "")}
            >
              {series.books.map((book) => (
                <option key={book.id} value={book.number}>
                  {book.label ||
                    printedLabel(book.title, book.originalTitle) ||
                    `Lectura #${book.number}`}{" "}
                  · {book.title || book.originalTitle}
                </option>
              ))}
            </select>
          </label>
          {choicesLoading && (
            <p role="status">
              {translate("ui.novels.catalognovel.looking-up-publications")}
            </p>
          )}
          <div className="edition-grid">
            {choices.map((release) => (
              <button
                className="edition-choice"
                key={release.id}
                disabled={busy || localOnly}
                onClick={() => {
                  void load(number, release.id);
                  setPicking(false);
                }}
              >
                <strong>{release.title}</strong>
                <span>
                  {release.language} · {publicationFormat(release.format)} ·{" "}
                  {release.publishedOn ||
                    translate("ui.novels.catalognovel.unknown-date")}
                </span>
                <span>
                  {release.isbn
                    ? `ISBN ${release.isbn}`
                    : translate("ui.novels.catalognovel.no-isbn")}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <section
        className="novel-volumes"
        aria-label={translate("ui.novels.catalognovel.novel-volumes")}
      >
        <div className="card-heading">
          <h2>{translate("ui.novels.catalognovel.volumes")}</h2>
          <span className="management-hint">
            {series.books.length
              ? translate("novel.catalogAvailable", series.books.length)
              : translate("ui.novels.catalognovel.looking-up-volumes")}
          </span>
        </div>
        {loadingSeries ? (
          <div
            className="gallery-loading-skeleton"
            role="status"
            aria-label={translate("ui.novels.catalognovel.loading-volumes")}
          >
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        ) : (
          <VolumeGallery
            novel={gallery}
            selected={number}
            busy={busy || localOnly}
            next={local?.completed != null ? local.completed + 1 : number}
            onVolume={(selected) => {
              setPicking(false);
              if (local?.volumes.some((volume) => volume.number === selected)) {
                request.current++;
                onDone(local, "", selected);
                return;
              }
              void load(selected, "");
            }}
          />
        )}
      </section>
    </BookProfile>
  );
}

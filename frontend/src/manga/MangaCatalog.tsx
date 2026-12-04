import { useState } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manga";
import type { MangaCatalogPreview } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import type {
  Candidate,
  Snapshot,
} from "../../bindings/github.com/Santiparra/Trove/internal/manga/models";
import CatalogImage from "../catalog/CatalogImage";
import { useInterfaceLocale } from "../i18n/LanguageProvider";

export const providerName = (provider: string) =>
  provider === "mangadex" ? "MangaDex" : "MangaUpdates";

export function CatalogDetails({ snapshot }: { snapshot: Snapshot }) {
  const { t, language } = useInterfaceLocale();
  return (
    <div className="manga-catalog-detail">
      <div className="manga-catalog-cover">
        <CatalogImage
          url={snapshot.coverURL}
          fallback={<span aria-hidden="true">▤</span>}
        />
      </div>
      <div>
        <strong>{snapshot.title}</strong>
        <p>
          {[
            ...(snapshot.authors ?? []),
            ...(snapshot.artists ?? []),
            snapshot.year,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {snapshot.publicationStatus && (
          <p>
            {t(
              snapshot.publicationStatus === "ongoing"
                ? "manhwa.publication.ongoing"
                : snapshot.publicationStatus === "completed"
                  ? "manhwa.publication.completed"
                  : snapshot.publicationStatus === "hiatus"
                    ? "manhwa.publication.hiatus"
                    : "manhwa.publication.cancelled",
            )}
          </p>
        )}
        {snapshot.rating != null && (
          <p>
            {t("manga.communityRating")}:{" "}
            {new Intl.NumberFormat(language, {
              maximumFractionDigits: 2,
            }).format(snapshot.rating)}
            /10
          </p>
        )}
        <small>{providerName(snapshot.provider)}</small>
        {snapshot.synopsis && (
          <p className="manga-notes">{snapshot.synopsis}</p>
        )}
      </div>
    </div>
  );
}

export default function MangaCatalog({
  query,
  linking,
  busy,
  onConfirm,
  onClose,
  run,
}: {
  query: string;
  linking: boolean;
  busy: boolean;
  onConfirm: (token: string) => void;
  onClose: () => void;
  run: <T>(
    work: () => PromiseLike<T>,
    success: (result: T) => void,
  ) => Promise<boolean>;
}) {
  const { t } = useInterfaceLocale();
  const [search, setSearch] = useState(query);
  const [results, setResults] = useState<Candidate[]>();
  const [preview, setPreview] = useState<MangaCatalogPreview>();
  return (
    <section
      className="portal-card manga-catalog"
      aria-label={t("manga.catalog")}
    >
      <h2>{t("manga.catalog")}</h2>
      <form
        className="manga-actions"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || search.trim().length < 2) return;
          setPreview(undefined);
          setResults(undefined);
          void run(() => API.SearchCatalog(search.trim()), setResults);
        }}
      >
        <label>
          {t("manga.search")}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            disabled={busy}
          />
        </label>
        <button
          type="submit"
          className="primary"
          disabled={busy || search.trim().length < 2}
        >
          {t("manga.searchCatalog")}
        </button>
        <button
          type="button"
          className="quiet"
          disabled={busy}
          onClick={onClose}
        >
          {t("storygraph.cancelPreview")}
        </button>
      </form>
      {busy && <p role="status">{t("manga.loading")}</p>}
      {results?.length === 0 && <p>{t("manga.noResults")}</p>}
      {!!results?.length && (
        <ul>
          {results.map((c) => (
            <li key={`${c.provider}:${c.id}`}>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => {
                  setPreview(undefined);
                  void run(() => API.PreviewCatalog(c), setPreview);
                }}
              >
                {c.title} · {providerName(c.provider)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {preview && (
        <div className="manga-catalog-preview">
          <CatalogDetails snapshot={preview.snapshot} />
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => onConfirm(preview.token)}
          >
            {t(linking ? "manga.linkCatalog" : "manga.add")}
          </button>
        </div>
      )}
    </section>
  );
}

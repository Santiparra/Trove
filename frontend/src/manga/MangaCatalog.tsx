import { Browser } from "@wailsio/runtime";
import type { Snapshot } from "../../bindings/github.com/Santiparra/Trove/internal/manga/models";
import DescriptionText from "../components/DescriptionText";
import { useInterfaceLocale } from "../i18n/LanguageProvider";
import { Cover, publicationKey } from "../manhwa/ManhwaPortal";

const providerName = (provider: string) =>
  provider === "mangadex" ? "MangaDex" : "MangaUpdates";

export function MangaCover({ title, url }: { title: string; url?: string }) {
  return <Cover entry={{ title, catalog: url ? { coverURL: url } : null }} />;
}

export function MangaTerms({
  genres,
  tags,
}: {
  genres?: string[];
  tags?: string[];
}) {
  const { t } = useInterfaceLocale();
  return (
    <>
      {(
        [
          ["genres", genres],
          ["tags", tags],
        ] as const
      ).map(([kind, values]) =>
        values?.length ? (
          <div
            className={`classification-row manhwa-profile-terms is-${kind === "genres" ? "genre" : "tag"}`}
            key={kind}
          >
            <strong>
              {t(
                kind === "genres"
                  ? "ui.manhwa.manhwaworkspace.genres"
                  : "ui.manhwa.manhwaworkspace.tags",
              )}
            </strong>
            <div className="classification-terms">
              {values.map((term) => (
                <span className="classification-chip" key={term}>
                  {term}
                </span>
              ))}
            </div>
          </div>
        ) : null,
      )}
    </>
  );
}

export function CatalogDetails({
  snapshot,
  source = false,
  synopsis,
  publicationStatus,
}: {
  snapshot: Snapshot;
  source?: boolean;
  synopsis?: string;
  publicationStatus?: string;
}) {
  const { t } = useInterfaceLocale();
  const state = publicationKey(publicationStatus || snapshot.publicationStatus);
  const description = synopsis || snapshot.synopsis;
  const [dex, updates] = [
    snapshot.provider === "mangadex" && /^[0-9a-f-]{36}$/.test(snapshot.id),
    snapshot.provider === "mangaupdates" && /^\d+$/.test(snapshot.id),
  ];
  const link = dex
    ? `https://mangadex.org/title/${snapshot.id}`
    : updates
      ? `https://www.mangaupdates.com/series/${Number.isSafeInteger(Number(snapshot.id)) ? Number(snapshot.id).toString(36) : BigInt(snapshot.id).toString(36)}`
      : "";
  return (
    <>
      <dl className="profile-facts">
        {snapshot.year && (
          <div>
            <dt>{t("ui.manhwa.manhwaportal.year")}</dt>
            <dd>{snapshot.year}</dd>
          </div>
        )}
        {state && (
          <div>
            <dt>{t("ui.manhwa.manhwaworkspace.publication")}</dt>
            <dd>{t(state)}</dd>
          </div>
        )}
        {!!snapshot.alternativeTitles?.length && (
          <div>
            <dt>{t("ui.manhwa.manhwaworkspace.alternate-titles")}</dt>
            <dd>{snapshot.alternativeTitles.join(" · ")}</dd>
          </div>
        )}
      </dl>
      {!source && description && (
        <DescriptionText text={description} showSourceActions={false} />
      )}
      {source &&
        (link ? (
          <button
            type="button"
            className="quiet"
            onClick={() => void Browser.OpenURL(link)}
          >
            {providerName(snapshot.provider)} ↗
          </button>
        ) : (
          <p>{providerName(snapshot.provider)}</p>
        ))}
    </>
  );
}

export function MangaCommunityRating({
  snapshot,
}: {
  snapshot?: Snapshot | null;
}) {
  const { t, language } = useInterfaceLocale();
  if (snapshot?.rating == null) return null;
  return (
    <div
      className="external-rating is-badge manga-rating-badge"
      aria-label={t("manga.communityRating")}
    >
      <small>{t("manga.communityRating")}</small>
      <strong>
        ★{" "}
        {new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(
          snapshot.rating,
        )}
        /10
      </strong>
      <small>
        {providerName(snapshot.provider)}
        {snapshot.votes
          ? ` · ${new Intl.NumberFormat(language).format(snapshot.votes)} ${t(snapshot.votes === 1 ? "rating.vote" : "rating.votes")}`
          : ""}
      </small>
    </div>
  );
}

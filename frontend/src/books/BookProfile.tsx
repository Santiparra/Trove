import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import type { ReactNode } from "react";
import type {
  Book,
  Series,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Snapshot } from "../../bindings/github.com/Santiparra/Trove/internal/catalog/models";
import CatalogImage from "../catalog/CatalogImage";
import Icon from "../components/Icon";
import { seriesLabel } from "./presentation";
import DescriptionText from "../components/DescriptionText";
import { ExternalRating } from "./RatingEditor";
import ClassificationEditor from "../catalog/ClassificationEditor";
import ProfileTabs, { type ProfileTab } from "../components/ProfileTabs";

export default function BookProfile({
  book = null,
  snapshot = book?.edition.catalog,
  busy,
  onBack,
  onSeries,
  onSearch,
  management,
  children,
  ariaLabel,
  subtitle,
  description,
  coverURL,
  editionInfo,
  sourceDetails,
  formatLabel,
  loading = false,
  sourcesBeforeChildren = false,
  metadataActions,
  compactManagement = false,
  ratingBadge,
  subtitleDetails,
  beforeBody,
  metadataLast = false,
  classification,
  profileTabs,
}: {
  book?: Book | null;
  snapshot?: Snapshot | null;
  busy: boolean;
  onBack: () => void;
  onSeries?: (series: Series) => void;
  onSearch: (query: string) => void;
  management: ReactNode;
  children?: ReactNode;
  ariaLabel?: string;
  subtitle?: string;
  description?: string;
  coverURL?: string;
  editionInfo?: {
    publisher: string;
    publishedOn: string;
    pages: number | null;
  };
  sourceDetails?: ReactNode;
  formatLabel?: string;
  loading?: boolean;
  sourcesBeforeChildren?: boolean;
  metadataActions?: ReactNode;
  compactManagement?: boolean;
  ratingBadge?: ReactNode;
  subtitleDetails?: ReactNode;
  beforeBody?: ReactNode;
  metadataLast?: boolean;
  classification?: ReactNode;
  profileTabs?: { key: string; after?: ReactNode; panels: ProfileTab[] };
}) {
  const { t: translate, language } = useInterfaceLocale();

  const title =
    book?.title ||
    snapshot?.edition.title ||
    translate("ui.books.bookprofile.book");
  const authors = book?.authors || snapshot?.work.authors || [];
  const identifiers = book?.edition.identifiers || snapshot?.identifiers || [];
  const synopsis = description ?? snapshot?.description;
  const facts = editionInfo ?? snapshot?.edition;
  const displayFormat =
    formatLabel ||
    (
      {
        paperback: translate("ui.books.bookprofile.paperback"),
        hardcover: translate("ui.books.bookprofile.hardcover"),
        digital: "Digital",
        audio: "Audio",
        other: translate("ui.books.bookprofile.other"),
      } as Record<string, string>
    )[book?.edition.format || snapshot?.edition.format || ""] ||
    book?.edition.format ||
    snapshot?.edition.format;
  const classificationPanel =
    classification === undefined && snapshot?.work.classification ? (
      <ClassificationEditor
        compact={!compactManagement}
        title={translate("ui.books.bookprofile.genres-and-tags")}
        effective={snapshot.work.classification}
      />
    ) : (
      classification
    );
  const sources = (
    <details className="profile-identifiers">
      <summary>
        {translate("ui.books.bookprofile.identifiers-and-sources")}
      </summary>
      {book?.edition.identifier && (
        <p>
          {translate("ui.books.bookprofile.isbn-local-id")}{" "}
          {book.edition.identifier}
        </p>
      )}
      <div className="catalog-identifiers">
        {identifiers.map((id) => (
          <span key={`${id.scheme}:${id.value}`}>
            {id.scheme}: {id.value}
            {id.derived ? " (equivalente)" : ""}
          </span>
        ))}
      </div>
      {snapshot && (
        <>
          <p>
            {snapshot.provider} {translate("ui.books.bookprofile.work")}{" "}
            {snapshot.work.id} {translate("ui.books.bookprofile.edition")}{" "}
            {snapshot.edition.id} ·{" "}
            {new Date(snapshot.fetchedAt).toLocaleString(language)}
          </p>
          {Object.entries(snapshot.sources || {}).map(([field, source]) => (
            <p key={field}>
              {field}: {source?.provider} · {source?.entity} {source?.id}
            </p>
          ))}
        </>
      )}
      {sourceDetails}
    </details>
  );
  const heading = (
    <>
      <h1>{title}</h1>
      {subtitle && <p className="novel-subtitle">{subtitle}</p>}
    </>
  );
  return (
    <section
      className={`book-page unified-book-page ${compactManagement ? "compact-management" : "reading-book-profile"} ${profileTabs ? "tabbed-novel-profile" : ""}`}
      aria-label={
        ariaLabel ||
        (book?.medium === "light-novels"
          ? translate("ui.books.bookprofile.volume-details")
          : translate("ui.books.bookprofile.book-details"))
      }
    >
      <button className="back-link" onClick={onBack} disabled={busy}>
        <Icon name="arrow" size={17} /> {translate("ui.books.bookprofile.back")}
      </button>
      {profileTabs && (
        <header className="novel-profile-heading">
          <div className="novel-profile-title">{heading}</div>
          {ratingBadge}
        </header>
      )}
      <div className="book-profile-grid">
        <div className="profile-cover">
          <CatalogImage
            url={coverURL ?? snapshot?.coverURL ?? ""}
            fallback={
              <div className="cover-placeholder" aria-hidden="true">
                <Icon name="books" size={44} />
                <span className="cover-title">{title}</span>
                <span className="cover-caption">
                  {translate("ui.books.bookprofile.no-cover")}
                </span>
              </div>
            }
          />
        </div>
        <div className="profile-info">
          {(() => {
            const overview = (
              <>
                {book?.series ? (
                  <button
                    className="series-title"
                    disabled={busy}
                    onClick={() => onSeries?.(book.series!)}
                  >
                    {seriesLabel(book)}
                  </button>
                ) : (
                  !!snapshot?.work.series?.length && (
                    <p className="profile-series">
                      {snapshot.work.series.map((item, index) => (
                        <span key={item.id}>
                          {index > 0 && " · "}
                          <button
                            className="series-title"
                            disabled={busy}
                            onClick={() => onSearch(item.name)}
                          >
                            {item.name}
                            {item.position != null
                              ? ` · #${item.position}`
                              : ""}
                          </button>
                        </span>
                      ))}
                    </p>
                  )
                )}
                <div className="profile-heading-row">
                  <div className="profile-heading-copy">
                    {!compactManagement ? (
                      <div className="book-title-line">
                        <div>{heading}</div>
                        {ratingBadge === undefined
                          ? snapshot && (
                              <ExternalRating
                                rating={snapshot.work.rating}
                                provider="Hardcover · obra"
                              />
                            )
                          : ratingBadge}
                      </div>
                    ) : (
                      !profileTabs && heading
                    )}
                    {subtitleDetails}
                    <p className="hero-author">
                      {authors.length
                        ? authors.map((author, index) => (
                            <span key={`${author}:${index}`}>
                              {index > 0 && " · "}
                              <button
                                className="author-link"
                                disabled={busy}
                                onClick={() => onSearch(author)}
                              >
                                {author}
                              </button>
                            </span>
                          ))
                        : translate("ui.books.bookprofile.unknown-author")}
                    </p>
                    <dl className="profile-facts">
                      {(book?.edition.language ||
                        snapshot?.edition.language) && (
                        <div className="profile-fact">
                          <dt>{translate("ui.books.bookprofile.language")}</dt>
                          <dd>
                            {book?.edition.language ||
                              snapshot?.edition.language}
                          </dd>
                        </div>
                      )}
                      {(book?.edition.format || snapshot?.edition.format) && (
                        <div className="profile-fact">
                          <dt>{translate("ui.books.bookprofile.format")}</dt>
                          <dd>{displayFormat}</dd>
                        </div>
                      )}
                      {facts?.publisher && (
                        <div className="profile-fact">
                          <dt>{translate("ui.books.bookprofile.publisher")}</dt>
                          <dd>{facts.publisher}</dd>
                        </div>
                      )}
                      {facts?.pages != null && (
                        <div className="profile-fact">
                          <dt>{translate("ui.books.bookprofile.pages")}</dt>
                          <dd>{facts.pages}</dd>
                        </div>
                      )}
                      {facts?.publishedOn && (
                        <div className="profile-fact">
                          <dt>
                            {translate("ui.books.bookprofile.publication")}
                          </dt>
                          <dd>{facts.publishedOn}</dd>
                        </div>
                      )}
                    </dl>
                    {(!compactManagement || profileTabs) && classificationPanel}
                    {loading && (
                      <div
                        className="profile-loading-skeleton"
                        role="status"
                        aria-label={translate(
                          "ui.books.bookprofile.loading-volume-information",
                        )}
                        aria-busy="true"
                      >
                        <span />
                        <span />
                        <span />
                        <span />
                        <span />
                      </div>
                    )}
                    {synopsis && (
                      <DescriptionText
                        text={synopsis}
                        lines={profileTabs ? 4 : 7}
                      />
                    )}
                  </div>
                  {compactManagement && !profileTabs && (
                    <div className="profile-rating-column">
                      {ratingBadge === undefined
                        ? snapshot && (
                            <ExternalRating
                              rating={snapshot.work.rating}
                              provider="Hardcover · obra"
                            />
                          )
                        : ratingBadge}
                    </div>
                  )}
                </div>
              </>
            );
            return profileTabs ? (
              <ProfileTabs
                key={profileTabs.key}
                tabs={[
                  {
                    label: translate("ui.books.bookprofile.overview"),
                    content: overview,
                  },
                  ...profileTabs.panels,
                  {
                    label: translate(
                      "ui.books.bookprofile.catalog-and-sources",
                    ),
                    content: (
                      <>
                        {metadataActions}
                        {sources}
                      </>
                    ),
                  },
                ]}
              />
            ) : (
              overview
            );
          })()}
        </div>
        <aside
          className="profile-management"
          aria-label={translate("ui.books.bookprofile.book-management")}
        >
          {management}
        </aside>
      </div>
      {!profileTabs && compactManagement && classificationPanel}
      {beforeBody}
      {profileTabs ? (
        (profileTabs.after ?? children)
      ) : (
        <>
          {!metadataLast && metadataActions}
          {(metadataLast || !sourcesBeforeChildren) && children}
          {metadataLast && metadataActions}
          {sources}
          {!metadataLast && sourcesBeforeChildren && children}
        </>
      )}
    </section>
  );
}

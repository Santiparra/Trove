import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import type { Dashboard } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import type { Info } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import CatalogImage from "../catalog/CatalogImage";
import Icon from "../components/Icon";
import { novelColors } from "./presentation";
import NovelAnnual from "./NovelAnnual";
import "../books/book-portal.css";

export function NovelCover({
  url,
  label,
  lazy = false,
}: {
  url: string;
  label: string;
  lazy?: boolean;
}) {
  return (
    <CatalogImage
      url={url}
      lazy={lazy}
      fallback={
        <div className="cover-placeholder" aria-hidden="true">
          <Icon name="books" size={24} />
          <span className="cover-title">{label}</span>
        </div>
      }
    />
  );
}
export default function NovelPortal({
  dashboard: d,
  info,
  busy,
  onList,
  onNovel,
}: {
  dashboard: Dashboard;
  info: Info;
  busy: boolean;
  onList: (status: string) => void;
  onNovel: (id: string, number?: number) => void;
}) {
  const { t: translate } = useInterfaceLocale();
  const counts = info.statuses.flatMap(({ value }) =>
    d.counts.filter(({ status }) => status === value),
  );

  return (
    <div
      className="novel-portal novel-portal-annual-layout"
      role="region"
      aria-label={translate("ui.novels.novelportal.novel-overview")}
    >
      <section className="portal-card novel-library-summary">
        <div className="card-heading">
          <h2>{translate("ui.novels.novelportal.your-library")}</h2>
          <strong className="novel-library-total">
            {d.total}
            <small className="sr-only">
              {" "}
              {translate("ui.novels.novelportal.novels")}
            </small>
          </strong>
        </div>
        <div className="novel-state-counts">
          {counts.map((count) => (
            <button
              key={count.status}
              disabled={busy}
              onClick={() => onList(count.status)}
            >
              <span
                className="volume-state-dot"
                style={{ background: novelColors[count.status] }}
              />
              <span>
                {
                  info.statuses.find((status) => status.value === count.status)
                    ?.label
                }
              </span>
              <strong>{count.count}</strong>
            </button>
          ))}
        </div>
        <div
          className="novel-distribution"
          aria-label={translate("ui.novels.novelportal.status-breakdown")}
        >
          {counts
            .filter((count) => count.count > 0)
            .map((count) => {
              const label =
                info.statuses.find((status) => status.value === count.status)
                  ?.label || count.status;
              const percent = d.total ? (count.count * 100) / d.total : 0;
              return (
                <button
                  key={count.status}
                  disabled={busy}
                  style={{
                    background: novelColors[count.status],
                    flex: count.count,
                  }}
                  title={translate(
                    "novel.statusDistribution",
                    label,
                    count.count,
                    percent.toFixed(1),
                  )}
                  aria-label={translate(
                    "novel.statusDistribution",
                    label,
                    count.count,
                    percent.toFixed(1),
                  )}
                  onClick={() => onList(count.status)}
                />
              );
            })}
        </div>
        <button
          className="novel-library-all"
          disabled={busy}
          onClick={() => onList("")}
        >
          <Icon name="books" size={17} />
          <span>{translate("ui.novels.novelportal.view-all-novels")}</span>
          <Icon name="chevron" size={15} />
        </button>
      </section>
      <NovelAnnual years={d.annual ?? []} busy={busy} onNovel={onNovel} />
      <div className="novel-portal-shelves">
        <section
          className="portal-card novel-cover-shelf"
          aria-label={translate("ui.novels.novelportal.currently-reading")}
        >
          <div className="card-heading">
            <h2>{translate("ui.novels.novelportal.currently-reading")}</h2>
            <button
              className="text-action"
              disabled={busy}
              onClick={() => onList("reading")}
            >
              {translate("ui.novels.novelportal.view-current-reads")}{" "}
              <Icon name="chevron" size={13} />
            </button>
          </div>
          {!d.reading.length && (
            <p className="management-hint">
              {translate("ui.novels.novelportal.no-novels-in-progress")}
            </p>
          )}
          <div className="novel-cover-row">
            {d.reading.slice(0, 5).map((n) => (
              <button
                key={n.id}
                disabled={busy}
                aria-label={translate(
                  "ui.novels.novelportal.open-novel",
                  n.title,
                )}
                title={
                  n.number
                    ? `${n.title} · ${translate("novel.volumeNumber", n.label)}`
                    : n.title
                }
                onClick={() => onNovel(n.id, n.number || undefined)}
              >
                <NovelCover url={n.coverURL} label={n.title} />
              </button>
            ))}
          </div>
        </section>
        <section className="portal-card novel-cover-shelf">
          <div className="card-heading">
            <h2>{translate("ui.novels.novelportal.up-next")}</h2>
            <button
              className="text-action"
              disabled={busy}
              onClick={() => onList("up-next")}
            >
              {translate("ui.novels.novelportal.view-up-next")}{" "}
              <Icon name="chevron" size={13} />
            </button>
          </div>
          <div className="novel-cover-row">
            {d.upNext.map((n) => (
              <button
                key={n.id}
                disabled={busy}
                title={`${n.title} · ${n.number ? translate("novel.volumeNumber", n.label) : translate("ui.novels.novelportal.unknown-progress")}`}
                aria-label={translate("novel.openNext", n.title)}
                onClick={() => onNovel(n.id, n.number || undefined)}
              >
                <NovelCover url={n.coverURL} label={n.title} />
              </button>
            ))}
          </div>
          {!d.upNext.length && (
            <p className="management-hint">
              {translate(
                "ui.novels.novelportal.your-next-read-will-appear-here",
              )}
            </p>
          )}
        </section>
        <section className="portal-card novel-cover-shelf">
          <div className="card-heading">
            <h2>{translate("ui.novels.novelportal.recently-read-volumes")}</h2>
            <button
              className="text-action"
              disabled={busy}
              onClick={() => onList("read")}
            >
              {translate("ui.novels.novelportal.view-read-novels")}{" "}
              <Icon name="chevron" size={13} />
            </button>
          </div>
          <div className="novel-cover-row">
            {d.recent.map((v) => (
              <button
                key={`${v.novelID}:${v.number}`}
                disabled={busy}
                title={`${v.novelTitle} · ${translate("novel.volumeNumber", v.label)} · ${v.finishedOn}`}
                aria-label={translate(
                  "novel.openRecentVolume",
                  v.novelTitle,
                  v.label,
                )}
                onClick={() => onNovel(v.novelID, v.number)}
              >
                <NovelCover url={v.coverURL} label={v.label} />
              </button>
            ))}
          </div>
          {!d.recent.length && (
            <p className="management-hint">
              {translate(
                "ui.novels.novelportal.completions-with-known-dates-will-appear-here",
              )}
            </p>
          )}
        </section>
      </div>
      <section
        className="portal-card book-favorites"
        aria-label={translate("ui.novels.novelportal.all-time-favorites")}
      >
        <div className="card-heading">
          <h2>{translate("ui.novels.novelportal.all-time-favorites")}</h2>
          <span>{d.favorites?.length ?? 0}</span>
        </div>
        {d.favorites?.length ? (
          <div className="book-favorite-covers">
            {d.favorites.map((n) => (
              <button
                key={n.id}
                type="button"
                className="cover-button book-favorite-cover"
                aria-label={translate(
                  "ui.novels.novelportal.open-favorite",
                  n.title,
                )}
                title={n.title}
                disabled={busy}
                onClick={() => onNovel(n.id)}
              >
                <NovelCover url={n.coverURL} label={n.title} lazy />
              </button>
            ))}
          </div>
        ) : (
          <p className="card-footnote">
            {translate("ui.novels.novelportal.mark-a-novel-as-a-favorite-to")}
          </p>
        )}
      </section>
    </div>
  );
}

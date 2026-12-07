import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import type { Novel } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import { novelColors, volumeLabel } from "./presentation";
import { NovelCover } from "./NovelPortal";

export default function VolumeGallery({
  novel: n,
  busy,
  next,
  selected,
  onVolume,
}: {
  novel: Novel;
  busy: boolean;
  next: number;
  selected: number;
  onVolume: (number: number) => void;
}) {
  const { t: translate } = useInterfaceLocale();

  const numbers = [
    ...new Set([
      ...n.volumes.map((v) => v.number),
      ...(n.catalog?.books.map((b) => b.number) || []),
    ]),
  ].sort((a, b) => a - b);
  return (
    <div
      className="volume-cover-gallery"
      aria-label={translate("ui.novels.volumegallery.available-volumes")}
    >
      {numbers.map((number) => {
        const v = n.volumes.find((v) => v.number === number);
        const ref = n.catalog?.books.find((b) => b.number === number);
        const label = volumeLabel(n, number);
        const title =
          v?.title ||
          v?.catalog?.title ||
          ref?.title ||
          translate("novel.volumeNumber", label);
        const state = v?.cycle.status || "unregistered";
        const run = n.readings?.find((r) => r.id === n.activeRunID);
        const pending =
          number === next &&
          (state !== "read" || (!!run && v?.cycle.runID !== run.id));
        return (
          <button
            key={ref?.id || v?.id || number}
            className={`volume-cover-item ${number === selected ? "is-current" : ""}`}
            aria-current={number === selected ? "true" : undefined}
            disabled={busy}
            aria-label={translate("novel.openVolume", label)}
            title={`${title} · ${v ? state : translate("ui.novels.volumegallery.not-recorded")}`}
            onClick={() => onVolume(number)}
          >
            <span className="volume-cover-image">
              <NovelCover
                url={v?.catalog?.coverURL || ref?.coverURL || ""}
                label={label}
                lazy
              />
              <span
                className={`volume-state-dot ${v ? "" : "unregistered"}`}
                style={{ background: v ? novelColors[state] : undefined }}
                aria-label={
                  v
                    ? `Estado: ${state}`
                    : translate("ui.novels.volumegallery.not-recorded")
                }
              />
            </span>
            <span className="volume-cover-label">
              {label}
              {pending && (
                <small className="volume-following-label">
                  {translate("ui.novels.volumegallery.tracked")}
                </small>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

import { useState } from "react";
import { useLanguage } from "../i18n/LanguageProvider";
import StoryGraphReview from "../storygraph/StoryGraphReview";
import AnimeImport from "../anime/AnimeImport";

const sources = [
  ["storygraph", "settings.storygraph"],
  ["myanimelist", "settings.myanimelist"],
  ["mal-anime", "settings.malAnime"],
] as const;

export default function ImportersPanel({
  busy,
  onBusy,
  localOnly,
}: {
  busy: boolean;
  onBusy: (busy: boolean) => void;
  localOnly: boolean;
}) {
  const { t } = useLanguage();
  const [source, selectSource] =
    useState<(typeof sources)[number][0]>("storygraph");
  return (
    <>
      <nav className="settings-nav" aria-label={t("settings.importerChoices")}>
        {sources.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="secondary"
            disabled={busy}
            aria-current={source === id ? "page" : undefined}
            onClick={() => selectSource(id)}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      {source === "mal-anime" ? (
        <AnimeImport onBusy={onBusy} localOnly={localOnly} />
      ) : (
        <StoryGraphReview source={source} onBusy={onBusy} />
      )}
    </>
  );
}

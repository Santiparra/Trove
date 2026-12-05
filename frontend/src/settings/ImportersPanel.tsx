import { useState } from "react";
import { useLanguage } from "../i18n/LanguageProvider";
import StoryGraphReview from "../storygraph/StoryGraphReview";

const sources = [
  ["storygraph", "settings.storygraph"],
  ["myanimelist", "settings.myanimelist"],
] as const;

export default function ImportersPanel({
  busy,
  onBusy,
  allowRetryAll,
}: {
  busy: boolean;
  allowRetryAll: boolean;
  onBusy: (busy: boolean) => void;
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
      <StoryGraphReview
        source={source}
        onBusy={onBusy}
        allowRetryAll={allowRetryAll}
      />
    </>
  );
}

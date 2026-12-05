import { useEffect, useRef, type ReactNode } from "react";
import "./settings.css";
import { useLanguage } from "../i18n/LanguageProvider";

const sections = [
  ["backups", "settings.backups"],
  ["keys", "settings.keys"],
  ["providers", "settings.providers"],
  ["storygraph", "settings.storygraph"],
  ["myanimelist", "settings.myanimelist"],
  ["metadata", "settings.metadata"],
  ["language", "language.title"],
] as const;

export type SettingsSection = (typeof sections)[number][0];

export default function SettingsPage({
  section,
  onSelect,
  disabled,
  children,
}: {
  section: SettingsSection;
  onSelect: (section: SettingsSection) => void;
  disabled: boolean;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const sectionLabel = sections.find(([id]) => id === section)?.[1];
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => content.current?.focus(), [section]);
  return (
    <section className="settings-page" aria-labelledby="settings-title">
      <h1 id="settings-title">{t("settings.title")}</h1>
      <nav className="settings-nav" aria-label={t("settings.sections")}>
        {sections.map(([id, title]) => (
          <button
            key={id}
            type="button"
            className="secondary"
            disabled={disabled}
            aria-current={section === id ? "page" : undefined}
            onClick={() => onSelect(id)}
          >
            {t(title)}
          </button>
        ))}
      </nav>
      <div
        ref={content}
        tabIndex={-1}
        role="region"
        aria-label={sectionLabel && t(sectionLabel)}
      >
        {children}
      </div>
    </section>
  );
}

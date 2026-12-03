import { useEffect, useRef, type ReactNode } from "react";
import "./settings.css";

const sections = [
  ["backups", "Respaldos"],
  ["keys", "Claves"],
  ["providers", "Salud de proveedores"],
  ["importers", "Importadores"],
  ["metadata", "Metadatos"],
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
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => content.current?.focus(), [section]);
  return (
    <section className="settings-page" aria-labelledby="settings-title">
      <h1 id="settings-title">Ajustes</h1>
      <nav className="settings-nav" aria-label="Secciones de Ajustes">
        {sections.map(([id, title]) => (
          <button
            key={id}
            type="button"
            className="secondary"
            disabled={disabled}
            aria-current={section === id ? "page" : undefined}
            onClick={() => onSelect(id)}
          >
            {title}
          </button>
        ))}
      </nav>
      <div
        ref={content}
        tabIndex={-1}
        role="region"
        aria-label={sections.find(([id]) => section === id)?.[1]}
      >
        {children}
      </div>
    </section>
  );
}

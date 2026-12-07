import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useState, type ReactNode } from "react";
import type { Set as Classification } from "../../bindings/github.com/Santiparra/Trove/internal/classification/models";

export type TermKind = "genres" | "tags";
export type TermFilters = Record<TermKind, string[]>;
export const emptyTerms: TermFilters = { genres: [], tags: [] };
export const hasTerms = (value: TermFilters) =>
  !!(value.genres.length || value.tags.length);
const kinds = ["genres", "tags"] as const;
const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const collator = new Intl.Collator("es", { numeric: true });

export default function ClassificationFilters({
  value,
  onChange,
  classifications = [],
  available,
  busy,
  scopeLabel: scopeLabelOverride,
  extraOptions,
  hasExtraFilters = false,
  onClear,
}: {
  value: TermFilters;
  onChange: (value: TermFilters) => void;
  classifications?: (Classification | null | undefined)[];
  available?: TermFilters;
  busy: boolean;
  scopeLabel?: string;
  extraOptions?: ReactNode;
  hasExtraFilters?: boolean;
  onClear?: () => void;
}) {
  const { t: translate } = useInterfaceLocale();
  const labels = {
    genres: translate("ui.catalog.classificationeditor.genres"),
    tags: translate("ui.catalog.classificationeditor.tags"),
  };
  const scopeLabel =
    scopeLabelOverride ??
    translate("ui.catalog.classificationfilters.to-read-up-next-paused-read");

  const [open, setOpen] = useState(false);
  return (
    <section
      className={`reading-filters${extraOptions ? " reading-filters-expanded" : ""}`}
      aria-label={
        extraOptions
          ? translate("ui.catalog.classificationfilters.reading-filters")
          : translate("ui.catalog.classificationfilters.classification-filters")
      }
    >
      <button
        type="button"
        className="secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {extraOptions
          ? translate("ui.catalog.classificationfilters.filters")
          : translate("ui.catalog.classificationfilters.filter")}
      </button>
      {kinds.flatMap((kind) =>
        value[kind].map((name) => (
          <button
            type="button"
            className="quiet filter-term"
            key={`${kind}:${name}`}
            disabled={busy}
            aria-label={translate(
              "classification.removeFilter",
              name,
              labels[kind],
            )}
            onClick={() =>
              onChange({
                ...value,
                [kind]: value[kind].filter((v) => v !== name),
              })
            }
          >
            {name} ×
          </button>
        )),
      )}
      {(hasTerms(value) || hasExtraFilters) && (
        <>
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={onClear ?? (() => onChange(emptyTerms))}
          >
            {translate("ui.catalog.classificationfilters.clear-filters")}
          </button>
          <small className="management-hint">{scopeLabel}</small>
        </>
      )}
      {open && (
        <div className="reading-filter-options">
          {kinds.map((kind) => {
            const names = new Map(value[kind].map((name) => [key(name), name]));
            for (const name of available?.[kind] ?? [])
              if (!names.has(key(name))) names.set(key(name), name);
            for (const classification of classifications)
              for (const term of classification?.[kind] ?? [])
                if (!names.has(key(term.name)))
                  names.set(key(term.name), term.name);
            return (
              <label key={kind}>
                {labels[kind]}
                <select
                  aria-label={translate(
                    "classification.addFilter",
                    labels[kind].toLowerCase(),
                  )}
                  value=""
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.value)
                      onChange({
                        ...value,
                        [kind]: [...value[kind], e.target.value],
                      });
                  }}
                >
                  <option value="">
                    {translate("ui.catalog.classificationfilters.choose")}
                  </option>
                  {[...names.values()].sort(collator.compare).map((name) => (
                    <option
                      key={name}
                      value={name}
                      disabled={value[kind].some((v) => key(v) === key(name))}
                    >
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
          {extraOptions}
        </div>
      )}
    </section>
  );
}

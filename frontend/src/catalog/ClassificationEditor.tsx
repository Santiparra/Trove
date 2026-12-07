import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import type {
  Input,
  Set as ClassificationSet,
  Term,
} from "../../bindings/github.com/Santiparra/Trove/internal/classification/models";
import "./classification.css";
import type { TermKind } from "./ClassificationFilters";

export default function ClassificationEditor({
  title,
  manual,
  effective,
  busy = false,
  onSave,
  onDirty,
  compact = false,
  onFilter,
}: {
  title: string;
  manual?: Input | null;
  effective?: ClassificationSet | null;
  busy?: boolean;
  onSave?: (input: Input) => Promise<boolean>;
  onDirty?: (dirty: boolean) => void;
  compact?: boolean;
  onFilter?: (kind: TermKind, name: string) => void;
}) {
  const { t: translate } = useInterfaceLocale();

  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState("genre");
  const [draft, setDraft] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (editing && dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      dialog.querySelector("input")?.focus();
    }
  }, [editing]);
  useEffect(() => {
    onDirty?.(!!draft.trim());
  }, [draft, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const input = (): Input => ({
    genres: [...(manual?.genres || [])],
    tags: [...(manual?.tags || [])],
    hidden: [...(manual?.hidden || [])],
  });
  async function remove(term: Term, type: string) {
    const next = input();
    const field = type === "genre" ? "genres" : "tags";
    next[field] = next[field].filter(
      (name) => name.toLowerCase() !== term.name.toLowerCase(),
    );
    for (const origin of term.origins) {
      if (origin.provider !== "manual")
        next.hidden.push({
          kind: type,
          provider: origin.provider,
          id: origin.id,
        });
    }
    await onSave?.(next);
  }
  function rows(editable: boolean, full = false) {
    return [
      {
        key: "genre",
        label: translate("ui.catalog.classificationeditor.genres"),
        terms: effective?.genres || [],
      },
      {
        key: "tag",
        label: translate("ui.catalog.classificationeditor.tags"),
        terms: effective?.tags || [],
      },
    ].map((group) => (
      <div className={`classification-row is-${group.key}`} key={group.key}>
        <span className="classification-label">{group.label}</span>
        <div className="classification-terms">
          {group.terms.length ? (
            (compact && !full ? group.terms.slice(0, 3) : group.terms).map(
              (term, index) => (
                <span
                  className="classification-chip"
                  key={`${index}-${term.name}`}
                  title={term.origins
                    .map((o) =>
                      o.provider === "manual"
                        ? "Manual"
                        : `${o.provider} · ${o.category} · ${o.id}`,
                    )
                    .join("\n")}
                >
                  {onFilter ? (
                    <button
                      type="button"
                      className="classification-filter-link"
                      disabled={busy}
                      title={translate(
                        "classification.filterTerm",
                        group.label.toLowerCase(),
                        term.name,
                      )}
                      onClick={() =>
                        onFilter(
                          group.key === "genre" ? "genres" : "tags",
                          term.name,
                        )
                      }
                    >
                      {term.name}
                    </button>
                  ) : (
                    term.name
                  )}
                  {editable && (
                    <button
                      type="button"
                      className="quiet"
                      disabled={busy}
                      aria-label={translate(
                        "classification.removeTerm",
                        translate(
                          group.key === "genre"
                            ? "ui.catalog.classificationeditor.genre"
                            : "ui.catalog.classificationeditor.tag",
                        ).toLowerCase(),
                        term.name,
                        title,
                      )}
                      onClick={() => void remove(term, group.key)}
                    >
                      ×
                    </button>
                  )}
                </span>
              ),
            )
          ) : (
            <span className="classification-empty">
              {translate("ui.catalog.classificationeditor.unspecified")}
            </span>
          )}
        </div>
      </div>
    ));
  }
  const remaining =
    Math.max(0, (effective?.genres.length ?? 0) - 3) +
    Math.max(0, (effective?.tags.length ?? 0) - 3);
  function close() {
    if (busy) return;
    const dialog = dialogRef.current;
    if (typeof dialog?.close === "function") dialog.close();
    setDraft("");
    setEditing(false);
    (lastTrigger.current ?? trigger.current)?.focus();
  }
  return (
    <section
      className={`classification-editor${compact ? " classification-compact" : ""}`}
      aria-label={title}
    >
      <div className="classification-heading">
        <h3>{title}</h3>
        {onSave && (
          <button
            ref={trigger}
            className="classification-add"
            type="button"
            aria-label={translate("classification.edit", title)}
            title={translate(
              "ui.catalog.classificationeditor.add-or-edit-genres-and-tags",
            )}
            disabled={busy}
            onClick={(event) => {
              lastTrigger.current = event.currentTarget;
              setEditing(true);
            }}
          >
            +
          </button>
        )}
      </div>
      <div className="classification-display">{rows(false)}</div>
      {compact && remaining > 0 && (
        <button
          className="quiet classification-view-all"
          type="button"
          disabled={busy}
          onClick={(event) => {
            lastTrigger.current = event.currentTarget;
            setEditing(true);
          }}
        >
          Ver todos (
          {(effective?.genres.length ?? 0) + (effective?.tags.length ?? 0)})
        </button>
      )}
      {editing && (
        <dialog
          ref={dialogRef}
          className="classification-dialog"
          aria-label={translate("classification.edit", title)}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
        >
          <div className="classification-heading">
            <h3>{title}</h3>
            <button
              type="button"
              className="quiet"
              aria-label={translate(
                "ui.catalog.classificationeditor.close-classification",
              )}
              disabled={busy}
              onClick={close}
            >
              ×
            </button>
          </div>
          {onSave && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const next = input();
                next[kind === "genre" ? "genres" : "tags"].push(draft);
                if (await onSave(next)) {
                  setDraft("");
                  onDirty?.(false);
                }
              }}
            >
              <select
                aria-label={translate("classification.category", title)}
                disabled={busy}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="genre">
                  {translate("ui.catalog.classificationeditor.genre-2")}
                </option>
                <option value="tag">
                  {translate("ui.catalog.classificationeditor.tag")}
                </option>
              </select>
              <input
                aria-label={translate("classification.newTerm", title)}
                disabled={busy}
                maxLength={80}
                required
                value={draft}
                placeholder={
                  kind === "genre"
                    ? translate("ui.catalog.classificationeditor.add-genre")
                    : translate("ui.catalog.classificationeditor.add-tag")
                }
                onChange={(e) => setDraft(e.target.value)}
              />
              <button className="secondary" disabled={busy || !draft.trim()}>
                {translate("ui.catalog.classificationeditor.add")}
              </button>
            </form>
          )}
          {rows(!!onSave, true)}
          {onSave && !!manual?.hidden.length && (
            <button
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => void onSave({ ...input(), hidden: [] })}
            >
              Restaurar términos del proveedor ({manual.hidden.length})
            </button>
          )}
          {onSave && (
            <small>
              {translate(
                "ui.catalog.classificationeditor.manual-changes-are-preserved-when-refreshing-the",
              )}
            </small>
          )}
        </dialog>
      )}
    </section>
  );
}

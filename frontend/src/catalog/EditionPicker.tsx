import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useState } from "react";
import * as Catalog from "../../bindings/github.com/Santiparra/Trove/internal/desktop/catalog";
import type {
  Edition,
  Work,
} from "../../bindings/github.com/Santiparra/Trove/internal/catalog/models";
import BookSearch from "../books/BookSearch";
import { errorMessage } from "../books/presentation";

export default function EditionPicker({
  workID,
  disabled,
  onEdition,
  onWork,
  onClose,
  configured,
  localOnly = false,
}: {
  workID?: string;
  disabled: boolean;
  configured: boolean;
  localOnly?: boolean;
  onEdition: (id: string) => void;
  onWork: (work: Work) => void;
  onClose: () => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();

  const [editions, setEditions] = useState<Edition[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    if (!workID || localOnly) {
      setEditions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    Catalog.Editions(workID)
      .then((items) => {
        if (active) setEditions(items);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workID, localOnly]);
  return (
    <section
      className="edition-picker"
      aria-label={translate("ui.catalog.editionpicker.editions")}
    >
      <div className="card-heading">
        <h2>{translate("ui.catalog.editionpicker.editions")}</h2>
        <button className="text-action" disabled={disabled} onClick={onClose}>
          {translate("ui.catalog.editionpicker.close-editions")}
        </button>
      </div>
      <BookSearch
        medium="books"
        value={query}
        disabled={disabled}
        configured={configured}
        localOnly={localOnly}
        onChange={setQuery}
        onBook={() => {}}
        onAll={() => {}}
        onWork={onWork}
        catalogOnly
      />
      {loading && (
        <p role="status">
          {translate("ui.catalog.editionpicker.loading-editions")}
        </p>
      )}
      {error && <p role="alert">{displayBackend(error)}</p>}
      <div className="edition-grid">
        {editions.map((edition) => (
          <button
            className="edition-choice"
            key={edition.id}
            disabled={disabled}
            onClick={() => onEdition(edition.id)}
          >
            <strong>{edition.title}</strong>
            <span>
              {edition.language ||
                translate("ui.catalog.editionpicker.language-unavailable")}{" "}
              ·{" "}
              {edition.format ||
                translate("ui.catalog.editionpicker.format-unavailable")}
            </span>
            <span>
              {edition.publisher ||
                translate(
                  "ui.catalog.editionpicker.publisher-unavailable",
                )}{" "}
              · {edition.pages ?? "?"}{" "}
              {translate("ui.catalog.editionpicker.pages")}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

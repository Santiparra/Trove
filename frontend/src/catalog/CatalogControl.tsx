import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useState } from "react";
import { Browser } from "@wailsio/runtime";
import * as Catalog from "../../bindings/github.com/Santiparra/Trove/internal/desktop/catalog";
import type { CatalogState } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { errorMessage } from "../books/presentation";

export function CatalogKeyIndicator({
  state,
  disabled,
  onOpen,
}: {
  state: CatalogState | null;
  disabled: boolean;
  onOpen: () => void;
}) {
  const { t: translate } = useInterfaceLocale();

  return (
    <button
      className={`profile-tag ${state ? (state.configured ? "keys-configured" : "keys-pending") : "keys-unknown"}`}
      disabled={disabled}
      onClick={onOpen}
    >
      {translate("ui.catalog.catalogcontrol.keys")}{" "}
      {state?.configured ? "1" : "0"}
    </button>
  );
}

export default function CatalogControl({
  state,
  disabled,
  onState,
  onBusy,
}: {
  state: CatalogState | null;
  disabled: boolean;
  onState: (state: CatalogState) => void;
  onBusy: (value: boolean) => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();

  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(remove: boolean) {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      onState(await (remove ? Catalog.ClearKey() : Catalog.SaveKey(key)));
      setKey("");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <section
      className="settings-card settings-keys"
      aria-label={translate("ui.catalog.catalogcontrol.provider-keys")}
    >
      <h2>{translate("ui.catalog.catalogcontrol.provider-keys")}</h2>
      <strong>
        Hardcover ·{" "}
        {state?.configured
          ? translate("ui.catalog.catalogcontrol.configured")
          : translate("ui.catalog.catalogcontrol.no-key")}
      </strong>
      <p className="management-hint">
        {translate(
          "ui.catalog.catalogcontrol.a-key-lets-trove-search-the-hardcover",
        )}
      </p>
      <button
        className="text-action key-help-link"
        disabled={busy}
        onClick={() => {
          setError("");
          void Browser.OpenURL("https://hardcover.app/account/api").catch(() =>
            setError(
              translate(
                "ui.catalog.catalogcontrol.could-not-open-hardcover-visit-hardcover-app",
              ),
            ),
          );
        }}
      >
        {translate("ui.catalog.catalogcontrol.get-a-hardcover-key")}
      </button>
      <label>
        {translate("ui.catalog.catalogcontrol.catalog-key")}
        <input
          type="password"
          autoComplete="off"
          value={key}
          disabled={busy || disabled}
          onChange={(event) => setKey(event.target.value)}
        />
      </label>
      <p className="management-hint">
        {translate(
          "ui.catalog.catalogcontrol.protected-by-windows-in-this-profile-access",
        )}
      </p>
      <div className="catalog-actions">
        <button
          className="secondary"
          disabled={busy || disabled || !key.trim()}
          onClick={() => void save(false)}
        >
          {translate("ui.catalog.catalogcontrol.save-key")}
        </button>
        <button
          className="quiet"
          disabled={busy || disabled || !state?.configured}
          onClick={() => void save(true)}
        >
          {translate("ui.catalog.catalogcontrol.remove-key")}
        </button>
      </div>
      <p>
        {translate("ui.catalog.catalogcontrol.open-library-no-key-required")}
      </p>
      <p>{translate("ui.catalog.catalogcontrol.ranobedb-no-key-required")}</p>
      {error && <p role="alert">{displayBackend(error)}</p>}
    </section>
  );
}

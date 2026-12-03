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
  return (
    <button
      className={`profile-tag ${state ? (state.configured ? "keys-configured" : "keys-pending") : "keys-unknown"}`}
      disabled={disabled}
      onClick={onOpen}
    >
      Claves · {state?.configured ? "1" : "0"}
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
      aria-label="Claves de proveedores"
    >
      <h2>Claves de proveedores</h2>
      <strong>
        Hardcover · {state?.configured ? "Configurado" : "Sin clave"}
      </strong>
      <p className="management-hint">
        La clave permite consultar el catálogo de Hardcover desde Trove. Se
        obtiene en tu cuenta de Hardcover; no necesitás una cuenta de Trove.
      </p>
      <button
        className="text-action key-help-link"
        disabled={busy}
        onClick={() => {
          setError("");
          void Browser.OpenURL("https://hardcover.app/account/api").catch(() =>
            setError(
              "No se pudo abrir Hardcover. Entrá a hardcover.app/account/api desde tu navegador.",
            ),
          );
        }}
      >
        Obtener clave en Hardcover ↗
      </button>
      <label>
        Clave de catálogo
        <input
          type="password"
          autoComplete="off"
          value={key}
          disabled={busy || disabled}
          onChange={(event) => setKey(event.target.value)}
        />
      </label>
      <p className="management-hint">
        Protegida con Windows en este perfil. El acceso se comprueba al buscar.
      </p>
      <div className="catalog-actions">
        <button
          className="secondary"
          disabled={busy || disabled || !key.trim()}
          onClick={() => void save(false)}
        >
          Guardar clave
        </button>
        <button
          className="quiet"
          disabled={busy || disabled || !state?.configured}
          onClick={() => void save(true)}
        >
          Quitar clave
        </button>
      </div>
      <p>Open Library · Sin clave</p>
      <p>RanobeDB · Sin clave</p>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

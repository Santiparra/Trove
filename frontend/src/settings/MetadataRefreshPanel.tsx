import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import * as Refresh from "../../bindings/github.com/Santiparra/Trove/internal/desktop/metadatarefresh";
import type { MetadataRefreshStatus } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { errorMessage } from "../books/presentation";

export default function MetadataRefreshPanel({
  localOnly,
}: {
  localOnly: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();
  const media = [
    ["books", translate("ui.settings.metadatarefreshpanel.books")],
    [
      "light-novels",
      translate("ui.settings.metadatarefreshpanel.light-novels"),
    ],
    ["manhwa", "Manhwa"],
    ["manga", "Manga"],
    ["anime", "Anime"],
  ] as const;
  const phases: Record<string, string> = {
    running: translate("ui.settings.metadatarefreshpanel.refreshing-metadata"),
    cancelling: translate(
      "ui.settings.metadatarefreshpanel.finishing-the-current-item",
    ),
    finished: translate("ui.settings.metadatarefreshpanel.refresh-complete"),
    cancelled: translate("ui.settings.metadatarefreshpanel.refresh-canceled"),
    interrupted: translate(
      "ui.settings.metadatarefreshpanel.refresh-interrupted",
    ),
    failed: translate(
      "ui.settings.metadatarefreshpanel.could-not-start-the-refresh",
    ),
  };

  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<MetadataRefreshStatus>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const active = status?.phase === "running" || status?.phase === "cancelling";

  useEffect(() => {
    let mounted = true;
    let reading = false;
    async function read() {
      if (reading || sending) return;
      reading = true;
      const current = ++sequence.current;
      try {
        const value = await Refresh.State();
        if (mounted && sequence.current === current) setStatus(value);
      } catch (reason) {
        if (mounted && sequence.current === current)
          setError(errorMessage(reason));
      } finally {
        reading = false;
      }
    }
    if (!status || active) void read();
    const timer = active
      ? window.setInterval(() => void read(), 750)
      : undefined;
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [active, sending, !!status]);

  async function send(action: () => PromiseLike<MetadataRefreshStatus>) {
    const current = ++sequence.current;
    setSending(true);
    setError("");
    try {
      const value = await action();
      if (sequence.current === current) setStatus(value);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="settings-card" aria-labelledby="metadata-title">
      <h2 id="metadata-title">
        {translate("ui.settings.metadatarefreshpanel.refresh-metadata")}
      </h2>
      <p>
        {translate(
          "ui.settings.metadatarefreshpanel.update-catalog-data-for-your-linked-entries",
        )}
      </p>
      <fieldset
        className="settings-metadata-media"
        disabled={active || sending}
      >
        <legend>{translate("ui.settings.metadatarefreshpanel.media")}</legend>
        {media.map(([id, label]) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={selected.includes(id)}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setSelected((previous) =>
                  checked
                    ? [...previous, id]
                    : previous.filter((value) => value !== id),
                );
              }}
            />{" "}
            {label}
          </label>
        ))}
      </fieldset>
      {localOnly && (
        <p>
          {translate(
            "ui.settings.metadatarefreshpanel.turn-off-local-only-mode-to-start",
          )}
        </p>
      )}
      <div className="settings-nav">
        <button
          type="button"
          className="primary"
          disabled={
            !status || !selected.length || active || sending || localOnly
          }
          onClick={() => void send(() => Refresh.Start(selected))}
        >
          {translate("ui.settings.metadatarefreshpanel.refresh-all")}
        </button>
        {active && (
          <button
            type="button"
            className="secondary"
            disabled={sending || status.phase === "cancelling"}
            onClick={() => void send(Refresh.Cancel)}
          >
            {translate("ui.settings.metadatarefreshpanel.cancel-pending-items")}
          </button>
        )}
      </div>
      {status && status.phase !== "idle" && (
        <div className="metadata-refresh-result" role="status">
          <strong>{phases[status.phase]}</strong>
          {status.current && (
            <p>
              {translate("ui.settings.metadatarefreshpanel.in-progress")}{" "}
              {status.current}
            </p>
          )}
          {status.total > 0 && (
            <progress
              aria-label={translate(
                "ui.settings.metadatarefreshpanel.refresh-progress",
              )}
              value={status.total - status.pending}
              max={status.total}
            />
          )}
          <p>
            {status.updated}{" "}
            {translate("ui.settings.metadatarefreshpanel.updated")}{" "}
            {status.skipped}{" "}
            {translate("ui.settings.metadatarefreshpanel.skipped")}{" "}
            {status.failed}{" "}
            {translate("ui.settings.metadatarefreshpanel.failed")}{" "}
            {status.pending}{" "}
            {translate("ui.settings.metadatarefreshpanel.pending")}
          </p>
          {status.paused > 0 && (
            <p>
              {translate(
                "ui.settings.metadatarefreshpanel.skipped-because-the-provider-was-paused",
              )}{" "}
              {status.paused}.
            </p>
          )}
          {status.detail && <p>{displayBackend(status.detail)}</p>}
        </div>
      )}
      {error && <p role="alert">{displayBackend(error)}</p>}
    </section>
  );
}

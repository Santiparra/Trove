import { useBackendText } from "../i18n/useBackendText";
import {
  message,
  useInterfaceLocale,
  type Language,
  type MessageKey,
} from "../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import * as Backups from "../../bindings/github.com/Santiparra/Trove/internal/desktop/backups";
import type {
  Preview,
  RestoreResult,
  Status,
  RestoreChoice,
} from "../../bindings/github.com/Santiparra/Trove/internal/backup/models";
import Icon from "../components/Icon";
import { errorMessage } from "../books/presentation";

export function phaseLabel(phase: string, language: Language) {
  const keys: Record<string, MessageKey> = {
    unconfigured: "backup.unconfigured",
    pending: "backup.pending",
    saving: "backup.saving",
    current: "backup.current",
    error: "backup.error",
  };
  return message(language, keys[phase] ?? "backup.label");
}

function timestamp(value: string, language: Language) {
  if (!value) return message(language, "backup.notVerified");
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(language);
}

export default function BackupPanel({
  state,
  onState,
  onBusy,
  onRestored,
  onNotice,
}: {
  state: Status | null;
  onState: (value: Status) => void;
  onBusy: (value: boolean) => void;
  onRestored: () => void;
  onNotice?: (message: string) => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPendingPreview] = useState<Preview | null>(null);
  const pendingToken = useRef<string | null>(null);
  function setPreview(value: Preview | null) {
    pendingToken.current = value?.token ?? null;
    setPendingPreview(value);
  }
  useEffect(
    () => () => {
      if (pendingToken.current)
        void Backups.CancelRestore(pendingToken.current).catch(() => undefined);
    },
    [],
  );
  const [approved, setApproved] = useState(false);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [choices, setChoices] = useState<RestoreChoice[]>([]);
  const [selectedGeneration, setSelectedGeneration] = useState("");
  const [choicesLoading, setChoicesLoading] = useState(true);
  const [choicesError, setChoicesError] = useState("");
  const [choicesRevision, setChoicesRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setChoicesLoading(true);
    setChoicesError("");
    Backups.RestoreChoices()
      .then((items) => {
        if (active) {
          setChoices(items);
          setSelectedGeneration((current) =>
            items.some((item) => item.generation === current)
              ? current
              : items[0]?.generation || "",
          );
        }
      })
      .catch((reason) => {
        if (active) {
          setChoices([]);
          setSelectedGeneration("");
          setChoicesError(errorMessage(reason));
        }
      })
      .finally(() => {
        if (active) setChoicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [state?.folder, state?.generation, choicesRevision]);
  async function action(operation: () => PromiseLike<unknown>) {
    if (busy) return;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await operation();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  async function confirm() {
    if (!preview || !approved) return;
    let restored: RestoreResult;
    try {
      restored = await Backups.ConfirmRestore(preview.token);
    } catch (reason) {
      setPreview(null);
      setApproved(false);
      throw reason;
    }
    setResult(restored);
    setPreview(null);
    setApproved(false);
    onRestored();
    // A status refresh failure must not report an already completed restore as failed.
    void Backups.State()
      .then(onState)
      .catch(() => undefined);
  }
  return (
    <section
      className="settings-card backup-settings"
      aria-labelledby="backup-title"
      aria-busy={busy}
    >
      <header className="backup-heading">
        <div>
          <p className="eyebrow">
            {translate("ui.backup.backuppanel.local-data-profile")}{" "}
            {state?.profile || "ACTUAL"}
          </p>
          <h2 id="backup-title">
            {translate("ui.backup.backuppanel.backup-and-restore")}
          </h2>
        </div>
      </header>
      <section
        className={`backup-state-card backup-${state?.phase || "unconfigured"}`}
        aria-label={translate("ui.backup.backuppanel.backup-status")}
      >
        <strong>{phaseLabel(state?.phase || "unconfigured", language)}</strong>
        <span>{timestamp(state?.lastSavedAt || "", language)}</span>
        {state?.lastError && (
          <p role="alert">{displayBackend(state.lastError)}</p>
        )}
      </section>
      <section className="backup-section">
        <h3>{translate("ui.backup.backuppanel.automatic-backups")}</h3>
        <p>
          {translate(
            "ui.backup.backuppanel.choose-a-folder-once-trove-saves-sqlite",
          )}
        </p>
        <code className="backup-path">
          {state?.folder ||
            translate("ui.backup.backuppanel.no-folder-configured")}
        </code>
        <p className="backup-help">
          {translate(
            "ui.backup.backuppanel.trove-adds-a-profile-subfolder-to-separate",
          )}
        </p>
        <div className="backup-actions">
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              void action(async () => onState(await Backups.ChooseFolder()))
            }
          >
            <Icon name="folder" size={16} />
            {state?.folder
              ? translate("ui.backup.backuppanel.change-folder")
              : translate("ui.backup.backuppanel.choose-folder")}
          </button>
          <button
            className="quiet"
            disabled={busy || !state?.folder}
            onClick={() =>
              void action(async () => {
                onState(await Backups.BackupNow());
                onNotice?.(
                  translate(
                    "ui.backup.backuppanel.backup-completed-and-verified",
                  ),
                );
              })
            }
          >
            <Icon name="backup" size={16} />
            {translate("ui.backup.backuppanel.back-up-now-retry")}
          </button>
        </div>
      </section>
      <section className="backup-section">
        <h3>{translate("ui.backup.backuppanel.recover-a-library")}</h3>
        {!preview && (
          <>
            <label className="restore-choice-label">
              {translate("ui.backup.backuppanel.backup")}
              <select
                aria-label={translate(
                  "ui.backup.backuppanel.backup-to-restore",
                )}
                disabled={busy || choicesLoading || !choices.length}
                value={selectedGeneration}
                onChange={(event) => setSelectedGeneration(event.target.value)}
              >
                {choices.map((choice) => (
                  <option key={choice.generation} value={choice.generation}>
                    {language === "en"
                      ? ((
                          { Actual: "Current", Anterior: "Previous" } as Record<
                            string,
                            string
                          >
                        )[choice.label] ?? choice.label)
                      : choice.label}{" "}
                    · {timestamp(choice.createdAt, language)}
                  </option>
                ))}
                {!choices.length && (
                  <option value="">
                    {choicesLoading
                      ? translate("ui.backup.backuppanel.checking-backups")
                      : translate(
                          "ui.backup.backuppanel.no-valid-backups-in-the-configured-folder",
                        )}
                  </option>
                )}
              </select>
            </label>
            {choicesError && <p role="alert">{displayBackend(choicesError)}</p>}
            <div className="backup-actions">
              <button
                className="secondary"
                disabled={busy || choicesLoading || !selectedGeneration}
                onClick={() =>
                  void action(async () => {
                    const value =
                      await Backups.PreviewGeneration(selectedGeneration);
                    if (value) {
                      setApproved(false);
                      setPreview(value);
                      setResult(null);
                    }
                  })
                }
              >
                {translate("ui.backup.backuppanel.review-selected-backup")}
              </button>
              <button
                className="quiet"
                disabled={busy || choicesLoading}
                onClick={() => setChoicesRevision((value) => value + 1)}
              >
                {translate("ui.backup.backuppanel.refresh-list")}
              </button>
            </div>
          </>
        )}
        <p>{translate("backup.restoreFileHelp")}</p>
        <button
          className="quiet"
          disabled={busy}
          onClick={() =>
            void action(async () => {
              try {
                const value = await Backups.ChooseRestore();
                if (value) {
                  setPreview(value);
                  setApproved(false);
                  setResult(null);
                }
              } catch (reason) {
                setPreview(null);
                setApproved(false);
                throw reason;
              }
            })
          }
        >
          <Icon name="refresh" size={16} />
          {translate("ui.backup.backuppanel.select-a-backup-to-restore")}
        </button>
        {preview && (
          <div className="restore-preview">
            <h4>
              {translate(
                "ui.backup.backuppanel.library-verified-for-restoration",
              )}
            </h4>
            <button
              className="quiet"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  await Backups.CancelRestore(preview.token);
                  setPreview(null);
                  setApproved(false);
                  setResult(null);
                })
              }
            >
              {translate("ui.backup.backuppanel.change-selection")}
            </button>
            <dl>
              <dt>{translate("ui.backup.backuppanel.file")}</dt>
              <dd>{preview.kind}</dd>
              <dt>{translate("ui.backup.backuppanel.created")}</dt>
              <dd>{timestamp(preview.createdAt, language)}</dd>
              <dt>{translate("ui.backup.backuppanel.contents")}</dt>
              <dd>
                {translate(
                  "backup.contents",
                  preview.works,
                  preview.editions,
                  preview.cycles,
                )}
              </dd>
              <dt>{translate("ui.backup.backuppanel.destination")}</dt>
              <dd>
                {translate("ui.backup.backuppanel.profile")} {preview.profile}
              </dd>
            </dl>
            <code className="backup-path">{preview.source}</code>
            <p className="restore-warning">
              {translate(
                "ui.backup.backuppanel.this-replaces-the-entire-library-for-this",
              )}
            </p>
            {preview.works === 0 && (
              <p className="restore-warning">
                {translate(
                  "ui.backup.backuppanel.this-backup-contains-an-empty-library",
                )}
              </p>
            )}
            <label className="restore-approval">
              <input
                type="checkbox"
                checked={approved}
                disabled={busy}
                onChange={(event) => setApproved(event.target.checked)}
              />
              {translate("backup.restoreApproval", preview.profile)}
            </label>
            <div className="backup-actions">
              <button
                className="quiet"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await Backups.CancelRestore(preview.token);
                    setPreview(null);
                    setApproved(false);
                  })
                }
              >
                {translate("ui.backup.backuppanel.cancel-preparation")}
              </button>
              <button
                className="danger-button"
                disabled={busy || !approved}
                onClick={() => void action(confirm)}
              >
                {translate("ui.backup.backuppanel.restore-and-replace-library")}
              </button>
            </div>
          </div>
        )}
        {result && (
          <div className="restore-success" role="status">
            <strong>
              {translate("ui.backup.backuppanel.library-restored")}{" "}
              {result.works} obras.
            </strong>
            <p>
              {translate("ui.backup.backuppanel.copy-of-the-previous-library")}
            </p>
            <code className="backup-path">{result.safetyCopy}</code>
          </div>
        )}
      </section>
      {error && error !== state?.lastError && (
        <div className="error-banner" role="alert">
          {displayBackend(error)}
        </div>
      )}
      {busy && (
        <p className="backup-working" role="status">
          {translate(
            "ui.backup.backuppanel.processing-wait-for-the-operation-to-finish",
          )}
        </p>
      )}
      <p className="backup-help">
        {translate(
          "ui.backup.backuppanel.backups-are-readable-and-unencrypted-they-exclude",
        )}
      </p>
    </section>
  );
}

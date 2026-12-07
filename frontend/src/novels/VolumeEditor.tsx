import { useBackendText } from "../i18n/useBackendText";
import { choiceLabel, useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useState, type FormEvent } from "react";
import type {
  Volume,
  VolumeInput,
} from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import type { Info } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { printedLabel } from "./presentation";

export default function VolumeEditor({
  volume,
  number,
  total,
  info,
  busy,
  error,
  onSave,
  onCancel,
  onDirty,
}: {
  volume: Volume | null;
  number: number;
  total: number | null;
  info: Info;
  busy: boolean;
  error: string;
  onSave: (input: VolumeInput) => void;
  onCancel: () => void;
  onDirty: (value: boolean) => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();

  const [input, setInput] = useState<VolumeInput>({
    id: volume?.id || "",
    label: volume?.label || "",
    number: volume?.number || number,
    title: volume?.title || "",
    description: volume?.description || "",
    language: volume?.edition.language || "",
    format: volume?.edition.format || "",
    identifier: volume?.edition.identifier || "",
    owned: volume?.edition.owned || false,
    favorite: volume?.favorite || false,
    notes: volume?.notes || "",
    startedOn: volume?.cycle.startedOn || "",
    finishedOn: volume?.cycle.finishedOn || "",
  });
  function change(values: Partial<VolumeInput>) {
    setInput((current) => ({ ...current, ...values }));
    onDirty(true);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(input);
  }
  return (
    <section
      className="editor-page"
      aria-label={translate("ui.novels.volumeeditor.volume-editor")}
    >
      <button className="back-link" onClick={onCancel} disabled={busy}>
        {translate("ui.novels.volumeeditor.back-to-novel")}
      </button>
      <div className="page-heading">
        <h1>
          {volume
            ? translate(
                "novel.editVolume",
                volume.label ||
                  volume.catalog?.label ||
                  printedLabel(
                    volume.catalog?.title || volume.title,
                    volume.catalog?.originalTitle || "",
                  ) ||
                  volume.number,
              )
            : translate("ui.novels.volumeeditor.record-volume")}
        </h1>
      </div>
      <form className="form-card novel-form" onSubmit={submit}>
        <div className="novel-form-grid">
          <label>
            {translate("ui.novels.volumeeditor.reading-position")}
            <input
              type="number"
              min={1}
              max={total || 10000}
              step={1}
              required
              disabled={busy || !!volume}
              value={input.number}
              onChange={(event) =>
                change({ number: Number(event.target.value) })
              }
            />
          </label>
          <label>
            {translate("ui.novels.volumeeditor.volume-label")}
            <input
              aria-label={translate("ui.novels.volumeeditor.volume-label")}
              placeholder={translate(
                "ui.novels.volumeeditor.for-example-6-5-or-part-2",
              )}
              value={input.label || ""}
              disabled={busy}
              onChange={(event) => change({ label: event.target.value })}
            />
          </label>
          <label>
            {translate("ui.novels.volumeeditor.volume-title")}
            <input
              placeholder={translate("ui.novels.volumeeditor.optional")}
              value={input.title}
              disabled={busy}
              onChange={(event) => change({ title: event.target.value })}
            />
          </label>
          <label>
            {translate("ui.novels.volumeeditor.language")}
            <input
              value={input.language}
              disabled={busy}
              onChange={(event) => change({ language: event.target.value })}
            />
          </label>
          <label>
            {translate("ui.novels.volumeeditor.format")}
            <select
              value={input.format}
              disabled={busy}
              onChange={(event) => change({ format: event.target.value })}
            >
              {info.formats.map((option) => (
                <option value={option.value} key={option.value}>
                  {choiceLabel(language, "format", option.value, option.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {translate("ui.novels.volumeeditor.isbn-identifier")}
            <input
              value={input.identifier}
              disabled={busy}
              onChange={(event) => change({ identifier: event.target.value })}
            />
          </label>
          <label>
            {translate("ui.novels.volumeeditor.volume-start-date")}
            <input
              type="date"
              value={input.startedOn}
              disabled={busy}
              onChange={(event) => change({ startedOn: event.target.value })}
            />
          </label>
          <label>
            {translate("ui.novels.volumeeditor.volume-finish-date")}
            <input
              type="date"
              value={input.finishedOn}
              disabled={busy}
              onChange={(event) => change({ finishedOn: event.target.value })}
            />
          </label>
          <label className="novel-checkbox">
            <input
              type="checkbox"
              checked={input.owned}
              disabled={busy}
              onChange={(event) => change({ owned: event.target.checked })}
            />{" "}
            {translate("ui.novels.volumeeditor.owned")}
          </label>
          <label className="novel-checkbox">
            <input
              type="checkbox"
              checked={input.favorite}
              disabled={busy}
              onChange={(event) => change({ favorite: event.target.checked })}
            />{" "}
            {translate("ui.novels.volumeeditor.favorite-volume")}
          </label>
        </div>
        <label>
          {translate("ui.novels.volumeeditor.volume-synopsis")}
          <textarea
            rows={4}
            value={input.description}
            disabled={busy}
            onChange={(event) => change({ description: event.target.value })}
          />
        </label>
        <label>
          {translate("ui.novels.volumeeditor.volume-notes")}
          <textarea
            rows={4}
            value={input.notes}
            disabled={busy}
            onChange={(event) => change({ notes: event.target.value })}
          />
        </label>
        {error && (
          <p className="error-banner" role="alert">
            {displayBackend(error)}
          </p>
        )}
        <div className="book-actions">
          <button className="primary" type="submit" disabled={busy}>
            {translate("ui.novels.volumeeditor.save-volume")}
          </button>
          <button
            className="quiet"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            {translate("ui.novels.volumeeditor.cancel")}
          </button>
        </div>
      </form>
    </section>
  );
}

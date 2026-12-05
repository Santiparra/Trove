import { useEffect, useRef } from "react";
import { useInterfaceLocale } from "../i18n/LanguageProvider";

export default function ReadingGapDialog({
  missing,
  busy,
  error,
  onCancel,
  onChoose,
}: {
  missing: number[];
  busy: boolean;
  error: string;
  onCancel: () => void;
  onChoose: (fill: boolean) => void;
}) {
  const { t } = useInterfaceLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="confirm-dialog novel-gap-dialog"
      aria-labelledby="novel-gap-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="novel-gap-title">{t("novel.gap.title")}</h2>
      <p>
        {t(
          "novel.gap.description",
          missing.slice(0, 12).join(", ") + (missing.length > 12 ? "…" : ""),
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button
          autoFocus
          className="secondary"
          disabled={busy}
          onClick={onCancel}
        >
          {t("storygraph.cancelPreview")}
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => onChoose(false)}
        >
          {t("novel.gap.keep")}
        </button>
        <button
          className="primary"
          disabled={busy}
          onClick={() => onChoose(true)}
        >
          {t("novel.gap.fill")}
        </button>
      </div>
    </dialog>
  );
}

export function missingEarlier(
  volumes: {
    number: number;
    cycle: { status: string };
    history?: { status: string }[];
  }[],
  number: number,
) {
  const read = new Set(
    volumes
      .filter(
        (v) =>
          v.cycle.status === "read" ||
          v.history?.some((c) => c.status === "read"),
      )
      .map((v) => v.number),
  );
  return Array.from(
    { length: Math.max(0, Math.min(number, 10001) - 1) },
    (_, i) => i + 1,
  ).filter((n) => !read.has(n));
}

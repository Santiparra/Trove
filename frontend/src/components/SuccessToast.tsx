import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

export default function SuccessToast({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  const { t: translate } = useInterfaceLocale();

  const [paused, setPaused] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => dismiss.current(), 5000);
    return () => clearTimeout(timer);
  }, [paused]);
  return (
    <div
      className="success-toast"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setPaused(false);
      }}
    >
      <Icon name="check" size={18} />
      <span>{message}</span>
      <button
        aria-label={translate(
          "ui.components.successtoast.dismiss-notification",
        )}
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}

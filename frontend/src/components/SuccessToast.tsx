import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

export default function SuccessToast({
  message,
  onDismiss,
  tone = "success",
}: {
  message: string;
  onDismiss: () => void;
  tone?: "success" | "error";
}) {
  const { t: translate } = useInterfaceLocale();

  const [paused, setPaused] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    if (paused || tone === "error") return;
    const timer = window.setTimeout(() => dismiss.current(), 5000);
    return () => clearTimeout(timer);
  }, [paused, tone]);
  return (
    <div
      className={
        tone === "error" ? "success-toast error-toast" : "success-toast"
      }
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      aria-atomic="true"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setPaused(false);
      }}
    >
      {tone === "success" && <Icon name="check" size={18} />}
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

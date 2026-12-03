import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useState } from "react";
import * as Backups from "../../bindings/github.com/Santiparra/Trove/internal/desktop/backups";
import type { Status } from "../../bindings/github.com/Santiparra/Trove/internal/backup/models";
import Icon from "../components/Icon";
import { phaseLabel } from "./BackupPanel";

export function useBackupStatus() {
  const [state, setState] = useState<Status | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    const poll = () =>
      Backups.State()
        .then((value) => {
          if (active) {
            setState(value);
            setUnavailable(false);
          }
        })
        .catch(() => {
          if (active) setUnavailable(true);
        });
    void poll();
    const timer = setInterval(() => void poll(), 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return { state, setState, unavailable };
}

export default function BackupControl({
  state,
  unavailable,
  disabled,
  onOpen,
}: {
  state: Status | null;
  unavailable: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  const { t: translate, language } = useInterfaceLocale();

  return (
    <button
      className={`backup-indicator backup-${unavailable ? "error" : state?.phase || "unconfigured"}`}
      disabled={disabled}
      onClick={onOpen}
      aria-label={translate("ui.backup.backupcontrol.backup-and-restore")}
      title={
        unavailable
          ? translate("ui.backup.backupcontrol.could-not-check-backup-status")
          : state?.lastError ||
            phaseLabel(state?.phase || "unconfigured", language)
      }
    >
      <Icon name="backup" size={15} />
      <span>
        {unavailable
          ? translate("ui.backup.backupcontrol.backup-unavailable")
          : phaseLabel(state?.phase || "unconfigured", language)}
      </span>
    </button>
  );
}

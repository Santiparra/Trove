import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale, type MessageKey } from "../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import * as Catalog from "../../bindings/github.com/Santiparra/Trove/internal/desktop/catalog";
import type {
  HealthReport,
  ProviderStatus,
} from "../../bindings/github.com/Santiparra/Trove/internal/providers/models";
import { errorMessage } from "../books/presentation";

const labels: Record<string, MessageKey> = {
  unchecked: "health.unchecked",
  unconfigured: "health.unconfigured",
  healthy: "health.healthy",
  degraded: "health.degraded",
  paused: "health.paused",
  "access-denied": "health.access-denied",
};
function summary(
  report: HealthReport | null,
  t: (key: MessageKey) => string,
  language: string,
) {
  if (report?.localOnly) return { label: t("health.local"), tone: "unknown" };
  if (!report?.providers.length)
    return { label: t("health.unchecked"), tone: "unknown" };
  if (report.checking) return { label: t("health.checking"), tone: "unknown" };
  const problems = report.providers.filter((item) =>
    ["degraded", "paused", "access-denied"].includes(item.state),
  );
  if (problems.length) {
    if (problems.every((item) => item.state === "access-denied"))
      return { label: t("health.review"), tone: "warning" };
    return {
      label:
        problems.length === report.providers.length
          ? t("health.unavailable")
          : `${problems.length} ${t("health.problems")}`,
      tone: "warning",
    };
  }
  if (report.providers.some((item) => item.state === "unchecked"))
    return { label: t("health.unchecked"), tone: "unknown" };
  const ready = report.providers.filter(
    (item) => item.state === "healthy",
  ).length;
  if (ready !== report.providers.length)
    return {
      label: `${ready} ${t("health.available")}${language === "es" && ready !== 1 ? "s" : ""}`,
      tone: "unknown",
    };
  return { label: "OK", tone: "healthy" };
}
function statusText(provider: ProviderStatus, t: (key: MessageKey) => string) {
  return t(
    provider.checking
      ? "health.consulting"
      : (labels[provider.state] ?? "health.unchecked"),
  );
}

export function useProviderHealth(configured: boolean) {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const modeRequest = useRef(false);
  useEffect(() => {
    let active = true;
    let reading = false;
    async function read() {
      if (reading || modeRequest.current) return;
      reading = true;
      const current = ++sequence.current;
      try {
        const value = await Catalog.ProviderHealth();
        if (active && current === sequence.current) {
          setReport(value);
          setError("");
        }
      } catch (reason) {
        if (active && current === sequence.current) {
          setReport(null);
          setError(errorMessage(reason));
        }
      } finally {
        reading = false;
      }
    }
    void read();
    // Only local IPC is refreshed; this timer never requests a provider probe.
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") void read();
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [configured]);
  async function check() {
    if (checking) return;
    setChecking(true);
    setError("");
    const current = ++sequence.current;
    try {
      const value = await Catalog.CheckProviders();
      if (current === sequence.current) setReport(value);
    } catch (reason) {
      if (current === sequence.current) setError(errorMessage(reason));
    } finally {
      setChecking(false);
    }
  }
  async function toggleMode() {
    if (modeBusy || !report) return;
    modeRequest.current = true;
    setModeBusy(true);
    setError("");
    const current = ++sequence.current;
    try {
      const value = await Catalog.SetLocalOnly(!report.localOnly);
      if (current === sequence.current) setReport(value);
    } catch (reason) {
      if (current === sequence.current) setError(errorMessage(reason));
    } finally {
      modeRequest.current = false;
      setModeBusy(false);
    }
  }
  return { report, checking, modeBusy, error, check, toggleMode };
}

type Health = ReturnType<typeof useProviderHealth>;

export function ProviderHealthIndicator({
  report,
  disabled,
  onOpen,
}: {
  report: HealthReport | null;
  disabled: boolean;
  onOpen: () => void;
}) {
  const { t: translate, language } = useInterfaceLocale();

  const state = summary(report, translate, language);
  return (
    <button
      className={`profile-tag provider-health-${state.tone}`}
      disabled={disabled}
      onClick={onOpen}
    >
      {translate("ui.catalog.providerhealth.providers")} {state.label}
    </button>
  );
}

export default function ProviderHealth({
  health,
  disabled,
}: {
  health: Health;
  disabled: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();

  const { report, checking, modeBusy, error, check, toggleMode } = health;
  const waiting =
    !!report?.nextCheckAt && Date.parse(report.nextCheckAt) > Date.now();
  return (
    <section
      className="settings-card provider-health-settings"
      aria-label={translate("ui.catalog.providerhealth.provider-health")}
    >
      <h2>{translate("ui.catalog.providerhealth.provider-health")}</h2>
      <button
        className="secondary"
        aria-pressed={!!report?.localOnly}
        disabled={disabled || modeBusy || !report}
        onClick={() => void toggleMode()}
      >
        {translate("ui.catalog.providerhealth.local-only-mode")}
        {report?.localOnly ? " · Activado" : ""}
      </button>
      {report?.localOnly && (
        <p className="management-hint">
          {translate(
            "ui.catalog.providerhealth.remote-queries-and-downloads-are-disabled-your",
          )}
        </p>
      )}
      {report?.providers.map((provider) => (
        <article key={provider.id} className="provider-health-item">
          <strong>{provider.name}</strong>
          <span className={`provider-state provider-state-${provider.state}`}>
            {report.localOnly
              ? translate("ui.catalog.providerhealth.local-only")
              : statusText(provider, translate)}
          </span>
          <p>
            {displayBackend(provider.detail) ||
              translate(
                "ui.catalog.providerhealth.the-api-has-not-been-queried-yet",
              )}
          </p>
          {provider.checkedAt && (
            <small>
              {translate("ui.catalog.providerhealth.last-query")}{" "}
              {new Date(provider.checkedAt).toLocaleTimeString(language)} ·{" "}
              {provider.latencyMS < 1 ? "<1" : provider.latencyMS} ms
            </small>
          )}
          {provider.retryAt && (
            <small>
              {translate("ui.catalog.providerhealth.next-check-available")}{" "}
              {new Date(provider.retryAt).toLocaleTimeString(language)}
            </small>
          )}
          {provider.state === "access-denied" && (
            <small>
              {translate(
                "ui.catalog.providerhealth.update-the-key-in-settings-keys-to",
              )}
            </small>
          )}
        </article>
      ))}
      <button
        className="secondary"
        disabled={
          disabled ||
          checking ||
          !!report?.checking ||
          waiting ||
          !!report?.localOnly ||
          modeBusy
        }
        onClick={() => void check()}
      >
        {report?.checking || checking
          ? translate("health.checking")
          : translate("ui.catalog.providerhealth.check-now")}
      </button>
      {waiting && (
        <small>
          {translate(
            "ui.catalog.providerhealth.one-manual-check-every-15-seconds-provider",
          )}
        </small>
      )}
      <p className="management-hint">
        {translate(
          "ui.catalog.providerhealth.shows-catalog-api-status-independent-of-cover",
        )}
      </p>
      {error && <p role="alert">{displayBackend(error)}</p>}
    </section>
  );
}

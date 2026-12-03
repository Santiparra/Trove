import { isLanguage, languages, useLanguage } from "../i18n/LanguageProvider";

export default function LanguagePanel() {
  const { language, t, status, error, retry, change } = useLanguage();
  return (
    <section
      className="settings-card"
      aria-labelledby="language-title"
      aria-busy={status === "loading" || status === "saving"}
    >
      <h2 id="language-title">{t("language.title")}</h2>
      <p id="language-description">{t("language.description")}</p>
      <label>
        {t("language.title")}{" "}
        <select
          value={language}
          aria-describedby="language-description"
          disabled={status !== "ready"}
          onChange={(event) => {
            const value = event.target.value;
            if (isLanguage(value)) void change(value);
          }}
        >
          {Object.entries(languages).map(([id, name]) => (
            <option key={id} lang={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{t(error)}</p>}
      {status === "unavailable" && (
        <button type="button" className="secondary" onClick={retry}>
          {t("language.retry")}
        </button>
      )}
    </section>
  );
}

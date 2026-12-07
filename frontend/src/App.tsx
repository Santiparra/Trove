import { useBackendText } from "./i18n/useBackendText";
import { choiceLabel, useInterfaceLocale } from "./i18n/LanguageProvider";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { BookOrder } from "./books/listOrder";
import ClassificationFilters, {
  emptyTerms,
  hasTerms,
  type TermFilters,
} from "./catalog/ClassificationFilters";
import * as Library from "../bindings/github.com/Santiparra/Trove/internal/desktop/library";
import type {
  Info,
  CatalogPreview,
  CatalogState,
} from "../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import type { Work } from "../bindings/github.com/Santiparra/Trove/internal/catalog/models";
import type {
  Book,
  Dashboard,
  Input,
  Series,
} from "../bindings/github.com/Santiparra/Trove/internal/books/models";
import Icon, { type IconName } from "./components/Icon";
import BookPortal from "./books/BookPortal";
import BookList from "./books/BookList";
import BookDetails from "./books/BookDetails";
import BookEditor from "./books/BookEditor";
import BookSearch from "./books/BookSearch";
import DeleteDialog from "./books/DeleteDialog";
import {
  errorMessage,
  labelFor,
  representedInLibrary,
} from "./books/presentation";
import BackupControl, { useBackupStatus } from "./backup/BackupControl";
import BackupPanel from "./backup/BackupPanel";
import { readingSection, readingLabels } from "./books/readingMedia";
import CatalogPage from "./catalog/CatalogPage";
import * as Catalog from "../bindings/github.com/Santiparra/Trove/internal/desktop/catalog";
import CatalogControl, { CatalogKeyIndicator } from "./catalog/CatalogControl";
import ProviderHealth, {
  ProviderHealthIndicator,
  useProviderHealth,
} from "./catalog/ProviderHealth";
import SuccessToast from "./components/SuccessToast";
import SettingsPage, { type SettingsSection } from "./settings/SettingsPage";
import LanguagePanel from "./settings/LanguagePanel";
import { LanguageProvider, useLanguage } from "./i18n/LanguageProvider";
import MetadataRefreshPanel from "./settings/MetadataRefreshPanel";
import EditionPicker from "./catalog/EditionPicker";

const NovelWorkspace = lazy(() => import("./novels/NovelWorkspace"));
const ManhwaWorkspace = lazy(() => import("./manhwa/ManhwaWorkspace"));
const MangaWorkspace = lazy(() => import("./manga/MangaWorkspace"));
const AnimeWorkspace = lazy(() => import("./anime/AnimeWorkspace"));
const ImportersPanel = lazy(() => import("./settings/ImportersPanel"));

type View =
  | "portal"
  | "list"
  | "series"
  | "detail"
  | "create"
  | "edit"
  | "catalog";

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}

function AppContent() {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();
  const media: { key: string; label: string; icon: IconName }[] = [
    { key: "books", label: translate("ui.app.books"), icon: "books" },
    { key: "novels", label: translate("ui.app.light-novels"), icon: "novels" },
    { key: "anime", label: "Anime", icon: "anime" },
    { key: "manga", label: "Manga", icon: "manga" },
    { key: "manhwa", label: "Manhwa", icon: "manhwa" },
    { key: "tv", label: translate("ui.app.tv-shows"), icon: "tv" },
    { key: "movies", label: translate("ui.app.movies"), icon: "movies" },
  ];

  const { t } = useLanguage();
  const [section, setSection] = useState("books");
  const reader = readingSection(section);
  const currentMedium = reader?.medium || "books";
  const labels = readingLabels(currentMedium, language);
  const [view, setView] = useState<View>("portal");
  const [catalogTarget, setCatalogTarget] = useState<Book | null>(null);
  const [catalogPreview, setCatalogPreview] = useState<CatalogPreview | null>(
    null,
  );
  const [catalogState, setCatalogState] = useState<CatalogState | null>(null);
  const [showEditions, setShowEditions] = useState(false);
  const [remoteWorks, setRemoteWorks] = useState<Work[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState("");
  const [catalogReturn, setCatalogReturn] = useState<
    "portal" | "list" | "series" | "detail"
  >("portal");
  const [returnTo, setReturnTo] = useState<"portal" | "list" | "series">(
    "portal",
  );
  const [info, setInfo] = useState<Info | null>(null);
  const [summary, setSummary] = useState<Dashboard | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [selectedSeries, setSelectedSeries] = useState<Series | null>(null);
  const [status, setStatus] = useState("");
  const [bookOrder, setBookOrder] = useState<BookOrder | null>(null);
  const [terms, setTerms] = useState<TermFilters>(emptyTerms);
  const filtering = hasTerms(terms);
  const [availableTerms, setAvailableTerms] = useState<TermFilters>(emptyTerms);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNoticeValue] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const noticeSequence = useRef(0);
  function setNotice(message: string) {
    setNoticeValue(message ? { id: ++noticeSequence.current, message } : null);
  }
  const [localOnly, setLocalOnly] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("backups");
  const backup = useBackupStatus();
  const providerHealth = useProviderHealth(!!catalogState?.configured);
  const reportedLocalOnly = providerHealth.report?.localOnly;
  useEffect(() => {
    if (reportedLocalOnly !== undefined) setLocalOnly(!!reportedLocalOnly);
  }, [reportedLocalOnly]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Book | null>(null);
  const [dirty, setDirty] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);
  const [showStorage, setShowStorage] = useState(false);
  const editing = view === "create" || view === "edit";
  useEffect(() => {
    Catalog.State()
      .then(setCatalogState)
      .catch(() => setCatalogState(null));
  }, []);
  useEffect(() => {
    setRemoteWorks([]);
    setRemoteError("");
    if (
      (view !== "list" && view !== "series") ||
      currentMedium !== "books" ||
      query.trim().length < 2 ||
      status ||
      filtering ||
      !catalogState?.configured ||
      localOnly
    ) {
      setRemoteLoading(false);
      return;
    }
    let active = true;
    setRemoteLoading(true);
    const timer = setTimeout(() => {
      Catalog.Search(query)
        .then((result) => {
          if (active) setRemoteWorks(result.works || []);
        })
        .catch((reason) => {
          if (active) setRemoteError(errorMessage(reason));
        })
        .finally(() => {
          if (active) setRemoteLoading(false);
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    view,
    query,
    currentMedium,
    status,
    filtering,
    catalogState?.configured,
    localOnly,
  ]);

  useEffect(() => {
    let active = true;
    if (!reader) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    setLoading(true);
    Promise.all([
      Library.Info(),
      currentMedium === "books"
        ? Library.Dashboard(currentMedium)
        : Promise.resolve(null),
      currentMedium === "books"
        ? Library.ListSeries(currentMedium)
        : Promise.resolve([]),
    ])
      .then(([appInfo, overview, groups]) => {
        if (!active) return;
        setInfo(appInfo);
        setSummary(overview);
        setSeries(groups);
        setLoadError("");
      })
      .catch((error) => {
        if (active) setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision, reader?.medium]);

  useEffect(() => {
    if (!reader || (view !== "list" && view !== "series")) return;
    let active = true;
    setListLoading(true);
    setListError("");
    const timer = setTimeout(() => {
      (view === "series" && selectedSeries
        ? Library.ListSeriesBooks(selectedSeries.id, currentMedium)
        : filtering
          ? Library.FilterBooks(query, currentMedium, terms).then(
              ({ items, available }) => {
                if (active) setAvailableTerms(available);
                return items;
              },
            )
          : Library.ListBooks(query, status, currentMedium)
      )
        .then((items) => {
          if (active) {
            setBooks(items);
            setListError("");
          }
        })
        .catch((error) => {
          if (active) {
            setBooks([]);
            setListError(errorMessage(error));
          }
        })
        .finally(() => {
          if (active) setListLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [view, query, status, revision, terms, selectedSeries, reader?.medium]);

  const canLeave = () =>
    !dirty ||
    window.confirm(translate("ui.app.you-have-unsaved-changes-discard-them"));
  function clearMessages() {
    setActionError("");
    setNotice("");
  }
  function navigate(key: string, target?: SettingsSection) {
    if (busy || deleteTarget || !canLeave()) return;
    if (target) setSettingsSection(target);
    if (key === "settings" && section === "settings") return;
    setSection(key);
    setTerms(emptyTerms);
    setSummary(null);
    setBooks([]);
    setSeries([]);
    setLoadError("");
    setListError("");
    setRevision((value) => value + 1);
    setView("portal");
    setSelected(null);
    setShowEditions(false);
    setCatalogPreview(null);
    setQuery("");
    setSearchText("");
    setSelectedSeries(null);
    setStatus("");
    setDirty(false);
    clearMessages();
  }
  function backupRestored() {
    setSummary(null);
    setBooks([]);
    setSeries([]);
    setLoading(true);
    setDirty(false);
    setSelected(null);
    setCatalogPreview(null);
    setCatalogTarget(null);
    setShowEditions(false);
    setSelectedSeries(null);
    setQuery("");
    setSearchText("");
    setStatus("");
    setView("portal");
    setReturnTo("portal");
    setActionError("");
    setNotice(translate("ui.app.library-restored-from-backup"));
    setRevision((value) => value + 1);
  }
  function openList(value: string) {
    if (busy || !canLeave()) return;
    setTerms(emptyTerms);
    setStatus(value);
    setQuery("");
    setSearchText("");
    setSelectedSeries(null);
    setDirty(false);
    setView("list");
    setReturnTo("list");
    setSelected(null);
    clearMessages();
  }
  async function openBook(book: Pick<Book, "id">) {
    if (busy || !canLeave()) return;
    setBusy(true);
    clearMessages();
    try {
      const current = await Library.GetBook(book.id, currentMedium);
      setSelected(current);
      setShowEditions(false);
      setReturnTo(
        view === "series" ? "series" : view === "list" ? "list" : "portal",
      );
      setDirty(false);
      setView("detail");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  function openEditor(book: Book | null) {
    if (busy || !canLeave()) return;
    if (!book)
      setReturnTo(
        view === "series" ? "series" : view === "list" ? "list" : "portal",
      );
    setSelected(book);
    setDirty(false);
    setView(book ? "edit" : "create");
    clearMessages();
  }
  function cancelEditor() {
    if (busy || !canLeave()) return;
    setDirty(false);
    setView(view === "edit" ? "detail" : returnTo);
    clearMessages();
  }
  async function openCandidate(work: Work, target: Book | null = null) {
    if (currentMedium !== "books" || busy) return;
    setBusy(true);
    clearMessages();
    try {
      const preview = await (work.matchedEditionId
        ? Catalog.Preview(work.matchedEditionId)
        : Catalog.OpenWork(work.id));
      showCatalogPreview(preview, target);
    } catch (reason) {
      setActionError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function openEdition(id: string, target: Book | null) {
    if (busy) return;
    setBusy(true);
    clearMessages();
    try {
      showCatalogPreview(await Catalog.Preview(id), target);
    } catch (reason) {
      setActionError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  function showCatalogPreview(preview: CatalogPreview, target: Book | null) {
    if (
      view === "detail" &&
      preview.match?.kind === "existing" &&
      preview.match.book.id === selected?.id
    ) {
      setShowEditions(false);
      return;
    }
    if (!canLeave()) return;
    if (view !== "catalog" && view !== "detail")
      setReturnTo(
        view === "series" ? "series" : view === "list" ? "list" : "portal",
      );
    if (preview.match?.kind === "existing") {
      setSelected(preview.match.book);
      setView("detail");
      setDirty(false);
      setShowEditions(false);
      return;
    }
    setCatalogTarget(target);
    setCatalogPreview(preview);
    setCatalogReturn(
      view === "detail"
        ? "detail"
        : view === "series"
          ? "series"
          : view === "list"
            ? "list"
            : "portal",
    );
    setDirty(false);
    clearMessages();
    setView("catalog");
    setShowEditions(false);
  }
  async function save(input: Input) {
    setBusy(true);
    clearMessages();
    try {
      const result = await Library.SaveBook(input);
      setSelected(result);
      setDirty(false);
      setView("detail");
      setRevision((value) => value + 1);
      setNotice(
        translate("ui.app.saved-to-the-local-library", labels.itemName),
      );
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function changeStatus(book: Book, value: string) {
    if (busy || value === book.cycle.status) return;
    setBusy(true);
    clearMessages();
    try {
      const result = await Library.ChangeBookStatus(
        book.id,
        value,
        currentMedium,
      );
      if (selected?.id === result.id) setSelected(result);
      setRevision((current) => current + 1);
      setNotice(translate("ui.app.reading-status-updated"));
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  function requestDelete(book: Book) {
    clearMessages();
    setDeleteTarget(book);
  }
  function openSeries(value: Series) {
    if (busy || !canLeave()) return;
    setBookOrder(null);
    setTerms(emptyTerms);
    setSelectedSeries(value);
    setSelected(null);
    setView("series");
    setReturnTo("series");
    setDirty(false);
    setStatus("");
    setQuery(value.name);
    setSearchText(value.name);
    clearMessages();
  }
  function allSearchResults(value: string) {
    if (busy || !canLeave()) return;
    if (view !== "list") setTerms(emptyTerms);
    setQuery(value);
    setSearchText(value);
    setStatus("");
    setSelectedSeries(null);
    setView("list");
    setReturnTo("list");
    setDirty(false);
    clearMessages();
  }
  function filterBookTerm(kind: keyof TermFilters, name: string) {
    if (busy || !canLeave()) return;
    if (returnTo !== "list" || !filtering) {
      setQuery("");
      setSearchText("");
    }
    setTerms((current) => ({
      ...current,
      [kind]: current[kind].includes(name)
        ? current[kind]
        : [...current[kind], name],
    }));
    setStatus("");
    setSelectedSeries(null);
    setSelected(null);
    setDirty(false);
    setView("list");
    setReturnTo("list");
    clearMessages();
  }
  async function updatePersonal(
    operation: () => PromiseLike<Book>,
    message: string,
  ) {
    if (busy) return false;
    setBusy(true);
    clearMessages();
    try {
      const result = await operation();
      setSelected((current) => (current?.id === result.id ? result : current));
      setRevision((value) => value + 1);
      setNotice(message);
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function confirmDelete() {
    if (!deleteTarget || busy) return;
    setBusy(true);
    setActionError("");
    try {
      await Library.DeleteBook(deleteTarget.id, currentMedium);
      if (selected?.id === deleteTarget.id) {
        setSelected(null);
        setView(returnTo);
        setDirty(false);
      }
      setDeleteTarget(null);
      setRevision((value) => value + 1);
      setNotice(translate("ui.app.deleted-from-this-library", labels.itemName));
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const activeLabel =
    section === "settings"
      ? t("settings.title")
      : media.find((item) => item.key === section)?.label;
  const title =
    view === "series"
      ? selectedSeries?.name || translate("ui.app.series")
      : view === "list"
        ? status && info
          ? labelFor(info.statuses, status, language)
          : query
            ? translate("ui.app.results-for", query)
            : translate("ui.app.all-2", labels.plural)
        : labels.title;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">t.</span>
          <div>
            Trove<small>{translate("ui.app.your-universe-in-order")}</small>
          </div>
        </div>
        <p className="nav-caption">{translate("ui.app.library")}</p>
        <nav aria-label={translate("ui.app.media")}>
          {media.map((item) => (
            <button
              key={item.key}
              className={`nav-item ${section === item.key ? "active" : ""}`}
              aria-current={section === item.key ? "page" : undefined}
              onClick={() => navigate(item.key)}
              disabled={busy || !!deleteTarget}
            >
              <Icon name={item.icon} />
              {item.label}
              {readingSection(item.key) && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className={`nav-item sidebar-settings ${section === "settings" ? "active" : ""}`}
            aria-current={section === "settings" ? "page" : undefined}
            disabled={busy || !!deleteTarget}
            onClick={() => navigate("settings")}
          >
            <Icon name="settings" /> {t("settings.title")}
          </button>
          <div className="sidebar-local-note">
            <span className="connection-dot" />
            {translate("ui.app.everything-stays-on-your-pc")}
            <small>{translate("ui.app.local-library-optional-catalog")}</small>
          </div>
        </div>
      </aside>
      <main
        className={`main-area ${reader && view === "portal" ? "portal-main" : ""}`}
      >
        <header className="topbar">
          <span>
            {translate("ui.app.library-2")}{" "}
            <span className="breadcrumb">/</span>
            <button
              className="breadcrumb-button"
              onClick={() => navigate(section)}
              disabled={busy || !!deleteTarget}
            >
              {activeLabel}
            </button>
            {reader && view !== "portal" && (
              <>
                <span className="breadcrumb">/</span>
                <strong>
                  {editing
                    ? view === "create"
                      ? translate("ui.app.add")
                      : translate("ui.app.edit")
                    : view === "catalog" || view === "detail"
                      ? translate("ui.app.details")
                      : title}
                </strong>
              </>
            )}
          </span>
          <div className="topbar-actions">
            <ProviderHealthIndicator
              disabled={busy || !!deleteTarget}
              report={providerHealth.report}
              onOpen={() => navigate("settings", "providers")}
            />
            <CatalogKeyIndicator
              state={catalogState}
              disabled={busy || !!deleteTarget}
              onOpen={() => navigate("settings", "keys")}
            />
            <BackupControl
              state={backup.state}
              unavailable={backup.unavailable}
              disabled={busy || !!deleteTarget}
              onOpen={() => navigate("settings", "backups")}
            />
            <button
              className="profile-tag"
              onClick={() => setShowStorage(!showStorage)}
              aria-expanded={showStorage}
            >
              <span className="connection-dot" />
              {info?.profile === "habitual"
                ? translate("ui.app.regular-use")
                : info?.profile === "test"
                  ? translate("ui.app.test-unpublished")
                  : "DESARROLLO"}
              <span aria-hidden="true"> ⓘ</span>
            </button>
          </div>
        </header>
        {showStorage && (
          <div className="storage-panel">
            <strong>{translate("ui.app.local-storage")}</strong>
            <code>{info?.dataDir ?? "Cargando…"}</code>
            <span>
              {translate("ui.app.version")} {info?.version ?? "…"}{" "}
              {translate("ui.app.revision")}{" "}
              {info?.revision?.slice(0, 12) ?? "…"} · Build:{" "}
              {info?.buildID ?? "…"}{" "}
              {translate("ui.app.sqlite-configure-backups-in-settings-backups")}
            </span>
          </div>
        )}
        {loadError && (
          <div className="error-banner page-error" role="alert">
            {displayBackend(loadError)}
            <button onClick={() => setRevision((value) => value + 1)}>
              {translate("ui.app.retry")}
            </button>
          </div>
        )}
        {notice && (
          <SuccessToast
            key={`notice:${notice.id}`}
            message={displayBackend(notice.message)}
            onDismiss={() => setNotice("")}
          />
        )}
        {actionError && !editing && !deleteTarget && (
          <div className="error-banner page-error" role="alert">
            {displayBackend(actionError)}
          </div>
        )}
        <Suspense
          fallback={
            <p className="loading-message" role="status">
              {translate("ui.app.loading-your-library")}
            </p>
          }
        >
          {section === "settings" ? (
            <SettingsPage
              section={settingsSection}
              disabled={busy}
              onSelect={(target) => navigate("settings", target)}
            >
              {settingsSection === "backups" && (
                <BackupPanel
                  state={backup.state}
                  onState={backup.setState}
                  onBusy={setBusy}
                  onRestored={backupRestored}
                  onNotice={setNotice}
                />
              )}
              {settingsSection === "keys" && (
                <CatalogControl
                  state={catalogState}
                  onState={setCatalogState}
                  disabled={busy}
                  onBusy={setBusy}
                />
              )}
              {settingsSection === "providers" && (
                <ProviderHealth health={providerHealth} disabled={busy} />
              )}
              {settingsSection === "importers" && (
                <ImportersPanel
                  key={revision}
                  busy={busy}
                  onBusy={setBusy}
                  localOnly={localOnly}
                />
              )}
              {settingsSection === "metadata" && (
                <MetadataRefreshPanel localOnly={localOnly} />
              )}
              {settingsSection === "language" && <LanguagePanel />}
            </SettingsPage>
          ) : section === "anime" ? (
            <AnimeWorkspace
              key={revision}
              localOnly={localOnly}
              onBusy={setBusy}
              onDirty={setDirty}
              canLeave={canLeave}
            />
          ) : section === "manga" ? (
            <MangaWorkspace
              localOnly={localOnly}
              key={revision}
              canLeave={canLeave}
              onBusy={setBusy}
              onDirty={setDirty}
            />
          ) : section === "manhwa" ? (
            <ManhwaWorkspace
              localOnly={localOnly}
              key={revision}
              canLeave={canLeave}
              onBusy={setBusy}
              onDirty={setDirty}
            />
          ) : !reader ? (
            <section className="construction">
              <span className="construction-icon">
                <Icon
                  name={media.find((item) => item.key === section)!.icon}
                  size={52}
                />
              </span>
              <p className="eyebrow">{translate("ui.app.coming-to-trove")}</p>
              <h1>{activeLabel}</h1>
              <h2>{translate("ui.app.under-construction")}</h2>
              <p>
                {translate("ui.app.this-section-is-reserved-for-future-use")}
                <br />
                {translate("ui.app.in-the-meantime-you-can-use-the")}
              </p>
              <button className="primary" onClick={() => navigate("books")}>
                {translate("ui.app.go-to-books")}{" "}
                <Icon name="chevron" size={16} />
              </button>
            </section>
          ) : currentMedium === "light-novels" ? (
            info ? (
              <NovelWorkspace
                localOnly={localOnly}
                key={`novels:${revision}`}
                info={info}
                onBusy={setBusy}
                onDirty={setDirty}
                canLeave={canLeave}
                onNotice={setNotice}
              />
            ) : (
              <p role="status">
                {translate("ui.app.loading-the-light-novels-library")}
              </p>
            )
          ) : (
            <>
              {(view === "portal" || view === "list" || view === "series") && (
                <>
                  {(view === "list" || view === "series") && (
                    <div className="list-navigation">
                      <button
                        className="back-link list-back"
                        onClick={() => navigate(section)}
                      >
                        <Icon name="arrow" size={17} />{" "}
                        {translate("ui.app.back-to-overview")}
                      </button>
                      {view === "list" && !filtering && (
                        <nav
                          className="status-tabs"
                          aria-label={translate("ui.app.reading-statuses")}
                        >
                          <button
                            aria-pressed={status === ""}
                            onClick={() => setStatus("")}
                            disabled={busy}
                          >
                            {translate("ui.app.all")}
                          </button>
                          {info?.statuses.map((option) => (
                            <button
                              key={option.value}
                              aria-pressed={status === option.value}
                              onClick={() => setStatus(option.value)}
                              disabled={busy}
                            >
                              {choiceLabel(
                                language,
                                "status",
                                option.value,
                                option.label,
                              )}
                            </button>
                          ))}
                        </nav>
                      )}
                    </div>
                  )}
                  <section className="page-heading">
                    <div>
                      <h1>
                        {title}
                        <span className="heading-dot">.</span>
                      </h1>
                    </div>
                    <div className="catalog-actions">
                      <button
                        className="primary"
                        onClick={() => openEditor(null)}
                        disabled={!info || busy}
                      >
                        <Icon name="plus" size={17} /> {labels.add}
                      </button>
                    </div>
                  </section>
                  <div className="library-toolbar reading-list-toolbar">
                    <BookSearch
                      medium={currentMedium}
                      value={searchText}
                      disabled={busy}
                      onChange={(value) => {
                        setSearchText(value);
                        if (!value.trim() && view === "list") setQuery("");
                      }}
                      onBook={openBook}
                      configured={!!catalogState?.configured}
                      localOnly={localOnly || filtering}
                      onWork={(work) => void openCandidate(work)}
                      onAll={allSearchResults}
                    />
                    {view === "list" && (
                      <ClassificationFilters
                        value={terms}
                        available={filtering ? availableTerms : undefined}
                        onChange={(next) => {
                          setTerms(next);
                          if (hasTerms(next)) setStatus("");
                        }}
                        classifications={
                          filtering
                            ? undefined
                            : books.map((book) => book.effectiveClassification)
                        }
                        busy={busy || listLoading}
                      />
                    )}
                    <button
                      className="quiet refresh-button"
                      onClick={() => setRevision((value) => value + 1)}
                      disabled={loading || listLoading || busy}
                    >
                      <Icon name="refresh" size={16} />{" "}
                      {translate("ui.app.refresh")}
                    </button>
                    <span className="library-count">
                      {view === "list" || view === "series"
                        ? listLoading
                          ? "Cargando…"
                          : translate("ui.app.results", books.length)
                        : loading
                          ? "Actualizando…"
                          : translate("ui.app.overview")}
                    </span>
                  </div>
                </>
              )}
              {view === "portal" && summary && info && (
                <BookPortal
                  summary={summary}
                  statuses={info.statuses}
                  busy={busy || loading}
                  onList={openList}
                  onBook={openBook}
                />
              )}
              {view === "portal" && !summary && !loadError && (
                <p className="loading-message" role="status">
                  {translate("ui.app.loading-your-library")}
                </p>
              )}
              {(view === "list" || view === "series") && (
                <>
                  {listError && (
                    <div className="error-banner" role="alert">
                      {displayBackend(listError)}
                      <button onClick={() => setRevision((value) => value + 1)}>
                        {translate("ui.app.retry")}
                      </button>
                    </div>
                  )}
                  {!listError && filtering && !listLoading && !books.length && (
                    <p className="empty-state">
                      {translate("ui.app.no-books-match-these-filters")}
                    </p>
                  )}
                  {!listError &&
                    (!filtering || listLoading || !!books.length) && (
                      <BookList
                        order={bookOrder}
                        onOrder={setBookOrder}
                        compactEmpty={
                          !!query && currentMedium === "books" && !status
                        }
                        medium={currentMedium}
                        books={books}
                        statuses={info?.statuses ?? []}
                        busy={busy || listLoading}
                        loading={listLoading}
                        onBook={openBook}
                        onStatus={changeStatus}
                        onDelete={requestDelete}
                        onCreate={() => openEditor(null)}
                        onSeries={openSeries}
                      />
                    )}
                  {query &&
                    currentMedium === "books" &&
                    !status &&
                    !filtering && (
                      <section
                        className="catalog-results"
                        aria-label={translate("ui.app.catalog-results")}
                      >
                        {remoteLoading && (
                          <p role="status">
                            {translate("ui.app.searching-hardcover")}
                          </p>
                        )}
                        {remoteError && (
                          <p role="alert">{displayBackend(remoteError)}</p>
                        )}
                        {remoteWorks
                          .filter((work) => !representedInLibrary(work, books))
                          .map((work) => (
                            <button
                              key={work.id}
                              className="catalog-work"
                              disabled={busy}
                              onClick={() => void openCandidate(work)}
                            >
                              <span>
                                <strong>{work.title}</strong>
                                <small>{work.authors?.join(" · ")}</small>
                              </span>
                              <Icon name="chevron" size={17} />
                            </button>
                          ))}
                      </section>
                    )}
                </>
              )}
              {view === "catalog" &&
                currentMedium === "books" &&
                catalogPreview &&
                info && (
                  <CatalogPage
                    key={catalogPreview.token}
                    initial={catalogPreview}
                    info={info}
                    configured={!!catalogState?.configured}
                    localOnly={localOnly}
                    target={catalogTarget}
                    onSearch={allSearchResults}
                    onBusy={setBusy}
                    onBack={() => {
                      setView(catalogReturn);
                      clearMessages();
                    }}
                    onDone={(book, message) => {
                      setSelected(book);
                      setDirty(false);
                      setView("detail");
                      if (catalogReturn !== "detail")
                        setReturnTo(catalogReturn);
                      setRevision((value) => value + 1);
                      setNotice(message);
                    }}
                  />
                )}
              {view === "detail" && selected && info && (
                <BookDetails
                  onFilterTerm={filterBookTerm}
                  localOnly={localOnly}
                  book={selected}
                  info={info}
                  busy={busy}
                  onBack={() => {
                    if (busy || !canLeave()) return;
                    setView(returnTo);
                    setDirty(false);
                    clearMessages();
                  }}
                  onEdit={() => openEditor(selected)}
                  onDelete={requestDelete}
                  onStatus={changeStatus}
                  onSeries={openSeries}
                  onReading={(input) =>
                    updatePersonal(
                      () =>
                        Library.SaveBookReading(
                          selected.id,
                          currentMedium,
                          input,
                        ),
                      translate(
                        "ui.app.reading-saved-the-rest-of-your-history",
                      ),
                    )
                  }
                  onClassification={(input) =>
                    updatePersonal(
                      () =>
                        Library.SetBookClassification(
                          selected.id,
                          currentMedium,
                          input,
                        ),
                      translate("ui.app.classification-saved"),
                    )
                  }
                  onReread={() =>
                    void updatePersonal(
                      () => Library.RereadBook(selected.id, currentMedium),
                      translate(
                        "ui.app.reread-started-the-previous-reading-remains-in",
                      ),
                    )
                  }
                  onSearch={allSearchResults}
                  onFavorite={(book, value) =>
                    void updatePersonal(
                      () =>
                        Library.SetBookFavorite(book.id, value, currentMedium),
                      translate("ui.app.favorite-updated"),
                    )
                  }
                  onOwned={(book, value) =>
                    void updatePersonal(
                      () => Library.SetBookOwned(book.id, value, currentMedium),
                      translate("ui.app.ownership-updated"),
                    )
                  }
                  onNotes={(book, notes) =>
                    updatePersonal(
                      () =>
                        Library.SaveBookNotes(book.id, notes, currentMedium),
                      translate("ui.app.notes-saved"),
                    )
                  }
                  onDirty={setDirty}
                  onCatalog={() => setShowEditions((value) => !value)}
                  editions={
                    showEditions ? (
                      <EditionPicker
                        configured={!!catalogState?.configured}
                        localOnly={localOnly}
                        workID={selected.edition.catalog?.work.id}
                        disabled={busy}
                        onClose={() => setShowEditions(false)}
                        onEdition={(id) => void openEdition(id, selected)}
                        onWork={(work) => void openCandidate(work, selected)}
                      />
                    ) : null
                  }
                  onRefresh={() =>
                    void updatePersonal(
                      () => Catalog.Refresh(selected.id),
                      translate("ui.app.catalog-metadata-refreshed"),
                    )
                  }
                  onUnlink={() => {
                    if (
                      window.confirm(
                        translate(
                          "ui.app.remove-the-catalog-link-and-its-metadata",
                        ),
                      )
                    )
                      void updatePersonal(
                        () => Catalog.Unlink(selected.id),
                        translate(
                          "ui.app.link-removed-your-personal-data-was-kept",
                        ),
                      );
                  }}
                />
              )}
              {editing && info && (
                <BookEditor
                  key={`${currentMedium}:${view === "edit" ? selected?.id : "new"}`}
                  medium={currentMedium}
                  book={view === "edit" ? selected : null}
                  info={info}
                  series={series}
                  busy={busy}
                  error={displayBackend(actionError)}
                  onCancel={cancelEditor}
                  onSave={save}
                  onDirty={setDirty}
                />
              )}
              <footer className="page-footer">
                <span>{translate("ui.app.your-library-belongs-to-you")}</span>
                <span>
                  {translate("ui.app.stored-locally-in-sqlite")}{" "}
                  <span className="connection-dot" />
                </span>
              </footer>
            </>
          )}
        </Suspense>
      </main>
      {deleteTarget && (
        <DeleteDialog
          book={deleteTarget}
          busy={busy}
          error={displayBackend(actionError)}
          onCancel={() => {
            if (!busy) {
              setDeleteTarget(null);
              setActionError("");
            }
          }}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}

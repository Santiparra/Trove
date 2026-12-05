import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import * as Novels from "../../bindings/github.com/Santiparra/Trove/internal/desktop/novels";
import type {
  Novel,
  Volume,
  Input,
  Dashboard,
} from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import type { Book } from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type {
  Info,
  NovelPreview,
} from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import BookProfile from "../books/BookProfile";
import ReadingHistory from "../books/ReadingHistory";
import ClassificationEditor from "../catalog/ClassificationEditor";
import ClassificationFilters, {
  emptyTerms,
  hasTerms,
  type TermFilters,
} from "../catalog/ClassificationFilters";
import { orderNovels, type NovelOrder, type NovelColumn } from "./listOrder";
import type { ProfileTab } from "../components/ProfileTabs";
import RatingEditor, {
  ExternalRating,
  ratingLabel,
} from "../books/RatingEditor";
import { dateLabel, errorMessage } from "../books/presentation";
import NovelEditor from "./NovelEditor";
import ReadingGapDialog, { missingEarlier } from "./ReadingGapDialog";
import VolumeEditor from "./VolumeEditor";
import Icon from "../components/Icon";
import type {
  Candidate,
  SearchResult,
} from "../../bindings/github.com/Santiparra/Trove/internal/novelcatalog/models";
import NovelSearch from "./NovelSearch";
import CatalogNovel, { PublicationSources } from "./CatalogNovel";
import {
  representedNovel,
  volumeLabel,
  novelColors,
  novelStatusLabel,
  novelCoverURL,
} from "./presentation";
import NovelPortal, { NovelCover } from "./NovelPortal";
import VolumeGallery from "./VolumeGallery";
import DeleteDialog from "../books/DeleteDialog";
import {
  Series,
  Publication,
} from "../../bindings/github.com/Santiparra/Trove/internal/novelcatalog/models";

function progress(n: Novel) {
  return `${n.completed ?? "?"}/${progressTotal(n) ?? "?"}`;
}
function currentRun(n: Novel) {
  return n.readings?.find((r) => r.id === n.activeRunID);
}
function progressTotal(n: Novel) {
  return currentRun(n)?.volumeIDs.length ?? n.total;
}
function lastNumber(n: Novel) {
  const run = currentRun(n);
  if (run)
    return (
      n.volumes.find(
        (v) => v.id === run.volumeIDs[Math.max(0, (n.completed || 0) - 1)],
      )?.number || 0
    );
  return n.completed || 0;
}
function nextNumber(n: Novel) {
  if (n.activeVolumeID)
    return n.volumes.find((v) => v.id === n.activeVolumeID)?.number || 0;
  const run = currentRun(n);
  if (run)
    return n.status === "read" || n.completed == null
      ? 0
      : n.volumes.find((v) => v.id === run.volumeIDs[n.completed!])?.number ||
          0;
  return n.completed == null ||
    n.status === "read" ||
    (n.total != null && n.completed >= n.total)
    ? 0
    : n.completed + 1;
}
function asInput(n: Novel): Input {
  return {
    id: n.id,
    title: n.title,
    authors: n.authors,
    status: n.status,
    total: n.total,
    completed: n.completed,
    notes: n.notes,
    favorite: n.favorite,
    addedOn: n.addedOn,
  };
}

export default function NovelWorkspace({
  info: baseInfo,
  onBusy,
  onDirty,
  canLeave,
  onNotice,
  localOnly = false,
}: {
  info: Info;
  onBusy: (value: boolean) => void;
  onDirty: (value: boolean) => void;
  canLeave: () => boolean;
  onNotice: (message: string) => void;
  localOnly?: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();
  const info = {
    ...baseInfo,
    statuses: baseInfo.statuses.flatMap((option) =>
      option.value === "read"
        ? [{ value: "caught-up", label: translate("novel.caughtUp") }, option]
        : [option],
    ),
  };

  const [items, setItems] = useState<Novel[]>([]);
  const [selected, setSelected] = useState<Novel | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [terms, setTerms] = useState<TermFilters>(emptyTerms);
  const [availableTerms, setAvailableTerms] = useState<TermFilters>(emptyTerms);
  const [order, setOrder] = useState<NovelOrder>({
    column: "title",
    direction: "ascending",
  });
  const filtering = hasTerms(terms);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [volumeEdit, setVolumeEdit] = useState<{
    volume: Volume | null;
    number: number;
  } | null>(null);
  const [notes, setNotes] = useState("");
  const [readingDirty, setReadingDirty] = useState(false);
  const [runDirty, setRunDirty] = useState(false);
  const [classificationDirty, setClassificationDirty] = useState(false);
  const [volumeClassificationDirty, setVolumeClassificationDirty] =
    useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [rereadSelection, setRereadSelection] = useState<string[] | null>(null);
  const [all, setAll] = useState(false);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [portalError, setPortalError] = useState("");
  const [confirmation, setConfirmation] = useState<
    { kind: "delete" } | { kind: "complete"; count: number } | null
  >(null);
  const [gap, setGap] = useState<{
    missing: number[];
    resolve: (choice: boolean | null) => void;
  } | null>(null);
  function chooseGap(missing: number[]) {
    if (!missing.length) return Promise.resolve(false);
    return new Promise<boolean | null>((resolve) =>
      setGap({ missing, resolve }),
    );
  }
  function settleGap(choice: boolean | null) {
    setGap(null);
    gap?.resolve(choice);
  }
  const gapDialog = gap && (
    <ReadingGapDialog
      missing={gap.missing}
      busy={busy}
      error=""
      onCancel={() => settleGap(null)}
      onChoose={settleGap}
    />
  );
  useEffect(() => {
    let active = true;
    setPortalError("");
    Novels.Dashboard()
      .then((value) => {
        if (active) setDashboard(value);
      })
      .catch((reason) => {
        if (active) setPortalError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [revision]);
  const [searchText, setSearchText] = useState("");
  const [authorID, setAuthorID] = useState("");
  const [remote, setRemote] = useState<SearchResult | null>(null);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState("");
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<NovelPreview | null>(null);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState("");
  const browseRequest = useRef(0);
  useEffect(
    () => () => {
      browseRequest.current++;
    },
    [],
  );
  const [linkTarget, setLinkTarget] = useState<Novel | null>(null);
  const [linking, setLinking] = useState(false);
  const [linkQuery, setLinkQuery] = useState("");
  const [viewedNumber, setViewedNumber] = useState<number | null>(null);
  const [metadataError, setMetadataError] = useState("");
  const [metadataLoading, setMetadataLoading] = useState(false);
  const shownNumber = selected
    ? (viewedNumber ??
      (nextNumber(selected) ||
        lastNumber(selected) ||
        selected.volumes[selected.volumes.length - 1]?.number ||
        0))
    : 0;
  useEffect(() => {
    let active = true;
    setRemote(null);
    setRemoteError("");
    setRemoteLoading(false);
    if (
      selected ||
      preview ||
      editing ||
      volumeEdit ||
      localOnly ||
      filtering ||
      query.trim().length < 2 ||
      status
    )
      return;
    setRemoteLoading(true);
    const timer = setTimeout(() => {
      Novels.SearchCatalog(query, authorID, page, "list")
        .then((value) => {
          if (active) setRemote(value);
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
    query,
    authorID,
    page,
    status,
    selected?.id,
    !!preview,
    editing,
    volumeEdit,
    localOnly,
    filtering,
    revision,
  ]);
  useEffect(() => {
    let active = true;
    setMetadataError("");
    setMetadataLoading(false);
    if (
      !selected?.catalog ||
      !shownNumber ||
      selected.volumes.some((v) => v.number === shownNumber && v.catalog) ||
      preview ||
      editing ||
      volumeEdit ||
      localOnly
    )
      return;
    setMetadataLoading(true);
    Novels.RefreshCatalog(selected.id, shownNumber, false)
      .then((value) => {
        if (active) setSelected(value);
      })
      .catch((reason) => {
        if (active) setMetadataError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setMetadataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    selected?.id,
    selected?.catalog?.id,
    shownNumber,
    !!preview,
    editing,
    volumeEdit,
    localOnly,
  ]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const timer = setTimeout(
      () => {
        (filtering
          ? Novels.FilterNovels(query, terms).then(({ items, available }) => {
              if (active) setAvailableTerms(available);
              return items;
            })
          : Novels.List(query, status)
        )
          .then((value) => {
            if (active) setItems(value);
          })
          .catch((reason) => {
            if (active) setError(errorMessage(reason));
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      },
      query ? 140 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, status, terms, revision]);
  useEffect(
    () => setNotes(selected?.notes || ""),
    [selected?.id, selected?.notes],
  );
  useEffect(() => {
    if (!editing && !volumeEdit)
      onDirty(
        (!!selected && notes !== selected.notes) ||
          readingDirty ||
          runDirty ||
          classificationDirty ||
          volumeClassificationDirty,
      );
  }, [
    notes,
    selected?.notes,
    selected?.id,
    editing,
    volumeEdit,
    readingDirty,
    runDirty,
    selected,
    classificationDirty,
    volumeClassificationDirty,
    onDirty,
  ]);
  function leave(action: () => void) {
    if (busy || !canLeave()) return;
    if (
      readingDirty ||
      runDirty ||
      classificationDirty ||
      volumeClassificationDirty
    ) {
      setHistoryRevision((v) => v + 1);
      setReadingDirty(false);
      setRunDirty(false);
      setClassificationDirty(false);
      setVolumeClassificationDirty(false);
    }
    onDirty(false);
    setNotes(selected?.notes || "");
    setError("");
    action();
  }
  async function action(operation: () => PromiseLike<void>) {
    if (busy) return false;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await operation();
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  function commit(n: Novel, message: string, showCurrent = false) {
    setSelected(n);
    setRereadSelection(null);
    if (showCurrent) setViewedNumber(null);
    setEditing(false);
    setVolumeEdit(null);
    setRevision((value) => value + 1);
    onDirty(!editing && !volumeEdit && notes !== n.notes);
    onNotice(message);
  }
  function open(n: Novel) {
    leave(
      () =>
        void action(async () => {
          setSelected(await Novels.Get(n.id));
          setViewedNumber(null);
          setPreview(null);
          setLinking(false);
        }),
    );
  }
  function openByID(id: string, number?: number) {
    leave(
      () =>
        void action(async () => {
          setSelected(await Novels.Get(id));
          setViewedNumber(number ?? null);
          setPreview(null);
          setLinking(false);
        }),
    );
  }
  function list(statusValue: string) {
    leave(() => {
      setTerms(emptyTerms);
      setAll(true);
      setStatus(statusValue);
      setQuery("");
      setSearchText("");
      setAuthorID("");
      setPage(1);
    });
  }
  function adjustProgress(value: number) {
    if (!selected || busy) return;
    if (
      selected.total != null &&
      value === selected.total &&
      selected.status !== "read"
    ) {
      setConfirmation({ kind: "complete", count: value });
      return;
    }
    void action(async () =>
      commit(
        await Novels.SetCompleted(selected.id, value, false),
        translate(
          "ui.novels.novelworkspace.progress-updated-without-changing-dates",
        ),
        true,
      ),
    );
  }
  function search(value: string) {
    leave(() => {
      setTerms(emptyTerms);
      setAuthorID(
        selected?.catalog?.authors.find((author) => author.name === value)
          ?.id || "",
      );
      setSelected(null);
      setPreview(null);
      browseRequest.current++;
      setBrowseLoading(false);
      setLinking(false);
      setViewedNumber(null);
      setQuery(value);
      setSearchText(value);
      setPage(1);
      setStatus("");
      setAll(true);
    });
  }
  function filterNovelTerm(kind: keyof TermFilters, name: string) {
    leave(() => {
      if (!filtering) {
        setQuery("");
        setSearchText("");
      }
      setTerms((current) => ({
        ...current,
        [kind]: current[kind].includes(name)
          ? current[kind]
          : [...current[kind], name],
      }));
      setSelected(null);
      setViewedNumber(null);
      setLinking(false);
      setAuthorID("");
      setStatus("");
      setPage(1);
      setAll(true);
    });
  }
  function allResults(value: string) {
    leave(() => {
      setQuery(value);
      setSearchText(value);
      setPage(1);
      setAll(true);
      setStatus("");
    });
  }
  function candidate(item: Candidate, target: Novel | null = null) {
    leave(() => {
      const request = ++browseRequest.current;
      setBrowseLoading(true);
      setBrowseError("");
      setLinkTarget(target);
      setLinking(false);
      const preferred = target
        ? nextNumber(target) || target.completed || 1
        : 1;
      setPreview({
        token: "",
        series: new Series({
          id: item.id,
          title: item.title,
          originalTitle: item.originalTitle,
          coverURL: item.coverURL,
        }),
        publication: new Publication({ number: preferred }),
        match: { kind: "new", novel: null, message: "" },
      });
      void Novels.BrowseCatalog(
        item.id,
        item.matchedBookID || "",
        item.matchedReleaseID || "",
      )
        .then((value) => {
          if (request !== browseRequest.current) return;
          if (
            value.match.kind === "existing" &&
            value.match.novel &&
            !value.token
          ) {
            setSelected(value.match.novel);
            setViewedNumber(
              item.matchedBookID
                ? value.series.books.find(
                    (ref) => ref.id === item.matchedBookID,
                  )?.number || null
                : null,
            );
            setPreview(null);
            setLinking(false);
            return;
          }
          setLinkTarget(
            target ||
              (value.match.kind === "existing" ? value.match.novel : null),
          );
          const number = item.matchedBookID
            ? value.series.books.find((ref) => ref.id === item.matchedBookID)
                ?.number || 1
            : Math.min(preferred, value.series.books.length) || 1;
          setPreview({
            ...value,
            publication: value.publication.bookID
              ? value.publication
              : new Publication({
                  number,
                  releaseID: item.matchedReleaseID || "",
                }),
          });
          setLinking(false);
        })
        .catch((reason) => {
          if (request === browseRequest.current)
            setBrowseError(errorMessage(reason));
        })
        .finally(() => {
          if (request === browseRequest.current) setBrowseLoading(false);
        });
    });
  }
  function choosePublication() {
    if (!selected) return;
    leave(
      () =>
        void action(async () => {
          setLinkTarget(selected);
          setPreview(
            await Novels.PrepareCatalog(selected.id, shownNumber || 1),
          );
        }),
    );
  }
  if (preview)
    return (
      <>
        <CatalogNovel
          key={preview.token}
          initial={preview}
          target={linkTarget}
          info={info}
          localOnly={localOnly}
          loadingSeries={browseLoading}
          onTrackVolume={
            selected && linkTarget?.id === selected.id
              ? async (novel, number, finish) => {
                  const fill = await chooseGap(
                    missingEarlier(novel.volumes, number),
                  );
                  if (fill === null) return;
                  await action(async () => {
                    const updated = await Novels.TrackVolume(
                      novel.id,
                      number,
                      finish,
                      fill,
                    );
                    commit(
                      updated,
                      translate(
                        finish
                          ? "ui.novels.novelworkspace.volume-finished-progress-updated"
                          : "ui.novels.novelworkspace.volume-started",
                        number,
                      ),
                    );
                    setViewedNumber(number);
                    setPreview(null);
                    setLinkTarget(null);
                  });
                }
              : undefined
          }
          browseError={displayBackend(browseError || error)}
          onBusy={onBusy}
          onSearch={search}
          onBack={() => {
            browseRequest.current++;
            setBrowseLoading(false);
            setBrowseError("");
            setPreview(null);
          }}
          onDone={(n, message, number) => {
            setSelected(n);
            setPreview(null);
            setLinkTarget(null);
            setLinking(false);
            setViewedNumber(number || null);
            onDirty(false);
            setRevision((value) => value + 1);
            if (message) onNotice(message);
          }}
        />
        {gapDialog}
      </>
    );
  if (editing)
    return (
      <>
        <NovelEditor
          key={selected?.id || "new"}
          novel={selected}
          info={info}
          busy={busy}
          error={displayBackend(error)}
          onDirty={onDirty}
          onCancel={() => leave(() => setEditing(false))}
          onSave={async (input) => {
            const fill = input.startAtVolume
              ? await chooseGap(missingEarlier([], input.startAtVolume))
              : false;
            if (fill === null) return;
            await action(async () =>
              commit(
                await Novels.Save(
                  input.startAtVolume ? { ...input, fillEarlier: fill } : input,
                ),
                translate(
                  "ui.novels.novelworkspace.novel-saved-to-the-local-library",
                ),
              ),
            );
          }}
        />
        {gapDialog}
      </>
    );
  if (volumeEdit && selected)
    return (
      <VolumeEditor
        key={volumeEdit.volume?.id || `new-${volumeEdit.number}`}
        volume={volumeEdit.volume}
        number={volumeEdit.number}
        total={selected.total}
        info={info}
        busy={busy}
        error={displayBackend(error)}
        onDirty={onDirty}
        onCancel={() => leave(() => setVolumeEdit(null))}
        onSave={(input) =>
          void action(async () =>
            commit(
              await Novels.SaveVolume(selected.id, input),
              translate("ui.novels.novelworkspace.volume-details-saved"),
            ),
          )
        }
      />
    );
  if (selected) {
    const run = currentRun(selected);
    const rereadable = selected.volumes.filter(
      (v) =>
        v.cycle.status === "read" ||
        v.history?.some((c) => c.status === "read"),
    );
    const next = nextNumber(selected);
    const shown = shownNumber;
    const current = selected.volumes.find((volume) => volume.number === shown);
    const advanced =
      !run &&
      !selected.activeVolumeID &&
      selected.status !== "read" &&
      selected.status !== "reading" &&
      shown > (selected.completed ?? 0) &&
      !(
        current &&
        (current.cycle.status === "read" ||
          current.history?.some((c) => c.status === "read"))
      ) &&
      shown !== next;
    const latestRead = selected.volumes.reduce(
      (latest, v) =>
        v.cycle.status === "read" || v.history?.some((c) => c.status === "read")
          ? Math.max(latest, v.number)
          : latest,
      0,
    );
    const existingGaps =
      !run && !selected.activeVolumeID && selected.status !== "read"
        ? missingEarlier(selected.volumes, latestRead)
        : [];
    const trackShown = async (finish: boolean) => {
      const fill = await chooseGap(missingEarlier(selected.volumes, shown));
      if (fill === null) return;
      await action(async () =>
        commit(
          await Novels.TrackVolume(selected.id, shown, finish, fill),
          translate(
            finish
              ? "ui.novels.novelworkspace.volume-finished-progress-updated"
              : "ui.novels.novelworkspace.volume-started",
            shown,
          ),
        ),
      );
    };
    const shownLabel = volumeLabel(selected, shown);
    const nextLabel = next ? volumeLabel(selected, next) : "";
    const registeredNumbers = new Set(
      selected.volumes.map((volume) => volume.number),
    );
    let numberToRegister = next || 1;
    while (registeredNumbers.has(numberToRegister)) numberToRegister++;
    if (selected.total != null && numberToRegister > selected.total) {
      numberToRegister = 1;
      while (registeredNumbers.has(numberToRegister)) numberToRegister++;
    }
    const book: Book = {
      id: selected.id,
      medium: "light-novels",
      title: selected.title,
      authors: selected.authors.length
        ? selected.authors
        : selected.catalog?.authors.map((author) => author.name) || [],
      series: null,
      edition: current?.edition || {
        id: "",
        language: "",
        format: "",
        identifier: "",
        owned: false,
        identifiers: [],
        catalog: null,
      },
      cycle: current?.cycle || {
        id: "",
        status: selected.status,
        startedOn: "",
        finishedOn: "",
      },
      notes: selected.notes,
      addedOn: selected.addedOn,
      favorite: selected.favorite,
    };
    const renderProfile = (panels: ProfileTab[], after: React.ReactNode) => (
      <BookProfile
        profileTabs={{ key: selected.id, panels, after }}
        classification={
          <div className="profile-classification-grid">
            <ClassificationEditor
              compact
              key={`${selected.id}-classification-${historyRevision}`}
              title={translate("ui.novels.novelworkspace.novel-classification")}
              onFilter={filterNovelTerm}
              manual={selected.classification}
              effective={selected.effectiveClassification}
              busy={busy}
              onDirty={setClassificationDirty}
              onSave={(input) =>
                action(async () =>
                  commit(
                    await Novels.SetClassification(selected.id, "", input),
                    translate(
                      "ui.novels.novelworkspace.novel-classification-saved",
                    ),
                  ),
                )
              }
            />
            {current && (
              <ClassificationEditor
                compact
                key={`${current.id}-classification-${historyRevision}`}
                title={translate(
                  "ui.novels.novelworkspace.classification-for-volume",
                  shownLabel,
                )}
                manual={current.classification}
                effective={current.effectiveClassification}
                busy={busy}
                onDirty={setVolumeClassificationDirty}
                onSave={(input) =>
                  action(async () =>
                    commit(
                      await Novels.SetClassification(
                        selected.id,
                        current.id,
                        input,
                      ),
                      translate(
                        "ui.novels.novelworkspace.volume-classification-saved",
                      ),
                    ),
                  )
                }
              />
            )}
          </div>
        }
        metadataLast
        beforeBody={
          !!current?.catalog?.warnings.length && (
            <ul className="catalog-warnings">
              {current.catalog.warnings.map((warning, index) => (
                <li key={index}>{displayBackend(warning)}</li>
              ))}
            </ul>
          )
        }
        compactManagement
        ratingBadge={
          selected.catalog || current?.catalog ? (
            <div className="profile-rating-stack">
              {selected.catalog && (
                <ExternalRating
                  rating={selected.catalog.rating}
                  provider="RanobeDB · novela"
                />
              )}
              {current?.catalog && (
                <ExternalRating
                  secondary
                  caption={`Vol. ${shownLabel}`}
                  rating={current.catalog.rating}
                  provider={translate(
                    "ui.novels.novelworkspace.ranobedb-volume",
                    shownLabel,
                  )}
                />
              )}
            </div>
          ) : null
        }
        loading={metadataLoading}
        metadataActions={
          <section
            className="metadata-actions"
            aria-label={translate(
              "ui.novels.novelworkspace.metadata-management",
            )}
          >
            <h3>
              {translate("ui.novels.novelworkspace.catalog-and-metadata")}
            </h3>
            <div className="catalog-actions">
              {selected.catalog && (
                <button
                  className="secondary"
                  disabled={busy || localOnly}
                  onClick={choosePublication}
                >
                  {translate(
                    "ui.novels.novelworkspace.choose-volume-or-publication",
                  )}
                </button>
              )}
              {selected.catalog ? (
                <>
                  <button
                    className="secondary"
                    disabled={busy || localOnly || metadataLoading}
                    onClick={() =>
                      void action(async () => {
                        const updated = await Novels.RefreshCatalog(
                          selected.id,
                          shown || 0,
                          true,
                        );
                        setMetadataError("");
                        commit(
                          updated,
                          translate(
                            "ui.novels.novelworkspace.novel-metadata-refreshed",
                          ),
                        );
                      })
                    }
                  >
                    {translate("ui.novels.novelworkspace.refresh-metadata")}
                  </button>
                  <button
                    className="quiet danger-text"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          translate(
                            "ui.novels.novelworkspace.remove-the-catalog-link-and-its-snapshots",
                          ),
                        )
                      )
                        void action(async () =>
                          commit(
                            await Novels.UnlinkCatalog(selected.id),
                            translate(
                              "ui.novels.novelworkspace.catalog-unlinked",
                            ),
                          ),
                        );
                    }}
                  >
                    {translate("ui.novels.novelworkspace.unlink-catalog")}
                  </button>
                </>
              ) : (
                <button
                  className="secondary"
                  disabled={busy || localOnly}
                  onClick={() =>
                    leave(() => {
                      setLinkQuery(selected.title);
                      setLinking((value) => !value);
                    })
                  }
                >
                  {translate("ui.novels.novelworkspace.link-catalog")}
                </button>
              )}
            </div>
            {linking && (
              <section
                className="edition-picker"
                aria-label={translate("ui.novels.novelworkspace.link-novel")}
              >
                <div className="card-heading">
                  <h2>
                    {translate(
                      "ui.novels.novelworkspace.search-for-a-novel-to-link",
                    )}
                  </h2>
                  <button className="quiet" onClick={() => setLinking(false)}>
                    {translate("ui.novels.novelworkspace.close-search")}
                  </button>
                </div>
                <NovelSearch
                  value={linkQuery}
                  onChange={setLinkQuery}
                  disabled={busy}
                  localOnly={localOnly}
                  catalogOnly
                  onAll={() => {}}
                  onNovel={() => {}}
                  onCandidate={(item) => candidate(item, selected)}
                />
              </section>
            )}
          </section>
        }
        book={book}
        ariaLabel={translate("ui.novels.novelworkspace.novel-details")}
        subtitle={translate(
          "ui.novels.novelworkspace.completed-volumes-2",
          progress(selected),
          shown
            ? translate(
                "ui.novels.novelworkspace.volume-2",
                shownLabel,
                current?.title || current?.catalog?.title
                  ? `: ${current?.title || current?.catalog?.title}`
                  : "",
              )
            : "",
        )}
        description={
          current?.description ||
          current?.catalog?.description ||
          selected.catalog?.description
        }
        coverURL={current?.catalog?.coverURL}
        editionInfo={current?.catalog || undefined}
        formatLabel={
          current?.catalog?.releaseFormat === "print" &&
          current?.edition.format === "other"
            ? translate("ui.novels.novelworkspace.print")
            : undefined
        }
        sourceDetails={
          current?.catalog ? (
            <PublicationSources publication={current.catalog} />
          ) : undefined
        }
        busy={busy}
        onBack={() =>
          leave(() => {
            setSelected(null);
            setViewedNumber(null);
            setLinking(false);
          })
        }
        onSearch={search}
        management={
          <>
            <section
              className="management-group novel-tracking-actions"
              aria-label={translate("ui.novels.novelworkspace.novel-tracking")}
            >
              <h3>{translate("ui.novels.novelworkspace.tracking")}</h3>
              {run && (
                <span className="management-hint">
                  {translate("ui.novels.novelworkspace.reread-journey")}{" "}
                  {run.volumeIDs.length}{" "}
                  {translate("ui.novels.novelworkspace.volumes")}
                </span>
              )}
              {selected.activeVolumeID && (
                <span className="management-hint">
                  {translate(
                    "ui.novels.novelworkspace.individual-reread-in-progress",
                  )}
                </span>
              )}
              <select
                className="novel-status-select"
                style={{
                  color: novelColors[selected.status],
                  borderColor: novelColors[selected.status],
                }}
                aria-label={translate(
                  "ui.novels.novelworkspace.status-of",
                  selected.title,
                )}
                value={selected.status}
                disabled={busy}
                onChange={(event) =>
                  void action(async () =>
                    commit(
                      await Novels.ChangeStatus(
                        selected.id,
                        event.target.value,
                      ),
                      translate(
                        "ui.novels.novelworkspace.novel-status-updated",
                      ),
                    ),
                  )
                }
              >
                {info.statuses.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value === "read"
                      ? translate("ui.novels.novelworkspace.read")
                      : novelStatusLabel(language, option.value, option.label)}
                  </option>
                ))}
              </select>
              <div
                className="novel-progress-control"
                role="group"
                aria-label={translate(
                  "ui.novels.novelworkspace.progress-2",
                  progress(selected),
                )}
              >
                <strong className="novel-progress">
                  {selected.completed ?? "?"}
                </strong>
                <span className="novel-progress-arrows">
                  <button
                    aria-label={translate(
                      "ui.novels.novelworkspace.increase-completed-volumes",
                    )}
                    title={translate(
                      "ui.novels.novelworkspace.increase-progress-without-changing-dates",
                    )}
                    disabled={
                      busy ||
                      !!run ||
                      !!selected.activeVolumeID ||
                      selected.completed == null ||
                      (selected.total != null &&
                        selected.completed >= selected.total)
                    }
                    onClick={() => adjustProgress(selected.completed! + 1)}
                  >
                    ▴
                  </button>
                  <button
                    aria-label={translate(
                      "ui.novels.novelworkspace.decrease-completed-volumes",
                    )}
                    title={translate(
                      "ui.novels.novelworkspace.decrease-progress-without-changing-dates",
                    )}
                    disabled={
                      busy ||
                      !!run ||
                      !!selected.activeVolumeID ||
                      selected.completed == null ||
                      selected.completed <= 0
                    }
                    onClick={() => adjustProgress(selected.completed! - 1)}
                  >
                    ▾
                  </button>
                </span>
                <strong className="novel-progress">
                  /{progressTotal(selected) ?? "?"}
                </strong>
              </div>
              <span className="management-hint">
                {translate("ui.novels.novelworkspace.completed-volumes")}
              </span>
              {!!existingGaps.length && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await chooseGap(existingGaps)) !== true) return;
                    await action(async () =>
                      commit(
                        await Novels.FillReadingGaps(selected.id, latestRead),
                        translate(
                          "ui.novels.novelworkspace.progress-completed-without-changing-dates",
                        ),
                      ),
                    );
                  }}
                >
                  {translate("novel.gap.review")}
                </button>
              )}
              {advanced && (
                <>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void trackShown(false)}
                  >
                    {translate("ui.novels.novelworkspace.start-volume")}{" "}
                    {shownLabel}
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void trackShown(true)}
                  >
                    {translate("ui.novels.novelworkspace.volume-finished")} ·{" "}
                    {shownLabel}
                  </button>
                </>
              )}
              {viewedNumber != null && !!next && viewedNumber !== next && (
                <button
                  className="quiet"
                  disabled={busy}
                  onClick={() => setViewedNumber(null)}
                >
                  {translate("ui.novels.novelworkspace.back-to-current-volume")}{" "}
                  {nextLabel}
                </button>
              )}
              {selected.total != null &&
                selected.completed === selected.total &&
                selected.status !== "read" && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void action(async () =>
                        commit(
                          await Novels.ChangeStatus(selected.id, "read"),
                          translate(
                            "ui.novels.novelworkspace.novel-marked-as-read",
                          ),
                        ),
                      )
                    }
                  >
                    {translate("ui.novels.novelworkspace.mark-novel-as-read")}
                  </button>
                )}
              <button
                className="primary"
                disabled={
                  busy ||
                  !next ||
                  (selected.status === "reading" &&
                    current?.cycle.status === "reading")
                }
                onClick={() =>
                  void action(async () =>
                    commit(
                      await Novels.StartVolume(selected.id),
                      translate(
                        "ui.novels.novelworkspace.volume-started",
                        next,
                      ),
                      true,
                    ),
                  )
                }
              >
                {translate("ui.novels.novelworkspace.start-volume")}
                {next ? ` ${nextLabel}` : ""}
              </button>
              <button
                className="secondary"
                disabled={busy || !next}
                onClick={() =>
                  void action(async () =>
                    commit(
                      await Novels.FinishVolume(selected.id),
                      translate(
                        "ui.novels.novelworkspace.volume-finished-progress-updated",
                      ),
                      true,
                    ),
                  )
                }
              >
                {next && selected.total === next
                  ? translate(
                      "ui.novels.novelworkspace.finish-last-volume-and-mark-as-read",
                    )
                  : translate("ui.novels.novelworkspace.volume-finished")}
              </button>
            </section>
            <section
              className="management-group"
              aria-label={translate(
                "ui.novels.novelworkspace.novel-management",
              )}
            >
              <h3>{translate("ui.novels.novelworkspace.novel")}</h3>
              <div className="novel-record-buttons">
                <button
                  className={`flag-button ${selected.favorite ? "is-active" : ""}`}
                  aria-pressed={selected.favorite}
                  disabled={busy}
                  onClick={() =>
                    void action(async () =>
                      commit(
                        await Novels.Save({
                          ...asInput(selected),
                          favorite: !selected.favorite,
                        }),
                        translate("ui.novels.novelworkspace.favorite-updated"),
                      ),
                    )
                  }
                >
                  {translate("ui.novels.novelworkspace.favorite")}
                </button>
              </div>
              <div className="novel-personal-rating-row">
                <RatingEditor
                  key={`${selected.id}-rating`}
                  title={translate("ui.novels.novelworkspace.novel-rating")}
                  value={selected.rating}
                  mode={selected.ratingMode}
                  allowAuto
                  busy={busy}
                  onSave={(mode, value) =>
                    action(async () =>
                      commit(
                        await Novels.SetRating(selected.id, mode, value),
                        translate(
                          "ui.novels.novelworkspace.novel-rating-saved",
                        ),
                      ),
                    )
                  }
                />
              </div>
            </section>
            <section
              className="management-group"
              aria-label={translate(
                "ui.novels.novelworkspace.volume-management",
              )}
            >
              <h3>
                {translate("ui.novels.novelworkspace.volume")} {shownLabel}
              </h3>
              {current && (
                <div className="novel-personal-rating-row">
                  <RatingEditor
                    key={`${current.id}-${current.cycle.id}-rating`}
                    title={translate(
                      "ui.novels.novelworkspace.rating-for-volume",
                      shownLabel,
                    )}
                    value={current.cycle.rating}
                    busy={busy}
                    onSave={(_, rating) =>
                      action(async () =>
                        commit(
                          await Novels.SaveReading(selected.id, current.id, {
                            id: current.cycle.id,
                            status: current.cycle.status,
                            startedOn: current.cycle.startedOn,
                            finishedOn: current.cycle.finishedOn,
                            rating,
                            edition: current.cycle.edition || null,
                          }),
                          translate(
                            "ui.novels.novelworkspace.volume-rating-saved",
                          ),
                        ),
                      )
                    }
                  />
                </div>
              )}
              {metadataLoading && (
                <small role="status">
                  {translate(
                    "ui.novels.novelworkspace.looking-up-volume-metadata",
                  )}
                </small>
              )}
              {metadataError && (
                <p className="management-hint" role="alert">
                  {displayBackend(metadataError)}
                </p>
              )}
            </section>
            {error && !confirmation && (
              <p className="error-banner" role="alert">
                {displayBackend(error)}
              </p>
            )}
          </>
        }
      />
    );
    const gallery = (
      <section
        className="novel-volumes"
        aria-label={translate("ui.novels.novelworkspace.novel-volumes")}
      >
        <div className="card-heading">
          <h2>{translate("ui.novels.novelworkspace.volumes-2")}</h2>
          <button
            className="secondary"
            disabled={
              busy ||
              (selected.total != null &&
                selected.volumes.length >= selected.total)
            }
            onClick={() =>
              leave(() =>
                setVolumeEdit({
                  volume: null,
                  number: numberToRegister,
                }),
              )
            }
          >
            {translate("ui.novels.novelworkspace.record-volume")}
          </button>
        </div>
        {!selected.volumes.length && (
          <p className="management-hint">
            {translate(
              "ui.novels.novelworkspace.no-volumes-recorded-starting-finishing-or-entering",
            )}
          </p>
        )}
        <VolumeGallery
          novel={selected}
          selected={shown}
          busy={busy}
          next={
            run || selected.activeVolumeID
              ? next
              : selected.completed != null
                ? selected.completed + 1
                : next
          }
          onVolume={(number) =>
            leave(() => {
              if (selected.volumes.some((volume) => volume.number === number)) {
                setViewedNumber(number);
              } else if (!localOnly) {
                void action(async () => {
                  setLinkTarget(selected);
                  setPreview(await Novels.PrepareCatalog(selected.id, number));
                });
              } else {
                setViewedNumber(number);
              }
            })
          }
        />
      </section>
    );
    const notesPanel = (
      <section className="portal-card profile-notes">
        <div className="card-heading">
          <h2>{translate("ui.novels.novelworkspace.novel-notes")}</h2>
          <button
            className="small-save"
            disabled={busy || notes === selected.notes}
            onClick={() =>
              void action(async () =>
                commit(
                  await Novels.Save({ ...asInput(selected), notes }),
                  translate("ui.novels.novelworkspace.novel-notes-saved"),
                ),
              )
            }
          >
            {translate("ui.novels.novelworkspace.save-notes")}
          </button>
        </div>
        <label>
          <span className="sr-only">
            {translate("ui.novels.novelworkspace.novel-notes")}
          </span>
          <textarea
            rows={4}
            disabled={busy}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
      </section>
    );
    const runsPanel = (
      <div className="novel-runs-column">
        <ReadingHistory
          key={`${selected.id}-runs-${historyRevision}`}
          title={translate("ui.novels.novelworkspace.novel-reading-journeys")}
          current={
            run?.cycle || {
              ...selected.readings?.[0]?.cycle,
              id: selected.readings?.[0]?.id || selected.id,
              status:
                selected.status === "caught-up" ? "paused" : selected.status,
              startedOn: selected.readings?.[0]?.cycle.startedOn || "",
              finishedOn: selected.readings?.[0]?.cycle.finishedOn || "",
            }
          }
          history={selected.readings
            ?.filter((r) => r.id !== (run?.id || selected.readings?.[0]?.id))
            .map((r) => r.cycle)}
          labels={Object.fromEntries(
            (selected.readings || []).map((r, i) => [
              r.id,
              translate(
                "ui.novels.novelworkspace.volumes-3",
                i === 0
                  ? translate("ui.novels.novelworkspace.first-reading")
                  : translate("ui.novels.novelworkspace.journey", i + 1),
                r.completed,
                r.volumeIDs.length,
                r.volumeIDs
                  .map((id) => {
                    const v = selected.volumes.find((v) => v.id === id);
                    return v ? volumeLabel(selected, v.number) : "";
                  })
                  .join(", "),
              ),
            ]),
          )}
          info={baseInfo}
          busy={busy}
          allowAdd={false}
          editableCurrent={!!run}
          canReread={!!rereadable.length && !selected.activeVolumeID}
          rereadLabel={translate("ui.novels.novelworkspace.reread-novel")}
          onReread={() =>
            leave(() => setRereadSelection(rereadable.map((v) => v.id)))
          }
          onDirty={setRunDirty}
          onSave={(input) =>
            action(async () =>
              commit(
                await Novels.SaveRun(selected.id, input),
                translate("ui.novels.novelworkspace.reading-journey-updated"),
              ),
            )
          }
        />
        {rereadSelection && (
          <section
            className="portal-card reread-selection"
            aria-label={translate(
              "ui.novels.novelworkspace.new-novel-reading-journey",
            )}
          >
            <h2>{translate("ui.novels.novelworkspace.reread-novel")}</h2>
            <p>
              {translate(
                "ui.novels.novelworkspace.choose-the-volumes-for-the-new-journey",
              )}
            </p>
            {rereadable.map((v) => (
              <label key={v.id}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={rereadSelection.includes(v.id)}
                  onChange={(e) =>
                    setRereadSelection((old) =>
                      e.target.checked
                        ? [...(old || []), v.id]
                        : (old || []).filter((id) => id !== v.id),
                    )
                  }
                />
                {translate("ui.novels.novelworkspace.volume")}{" "}
                {volumeLabel(selected, v.number)}
                {v.title ? ` · ${v.title}` : ""}
              </label>
            ))}
            <div className="catalog-actions">
              <button
                className="primary"
                disabled={busy || !rereadSelection.length}
                onClick={() =>
                  void action(async () =>
                    commit(
                      await Novels.RereadNovel(selected.id, rereadSelection),
                      translate(
                        "ui.novels.novelworkspace.new-journey-prepared-previous-history-is-kept",
                      ),
                      true,
                    ),
                  )
                }
              >
                {translate("ui.novels.novelworkspace.create-journey")}
              </button>
              <button
                className="quiet"
                disabled={busy}
                onClick={() => setRereadSelection(null)}
              >
                {translate("ui.novels.novelworkspace.cancel")}
              </button>
            </div>
          </section>
        )}
      </div>
    );
    const volumeHistory = current ? (
      <ReadingHistory
        key={`${selected.id}-${current.id}-${historyRevision}`}
        title={translate(
          "ui.novels.novelworkspace.readings-for-volume",
          shownLabel,
        )}
        current={current.cycle}
        history={current.history}
        info={baseInfo}
        busy={busy}
        onDirty={setReadingDirty}
        rereadLabel={translate("ui.novels.novelworkspace.reread-volume")}
        onReread={
          !selected.activeVolumeID
            ? () =>
                void action(async () =>
                  commit(
                    await Novels.RereadVolume(selected.id, current.id),
                    translate("ui.novels.novelworkspace.volume-reread-started"),
                    true,
                  ),
                )
            : undefined
        }
        onSave={async (input) => {
          const uncompleted =
            current.cycle.status !== "read" &&
            !current.history?.some((c) => c.status === "read");
          const fill =
            uncompleted &&
            input.status === "read" &&
            !run &&
            !selected.activeVolumeID
              ? await chooseGap(
                  missingEarlier(selected.volumes, current.number),
                )
              : false;
          if (fill === null) return false;
          return action(async () =>
            commit(
              await (fill
                ? Novels.SaveReadingWithGaps(
                    selected.id,
                    current.id,
                    input,
                    true,
                  )
                : Novels.SaveReading(selected.id, current.id, input)),
              translate("ui.novels.novelworkspace.volume-reading-saved"),
            ),
          );
        }}
      />
    ) : (
      <p className="management-hint">
        {translate(
          "ui.novels.novelworkspace.select-a-recorded-volume-to-see-its",
        )}
      </p>
    );
    return (
      <>
        {renderProfile(
          [
            {
              label: translate("ui.novels.novelworkspace.notes"),
              content: notesPanel,
            },
            {
              label: translate("ui.novels.novelworkspace.journeys"),
              content: runsPanel,
            },
            {
              label: translate("ui.novels.novelworkspace.volume-readings"),
              content: volumeHistory,
            },
            {
              label: translate("ui.novels.novelworkspace.manage"),
              content: (
                <div className="novel-profile-tools">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => leave(() => setEditing(true))}
                    aria-label={translate(
                      "ui.novels.novelworkspace.edit-novel-and-progress",
                    )}
                  >
                    {translate("ui.novels.novelworkspace.edit-novel")}
                  </button>
                  {shown > 0 && (
                    <button
                      className="secondary"
                      disabled={busy || metadataLoading}
                      aria-label={translate(
                        "ui.novels.novelworkspace.edit-details-for-volume",
                        shownLabel,
                      )}
                      onClick={() =>
                        leave(() =>
                          setVolumeEdit({
                            volume: current || null,
                            number: shown,
                          }),
                        )
                      }
                    >
                      {translate("ui.novels.novelworkspace.edit-volume")}
                    </button>
                  )}
                  <button
                    className="quiet danger-text"
                    disabled={busy}
                    aria-label={translate(
                      "ui.novels.novelworkspace.delete-novel",
                    )}
                    onClick={() => {
                      if (canLeave()) {
                        setError("");
                        setConfirmation({ kind: "delete" });
                      }
                    }}
                  >
                    {translate("ui.novels.novelworkspace.delete-novel")}
                  </button>
                  <small>
                    {translate("ui.novels.novelworkspace.added")}{" "}
                    {dateLabel(selected.addedOn, language)}
                  </small>
                </div>
              ),
            },
          ],
          gallery,
        )}
        {gapDialog}
        {confirmation && (
          <DeleteDialog
            book={book}
            busy={busy}
            error={displayBackend(error)}
            heading={
              confirmation.kind === "delete"
                ? translate("ui.novels.novelworkspace.delete-this-novel")
                : translate("ui.novels.novelworkspace.mark-the-novel-as-read")
            }
            description={
              confirmation.kind === "delete" ? (
                <>
                  <strong>{selected.title}</strong>{" "}
                  {translate(
                    "ui.novels.novelworkspace.and-all-its-volumes-will-be-deleted",
                  )}
                </>
              ) : (
                <>
                  {translate("ui.novels.novelworkspace.progress-will-reach")}{" "}
                  {selected.total}/{selected.total}
                  {translate(
                    "ui.novels.novelworkspace.the-novel-will-be-marked-as-read",
                  )}
                </>
              )
            }
            danger={confirmation.kind === "delete"}
            confirmLabel={
              confirmation.kind === "delete"
                ? translate("ui.novels.novelworkspace.delete-permanently")
                : translate(
                    "ui.novels.novelworkspace.complete-and-mark-as-read",
                  )
            }
            onCancel={() => {
              if (!busy) {
                setConfirmation(null);
                setError("");
              }
            }}
            onConfirm={() =>
              void action(async () => {
                if (confirmation.kind === "delete") {
                  await Novels.Delete(selected.id);
                  setSelected(null);
                  setRevision((value) => value + 1);
                  onDirty(false);
                  onNotice(
                    translate(
                      "ui.novels.novelworkspace.novel-and-volumes-deleted",
                    ),
                  );
                } else {
                  commit(
                    await Novels.SetCompleted(
                      selected.id,
                      confirmation.count,
                      true,
                    ),
                    translate(
                      "ui.novels.novelworkspace.progress-completed-without-changing-dates",
                    ),
                    true,
                  );
                }
                setConfirmation(null);
              })
            }
          />
        )}
      </>
    );
  }
  const portal = !all && !query && !status;
  const statusLabel = (value: string) =>
    novelStatusLabel(
      language,
      value,
      info.statuses.find((option) => option.value === value)?.label ?? value,
    );
  const visible = orderNovels(items, order, statusLabel);
  return (
    <section
      className="novel-workspace"
      aria-label={translate("ui.novels.novelworkspace.novel-library")}
    >
      {!portal && (
        <div className="list-navigation">
          <button
            className="back-link list-back"
            disabled={busy}
            onClick={() => {
              setAll(false);
              setTerms(emptyTerms);
              setStatus("");
              setQuery("");
              setSearchText("");
              setAuthorID("");
              setPage(1);
            }}
          >
            <Icon name="arrow" size={17} />
            {translate("ui.novels.novelworkspace.back-to-overview")}
          </button>
          {!filtering && (
            <nav
              className="status-tabs"
              aria-label={translate("ui.novels.novelworkspace.novel-statuses")}
            >
              <button
                aria-pressed={!status}
                disabled={busy}
                onClick={() => {
                  setStatus("");
                  setAll(true);
                }}
              >
                {translate("ui.novels.novelworkspace.all")}
              </button>
              {info.statuses.map((option) => (
                <button
                  key={option.value}
                  aria-pressed={status === option.value}
                  disabled={busy}
                  onClick={() => {
                    setStatus(option.value);
                    setAll(true);
                  }}
                >
                  {option.value === "read"
                    ? translate("ui.novels.novelworkspace.read-2")
                    : novelStatusLabel(language, option.value, option.label)}
                </button>
              ))}
            </nav>
          )}
        </div>
      )}
      <div className="page-heading">
        <h1>
          {all || query || status
            ? translate("ui.novels.novelworkspace.light-novels")
            : translate("ui.novels.novelworkspace.your-novels")}
        </h1>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            leave(() => {
              setSelected(null);
              setEditing(true);
            })
          }
        >
          <Icon name="plus" size={17} />{" "}
          {translate("ui.novels.novelworkspace.add-novel")}
        </button>
      </div>
      <div className="library-toolbar reading-list-toolbar">
        <NovelSearch
          value={searchText}
          onChange={(value) => {
            setSearchText(value);
            setAuthorID("");
          }}
          authorID={authorID}
          disabled={busy}
          localOnly={localOnly || filtering}
          onNovel={open}
          onCandidate={(item) => candidate(item)}
          onAll={allResults}
        />
        {!portal && (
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
                : items.map((novel) => novel.effectiveClassification)
            }
            busy={busy || loading}
          />
        )}
      </div>
      {portal ? (
        <>
          {portalError && <p role="alert">{displayBackend(portalError)}</p>}
          {dashboard ? (
            <NovelPortal
              dashboard={dashboard}
              info={info}
              busy={busy}
              onList={list}
              onNovel={openByID}
            />
          ) : (
            !portalError && (
              <p role="status">
                {translate("ui.novels.novelworkspace.loading-overview")}
              </p>
            )
          )}
        </>
      ) : (
        <>
          {error && (
            <p className="error-banner" role="alert">
              {displayBackend(error)}
              <button onClick={() => setRevision((value) => value + 1)}>
                {translate("ui.novels.novelworkspace.retry")}
              </button>
            </p>
          )}
          {loading && (
            <p role="status">
              {translate("ui.novels.novelworkspace.loading-novels")}
            </p>
          )}
          {!loading && !visible.length && !error && (
            <div className="empty-state">
              <h2>
                {query || status || filtering
                  ? translate("ui.novels.novelworkspace.no-local-matches")
                  : translate(
                      "ui.novels.novelworkspace.your-novel-library-is-empty",
                    )}
              </h2>
              {!query && !status && !filtering && (
                <p>
                  {translate(
                    "ui.novels.novelworkspace.add-a-novel-and-track-its-volumes",
                  )}
                </p>
              )}
            </div>
          )}
          {!!visible.length && (
            <div className="novel-list-table-wrap">
              <table
                className="novel-list-table"
                aria-label={translate("ui.novels.novelworkspace.novel-list")}
              >
                <thead>
                  <tr>
                    {(
                      [
                        ["title", translate("ui.novels.novelworkspace.title")],
                        [
                          "authors",
                          translate("ui.novels.novelworkspace.authors"),
                        ],
                        [
                          "status",
                          translate("ui.novels.novelworkspace.status"),
                        ],
                        [
                          "completed",
                          translate("ui.novels.novelworkspace.progress"),
                        ],
                        [
                          "rating",
                          translate("ui.novels.novelworkspace.personal-rating"),
                        ],
                      ] as [NovelColumn, string][]
                    ).map(([column, label]) => (
                      <th
                        scope="col"
                        key={column}
                        aria-sort={
                          order.column === column ? order.direction : undefined
                        }
                      >
                        <button
                          type="button"
                          className="quiet"
                          onClick={() =>
                            setOrder({
                              column,
                              direction:
                                order.column === column
                                  ? order.direction === "ascending"
                                    ? "descending"
                                    : "ascending"
                                  : column === "rating" ||
                                      column === "completed"
                                    ? "descending"
                                    : "ascending",
                            })
                          }
                        >
                          {label}
                          {order.column === column && (
                            <span aria-hidden="true">
                              {" "}
                              {order.direction === "ascending" ? "↑" : "↓"}
                            </span>
                          )}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((novel) => (
                    <tr key={novel.id}>
                      <td>
                        <button
                          className="quiet novel-list-title"
                          disabled={busy}
                          aria-label={translate(
                            "ui.novels.novelworkspace.open-novel",
                            novel.title,
                          )}
                          onClick={() => open(novel)}
                        >
                          <span className="novel-list-cover">
                            <NovelCover
                              url={novelCoverURL(novel)}
                              label={novel.title}
                              lazy
                            />
                          </span>
                          <strong>{novel.title}</strong>
                        </button>
                      </td>
                      <td>{novel.authors.join(" · ") || "—"}</td>
                      <td>{statusLabel(novel.status)}</td>
                      <td>
                        <strong>{progress(novel)}</strong>
                        {!!nextNumber(novel) && (
                          <small>
                            {translate("ui.novels.novelworkspace.volume")}{" "}
                            {volumeLabel(novel, nextNumber(novel))}
                          </small>
                        )}
                      </td>
                      <td>
                        {novel.rating == null
                          ? "—"
                          : ratingLabel(novel.rating, language)}
                        {novel.rating != null &&
                          novel.ratingMode === "auto" && <small>Auto</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {query && !status && !localOnly && !filtering && (
            <section
              className="catalog-results"
              aria-label={translate(
                "ui.novels.novelworkspace.ranobedb-results",
              )}
            >
              {remoteLoading && (
                <p role="status">
                  {translate("ui.novels.novelworkspace.searching-ranobedb")}
                </p>
              )}
              {remoteError && (
                <p className="error-banner" role="alert">
                  {displayBackend(remoteError)}
                  <button onClick={() => setRevision((value) => value + 1)}>
                    {translate("ui.novels.novelworkspace.retry-catalog")}
                  </button>
                </p>
              )}
              {remote?.items
                .filter((item) => !representedNovel(item, items))
                .map((item) => (
                  <button
                    className="catalog-work"
                    key={item.id}
                    disabled={busy}
                    onClick={() => candidate(item)}
                  >
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.originalTitle}</small>
                    </span>
                    <Icon name="chevron" size={17} />
                  </button>
                ))}
              {remote && !remote.items.length && (
                <p className="management-hint">
                  {translate("ui.novels.novelworkspace.no-matches-in-ranobedb")}
                </p>
              )}
              {!!remote && remote.pages > 1 && (
                <div className="catalog-actions">
                  <button
                    className="quiet"
                    disabled={busy || page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    {translate("ui.novels.novelworkspace.previous")}
                  </button>
                  <span>
                    {translate("ui.novels.novelworkspace.page")}{" "}
                    {translate("common.pageCount", page, remote.pages)}
                  </span>
                  <button
                    className="quiet"
                    disabled={busy || page >= remote.pages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    {translate("ui.novels.novelworkspace.next")}
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}

import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import * as Novels from "../../bindings/github.com/Santiparra/Trove/internal/desktop/novels";
import type { Novel } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import type {
  Candidate,
  SearchResult,
} from "../../bindings/github.com/Santiparra/Trove/internal/novelcatalog/models";
import { errorMessage } from "../books/presentation";
import Icon from "../components/Icon";
import { representedNovel } from "./presentation";
import { orderNovels } from "./listOrder";

export default function NovelSearch({
  value,
  onChange,
  disabled,
  localOnly,
  authorID = "",
  onNovel,
  onCandidate,
  onAll,
  catalogOnly = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  localOnly: boolean;
  authorID?: string;
  onNovel: (novel: Novel) => void;
  onCandidate: (candidate: Candidate) => void;
  onAll: (query: string) => void;
  catalogOnly?: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate } = useInterfaceLocale();

  const [open, setOpen] = useState(false);
  const [locals, setLocals] = useState<Novel[] | null>(null);
  const [remote, setRemote] = useState<SearchResult | null>(null);
  const [error, setError] = useState("");
  const [remoteError, setRemoteError] = useState("");
  const [searching, setSearching] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    setLocals(null);
    setError("");
    if (!open || !value.trim()) return;
    const timer = setTimeout(() => {
      (catalogOnly ? Promise.resolve([]) : Novels.List(value.trim(), ""))
        .then((items) => {
          if (active) setLocals(orderNovels(items));
        })
        .catch((reason) => {
          if (active) setError(errorMessage(reason));
        });
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, value, catalogOnly]);
  useEffect(() => {
    let active = true;
    setRemote(null);
    setRemoteError("");
    setSearching(false);
    if (!open || !locals || localOnly || value.trim().length < 2) return;
    setSearching(true);
    const timer = setTimeout(() => {
      Novels.SearchCatalog(value.trim(), authorID, 1, "popover")
        .then((items) => {
          if (active) setRemote(items);
        })
        .catch((reason) => {
          if (active) setRemoteError(errorMessage(reason));
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, value, locals, localOnly, authorID]);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  const candidates =
    remote?.items.filter((item) => !representedNovel(item, locals || [])) || [];
  function all() {
    setOpen(false);
    onAll(value.trim());
  }
  return (
    <div className="search-root search-box" ref={root}>
      <Icon name="search" size={17} />
      <input
        type="search"
        aria-label={translate("ui.novels.novelsearch.search-novels")}
        value={value}
        placeholder={translate("ui.novels.novelsearch.title-author-or-isbn")}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        aria-expanded={open && !!value.trim()}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (event.key === "Enter") {
            event.preventDefault();
            if (catalogOnly) setOpen(true);
            else all();
          }
        }}
      />
      {open && !!value.trim() && (
        <div
          className="search-popover"
          aria-label={translate("ui.novels.novelsearch.novel-search-results")}
        >
          {error && (
            <p className="search-feedback" role="alert">
              {displayBackend(error)}
            </p>
          )}
          {locals === null && !error && (
            <p className="search-feedback">
              {translate("ui.novels.novelsearch.searching-your-library")}
            </p>
          )}
          {!!locals?.length && (
            <>
              <p className="search-group-label">
                {translate("ui.novels.novelsearch.your-library")}
              </p>
              <ul>
                {locals.slice(0, 5).map((n) => (
                  <li key={n.id}>
                    <button
                      disabled={disabled}
                      onClick={() => {
                        setOpen(false);
                        onNovel(n);
                      }}
                    >
                      <Icon name="books" size={18} />
                      <span>
                        <strong>{n.title}</strong>
                        <span>{n.authors.join(" · ")}</span>
                      </span>
                      <Icon name="chevron" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {locals?.length === 0 && !catalogOnly && (
            <p className="search-feedback">
              {translate("ui.novels.novelsearch.no-local-matches")}
            </p>
          )}
          {localOnly ? (
            <p className="search-feedback">
              {translate(
                "ui.novels.novelsearch.local-only-mode-providers-disabled",
              )}
            </p>
          ) : searching ? (
            <p className="search-feedback" role="status">
              {translate("ui.novels.novelsearch.searching-ranobedb")}
            </p>
          ) : null}
          {remoteError && (
            <p className="search-feedback" role="alert">
              {displayBackend(remoteError)}
            </p>
          )}
          {!!candidates.length && (
            <>
              <p className="search-group-label">RanobeDB</p>
              <ul>
                {candidates.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button
                      disabled={disabled}
                      onClick={() => {
                        setOpen(false);
                        onCandidate(item);
                      }}
                    >
                      <Icon name="books" size={18} />
                      <span>
                        <strong>{item.title}</strong>
                        <span>{item.originalTitle}</span>
                      </span>
                      <Icon name="chevron" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!catalogOnly && (
            <button className="search-all" disabled={disabled} onClick={all}>
              {translate("ui.novels.novelsearch.view-all-results")}{" "}
              <Icon name="chevron" size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

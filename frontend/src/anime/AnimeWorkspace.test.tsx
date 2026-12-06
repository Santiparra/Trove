import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AnimeWorkspace from "./AnimeWorkspace";
import { LanguageProvider } from "../i18n/LanguageProvider";

const api = vi.hoisted(() => ({
  List: vi.fn(),
  Search: vi.fn(),
  CatalogDetail: vi.fn(),
  LinkCatalog: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime",
  () => api,
);
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/language",
  () => ({ Current: async () => "en" }),
);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("shows the English library and opens a remote profile without adding it", async () => {
  api.List.mockResolvedValue([
    { id: "local", title: "Local Anime", status: "upcoming", format: "tv" },
  ]);
  const listing = {
    provider: "kitsu",
    id: "42",
    title: "Remote Anime",
    format: "movie",
  };
  api.Search.mockResolvedValue([listing]);
  api.CatalogDetail.mockResolvedValue({
    ...listing,
    synopsis: "Details before adding",
  });
  render(
    <LanguageProvider>
      <AnimeWorkspace
        localOnly={false}
        onBusy={vi.fn()}
        onDirty={vi.fn()}
        canLeave={() => true}
      />
    </LanguageProvider>,
  );
  const search = await screen.findByRole("searchbox", { name: "Search Anime" });
  fireEvent.click(
    await screen.findByRole("button", { name: /^Upcoming\s*1$/ }),
  );
  expect(
    within(screen.getByRole("table")).getByRole("button", {
      name: "Local Anime",
    }),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Caught up" })).toBeNull();
  fireEvent.change(search, { target: { value: "Remote" } });
  expect(screen.getByRole("button", { name: /View all results/ })).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: /Remote Anime/ }));
  expect(await screen.findByText("Details before adding")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add anime" })).toBeTruthy();
  expect(api.LinkCatalog).not.toHaveBeenCalled();
});

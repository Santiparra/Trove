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
    communityRating: "7.351000000000001 / 10 · Kitsu",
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
  expect(
    within(screen.getByLabelText("Community rating")).getByText("7.35"),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add anime" })).toBeTruthy();
  expect(api.LinkCatalog).not.toHaveBeenCalled();
});

it("combines multiple genres and tags with the same rules as other libraries", async () => {
  const entry = (title: string, genre: string, tag: string) => ({
    id: title,
    title,
    status: "to-watch",
    tags: [tag],
    catalog: { id: title, provider: "kitsu", title, genres: [genre] },
  });
  api.List.mockResolvedValue([
    entry("First Anime", "Action", "Space"),
    entry("Second Anime", "Comedy", "School"),
    entry("Wrong Tag", "Comedy", "Historical"),
    entry("Wrong Genre", "Drama", "School"),
  ]);
  render(
    <LanguageProvider>
      <AnimeWorkspace
        localOnly
        onBusy={vi.fn()}
        onDirty={vi.fn()}
        canLeave={() => true}
      />
    </LanguageProvider>,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /View all anime/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  const genres = screen.getByRole("combobox", {
    name: /add filter for genres/i,
  });
  const tags = screen.getByRole("combobox", { name: /add filter for tags/i });
  for (const value of ["Action", "Comedy"])
    fireEvent.change(genres, { target: { value } });
  for (const value of ["Space", "School"])
    fireEvent.change(tags, { target: { value } });
  const table = within(screen.getByRole("table"));
  for (const name of ["First Anime", "Second Anime"])
    expect(table.getByRole("button", { name })).toBeTruthy();
  for (const name of ["Wrong Tag", "Wrong Genre"])
    expect(table.queryByRole("button", { name })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Remove filter Action/ }));
  expect(table.queryByRole("button", { name: "First Anime" })).toBeNull();
  expect(table.getByRole("button", { name: "Second Anime" })).toBeTruthy();
});

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MetadataRefreshPanel from "./MetadataRefreshPanel";

const api = vi.hoisted(() => ({
  State: vi.fn(),
  Start: vi.fn(),
  Cancel: vi.fn(),
}));
vi.mock(
  "../../bindings/github.com/Santiparra/Trove/internal/desktop/metadatarefresh",
  () => api,
);
afterEach(cleanup);

it("starts only the selected media and reconnects to an active batch after leaving Settings", async () => {
  const idle = {
    phase: "idle",
    total: 0,
    pending: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    current: "",
    detail: "",
  };
  const running = {
    ...idle,
    phase: "running",
    total: 2,
    pending: 1,
    updated: 1,
    current: "Synthetic work",
  };
  api.State.mockResolvedValue(idle);
  api.Start.mockImplementation(async () => {
    api.State.mockResolvedValue(running);
    return running;
  });
  api.Cancel.mockImplementation(async () => {
    const cancelled = { ...running, phase: "cancelled", current: "" };
    api.State.mockResolvedValue(cancelled);
    return cancelled;
  });

  const view = render(<MetadataRefreshPanel localOnly={false} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Novelas ligeras" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Manhwa" }));
  const start = screen.getByRole("button", { name: "Refrescar todo" });
  await waitFor(() => expect(start).toHaveProperty("disabled", false));
  fireEvent.click(start);
  await screen.findByText("En curso: Synthetic work");
  expect(api.Start).toHaveBeenCalledExactlyOnceWith(["light-novels", "manhwa"]);

  view.unmount();
  render(<MetadataRefreshPanel localOnly={false} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Cancelar pendientes" }),
  );
  expect(await screen.findByText("Refresco cancelado.")).toBeTruthy();
  expect(api.Cancel).toHaveBeenCalledOnce();
});

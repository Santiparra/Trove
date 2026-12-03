import { vi } from "vitest";

// Standalone legacy component tests use Spanish; App tests exercise the real provider.
vi.mock("./LanguageProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./LanguageProvider")>();
  return {
    ...actual,
    useInterfaceLocale: () => actual.useInterfaceLocale("es"),
  };
});

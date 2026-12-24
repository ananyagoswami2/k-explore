import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import App from "../../src/App";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("shows the empty directory", async () => {
  vi.stubGlobal("fetch", async (path: string) =>
    Response.json(path.endsWith("me") ? null : []),
  );
  render(<App />);
  expect(await screen.findByText(/No upcoming/)).toBeTruthy();
});
it("surfaces an API error", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ error: "Offline" }, { status: 503 }),
  );
  render(<App />);
  expect((await screen.findByRole("alert")).textContent).toContain("Offline");
});

import "../src/App.css";
import "@solidjs/diagnostics/vitest";
import { cleanup } from "@solidjs/testing-library";
import { afterEach, beforeEach, expect, vi } from "vitest";

// Solid reports reactivity mistakes on the console: they fail the test.
const said: string[] = [];

beforeEach(() => {
  said.length = 0;
  for (const level of ["warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation(
      (...parts) => void said.push(parts.join(" ")),
    );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  expect(said, "console.warn and console.error").toEqual([]);
});

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Existing UI and domain tests exercise the explicit demo service boundary.
process.env.NEXT_PUBLIC_DATA_SOURCE = "mock";

afterEach(() => {
  cleanup();
});

import { describe, expect, it } from "vitest";
import { folioDateLabel, shortOrderReference } from "./display";

describe("daily folio display", () => {
  it("shows the short daily number and business date without exposing the persisted form", () => {
    expect(shortOrderReference("#20260101-0001")).toBe("0001");
    expect(folioDateLabel("#20260101-0001")).toBe("01/01/2026");
    expect(shortOrderReference("#20260102-0001")).toBe("0001");
    expect(folioDateLabel("#20260102-0001")).toBe("02/01/2026");
  });

  it("supports sequences beyond four digits and keeps a readable legacy fallback", () => {
    expect(shortOrderReference("#20260101-10000")).toBe("10000");
    expect(folioDateLabel("#20260101-10000")).toBe("01/01/2026");
    expect(shortOrderReference("#0007")).toBe("0007");
    expect(folioDateLabel("#0007")).toBeNull();
  });
});

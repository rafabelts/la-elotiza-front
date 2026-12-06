import { describe, expect, it } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { confirmMockOrder, payCashMockOrder } from "@/features/order/mock-service";
import { calculateCashChangeCents, createSaleTicket, parseCashInputCents } from "./rules";

describe("cash amounts and ticket", () => {
  it("parses exact cents without floating-point or ambiguous formats", () => {
    expect(parseCashInputCents("0")).toBe(0);
    expect(parseCashInputCents(" 100.05 ")).toBe(10005);
    expect(parseCashInputCents("12,5")).toBe(1250);
    expect(parseCashInputCents("12.00")).toBe(1200);
    for (const value of ["", "-1", "1.234", "1,234.50", "1e3", "$12", "12.", "90071992547410"]) {
      expect(parseCashInputCents(value)).toBeNull();
    }
  });

  it("calculates change in cents and rejects underpayment and unsafe amounts", () => {
    expect(calculateCashChangeCents(10005, 20000)).toBe(9995);
    expect(calculateCashChangeCents(10005, 10005)).toBe(0);
    expect(() => calculateCashChangeCents(10005, 10004)).toThrow(/menor/);
    expect(() => calculateCashChangeCents(10005, 10004.5)).toThrow(/válido/);
    expect(() => calculateCashChangeCents(-1, 100)).toThrow(/válido/);
    expect(() => calculateCashChangeCents(0, Number.MAX_SAFE_INTEGER + 1)).toThrow(/válido/);
  });

  it("builds a ticket from the persisted closed order snapshot", async () => {
    window.localStorage.clear();
    const catalog = await readMockCatalog();
    const draft = setCustomerName(addDraftLine(createDraft(), catalog, {
      productId: "esq", selection: { size: ["9 oz"], extras: ["tocino"] }, quantity: 2, note: "Poco limón",
    }, "line-1"), " Ana ");
    const confirmed = await confirmMockOrder({ draft, requestId: "ticket-confirm" });
    expect(() => createSaleTicket(confirmed)).toThrow(/ticket/);
    const closed = await payCashMockOrder({ orderId: confirmed.id, expectedRevision: confirmed.revision,
      receivedCents: 20000, requestId: "ticket-pay" }, () => new Date("2026-12-01T12:34:00.000Z"));
    const ticket = createSaleTicket(closed);
    expect(ticket).toMatchObject({ folio: confirmed.folio, customerName: "Ana", method: "cash",
      totalCents: 16000, receivedCents: 20000, changeCents: 4000, paidAt: "2026-12-01T12:34:00.000Z",
      lines: [{ quantity: 2, note: "Poco limón", selection: { size: ["9 oz"], extras: ["tocino"] } }] });
    expect(ticket.lines).not.toBe(closed.comanda?.lines);
  });
});

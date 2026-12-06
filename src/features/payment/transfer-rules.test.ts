import { describe, expect, it } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { confirmMockOrder, payTransferMockOrder } from "@/features/order/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { buildWhatsAppShareUrl, createSaleTicket, transferConceptForOrder } from "./rules";

describe("transfer concept and sharing", () => {
  it("uses the dated folio for a readable, distinct concept", () => {
    expect(transferConceptForOrder("#20261205-0012")).toBe("LE-20261205-0012");
    expect(transferConceptForOrder("#20261205-0012")).not.toBe(transferConceptForOrder("#20261206-0012"));
    for (const folio of ["", "abc-123", "#0001", "#20261205-12", "#20261205-0012 extra"]) {
      expect(() => transferConceptForOrder(folio)).toThrow(/folio/);
    }
  });

  it("encodes the folio, exact total and concept in a WhatsApp compose URL", () => {
    const url = new URL(buildWhatsAppShareUrl({ folio: "#A & B", totalCents: 12345, concept: "LE-a-1" }));
    expect(url.origin).toBe("https://wa.me");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("text")).toContain("#A & B");
    expect(url.searchParams.get("text")).toMatch(/123[.,]45/);
    expect(url.searchParams.get("text")).toContain("LE-a-1");
    expect(url.search).not.toContain("#A & B");
    for (const details of [
      { folio: " ", totalCents: 100, concept: "LE-a" },
      { folio: "#A", totalCents: -1, concept: "LE-a" },
      { folio: "#A", totalCents: 10.5, concept: "LE-a" },
      { folio: "#A", totalCents: 100, concept: " " },
    ]) expect(() => buildWhatsAppShareUrl(details)).toThrow(/mensaje/);
  });

  it("builds the transfer ticket from the paid order snapshot", async () => {
    window.localStorage.clear();
    const catalog = await readMockCatalog();
    const draft = setCustomerName(addDraftLine(createDraft(), catalog,
      { productId: "agua", selection: {}, quantity: 2, note: "Sin hielo" }, "water"), "Ana");
    const prepared = await confirmMockOrder({ draft, requestId: "transfer-ticket-confirm" });
    expect(() => createSaleTicket(prepared)).toThrow(/ticket/);
    const closed = await payTransferMockOrder({ orderId: prepared.id, expectedRevision: 1,
      requestId: "transfer-ticket-pay" }, () => new Date("2026-12-01T12:34:00.000Z"));
    const ticket = createSaleTicket(closed);
    expect(ticket).toMatchObject({ folio: prepared.folio, customerName: "Ana", method: "transfer",
      totalCents: 3000, concept: transferConceptForOrder(prepared.folio), paidAt: "2026-12-01T12:34:00.000Z",
      lines: [{ quantity: 2, note: "" }] });
    expect(ticket.lines).not.toBe(closed.comanda?.lines);
    if (closed.sale?.method !== "transfer") throw new Error("Expected a transfer sale");
    const corruptedSale = { ...closed.sale, concept: "wrong" };
    expect(() => createSaleTicket({ ...closed, sale: corruptedSale })).toThrow(/ticket/);
  });

  it("accepts the backend concept and folio format without generating a local concept", async () => {
    window.localStorage.clear();
    const catalog = await readMockCatalog();
    const draft = setCustomerName(addDraftLine(createDraft(), catalog,
      { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
    const prepared = await confirmMockOrder({ draft, requestId: "api-ticket-confirm" });
    const closed = await payTransferMockOrder({ orderId: prepared.id, expectedRevision: 1, requestId: "api-ticket-pay" });
    if (closed.sale?.method !== "transfer") throw new Error("Expected a transfer sale");
    const backendOrder = { ...closed, folio: "0612-0001", sale: { ...closed.sale, concept: "ELO-0612-0001-ANA" },
      transferDetails: { concept: "ELO-0612-0001-ANA", message: "Paga por transferencia", whatsappUrl: "https://wa.me/?text=API" } };
    expect(createSaleTicket(backendOrder)).toMatchObject({ folio: "0612-0001", concept: "ELO-0612-0001-ANA" });
    expect(() => createSaleTicket({ ...backendOrder, sale: { ...backendOrder.sale, concept: "wrong" } })).toThrow(/ticket/);
  });
});

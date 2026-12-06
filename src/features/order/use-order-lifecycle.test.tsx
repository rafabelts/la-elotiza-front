import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "./rules";
import { resetOrderService, setOrderService } from "./service";
import { useOrderLifecycle } from "./use-order-lifecycle";
import type { KitchenOrder } from "./types";

afterEach(resetOrderService);

it("shares an in-flight confirmation and retries a failed request with the same operation ID", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  let finish: ((order: KitchenOrder) => void) | undefined;
  const confirm = vi.fn().mockRejectedValueOnce(new Error("temporary failure")).mockImplementationOnce(() =>
    new Promise<KitchenOrder>((resolve) => { finish = resolve; }));
  let stored: KitchenOrder[] = [];
  setOrderService({ list: async () => stored, confirm, cancel: async () => { throw new Error("unexpected"); } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useOrderLifecycle(), { wrapper });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await act(async () => {
    await expect(result.current.confirm(draft)).rejects.toThrow("temporary failure");
  });
  expect(result.current.mutationError).toBe("temporary failure");
  const saved: KitchenOrder = { id: "order-1", folio: "#order-1", status: "preparing", revision: 1,
    draft, comanda: { customerName: "Ana", lines: draft.lines, totalCents: 1500, revision: 1, confirmedAt: "2026-12-01T00:00:00.000Z" },
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
  const first = result.current.confirm(draft);
  const second = result.current.confirm(draft);
  expect(second).toBe(first);
  await waitFor(() => expect(finish).toBeDefined());
  await act(async () => {
    stored = [saved];
    finish?.(saved);
    expect(await first).toEqual(saved);
  });
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(confirm.mock.calls[1][0].requestId).toBe(confirm.mock.calls[0][0].requestId);
  await waitFor(() => expect(result.current.orders).toHaveLength(1));
});

it("shares an in-flight cash payment and reuses its request ID after an ambiguous failure", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const prepared: KitchenOrder = { id: "order-2", folio: "#order-2", status: "preparing", revision: 1,
    draft, comanda: { customerName: "Ana", lines: draft.lines, totalCents: 1500,
      revision: 1, confirmedAt: "2026-12-01T00:00:00.000Z" }, sale: null,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
  const paid: KitchenOrder = { ...prepared, status: "closed", revision: 2,
    sale: { orderId: prepared.id, method: "cash", totalCents: 1500, receivedCents: 2000,
      changeCents: 500, paidAt: "2026-12-01T01:00:00.000Z" } };
  let finish: ((order: KitchenOrder) => void) | undefined;
  const payCash = vi.fn().mockRejectedValueOnce(new Error("response lost")).mockImplementationOnce(() =>
    new Promise<KitchenOrder>((resolve) => { finish = resolve; }));
  let stored = [prepared];
  setOrderService({ list: async () => stored, confirm: async () => { throw new Error("unexpected"); },
    cancel: async () => { throw new Error("unexpected"); }, payCash });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useOrderLifecycle(), { wrapper });
  await waitFor(() => expect(result.current.orders).toHaveLength(1));
  await act(async () => {
    await expect(result.current.payCash(prepared.id, 2000)).rejects.toThrow("response lost");
  });
  expect(result.current.paymentError).toBe("response lost");
  const first = result.current.payCash(prepared.id, 2000);
  const second = result.current.payCash(prepared.id, 2000);
  expect(second).toBe(first);
  await waitFor(() => expect(finish).toBeDefined());
  await act(async () => {
    stored = [paid];
    finish?.(paid);
    expect(await first).toEqual(paid);
  });
  expect(payCash).toHaveBeenCalledTimes(2);
  expect(payCash.mock.calls[1][0].requestId).toBe(payCash.mock.calls[0][0].requestId);
  await waitFor(() => expect(result.current.orders[0]?.status).toBe("closed"));
});

it("shares an in-flight transfer payment and reuses its request ID after a lost response", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const prepared: KitchenOrder = { id: "order-transfer", folio: "#order-transfer", status: "preparing", revision: 1,
    draft, comanda: { customerName: "Ana", lines: draft.lines, totalCents: 1500,
      revision: 1, confirmedAt: "2026-12-01T00:00:00.000Z" }, sale: null,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
  const paid: KitchenOrder = { ...prepared, status: "closed", revision: 2,
    sale: { orderId: prepared.id, method: "transfer", totalCents: 1500,
      concept: `LE-${prepared.id}`, paidAt: "2026-12-01T01:00:00.000Z" } };
  let finish: ((order: KitchenOrder) => void) | undefined;
  const payTransfer = vi.fn().mockRejectedValueOnce(new Error("response lost")).mockImplementationOnce(() =>
    new Promise<KitchenOrder>((resolve) => { finish = resolve; }));
  let stored = [prepared];
  setOrderService({ list: async () => stored, confirm: async () => { throw new Error("unexpected"); },
    cancel: async () => { throw new Error("unexpected"); }, payTransfer });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useOrderLifecycle(), { wrapper });
  await waitFor(() => expect(result.current.orders).toHaveLength(1));
  await act(async () => {
    await expect(result.current.payTransfer(prepared.id)).rejects.toThrow("response lost");
  });
  expect(result.current.paymentError).toBe("response lost");
  const first = result.current.payTransfer(prepared.id);
  const second = result.current.payTransfer(prepared.id);
  expect(second).toBe(first);
  await waitFor(() => expect(finish).toBeDefined());
  await act(async () => {
    stored = [paid];
    finish?.(paid);
    expect(await first).toEqual(paid);
  });
  expect(payTransfer).toHaveBeenCalledTimes(2);
  expect(payTransfer.mock.calls[1][0].requestId).toBe(payTransfer.mock.calls[0][0].requestId);
  await waitFor(() => expect(result.current.orders[0]?.status).toBe("closed"));
});

it("updates the shared orders query after preparation and reuses an ambiguous retry ID", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const prepared: KitchenOrder = { id: "order-prep", folio: "#order-prep", status: "preparing", revision: 1,
    draft, comanda: { customerName: "Ana", lines: draft.lines, totalCents: 1500,
      revision: 1, confirmedAt: "2026-12-01T00:00:00.000Z" }, sale: null, preparedLineIds: [], deliveredAt: null,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
  const ready: KitchenOrder = { ...prepared, revision: 2, preparedLineIds: ["water"] };
  let stored = [prepared];
  const setLinePrepared = vi.fn().mockRejectedValueOnce(new Error("response lost")).mockImplementationOnce(async () => {
    stored = [ready];
    return ready;
  });
  setOrderService({ list: async () => stored, confirm: async () => { throw new Error("unexpected"); },
    cancel: async () => { throw new Error("unexpected"); }, setLinePrepared });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useOrderLifecycle(), { wrapper });
  await waitFor(() => expect(result.current.orders).toHaveLength(1));
  await act(async () => {
    await expect(result.current.setLinePrepared(prepared.id, "water", true)).rejects.toThrow("response lost");
  });
  expect(result.current.preparationError).toBe("response lost");
  await act(async () => { await result.current.setLinePrepared(prepared.id, "water", true); });
  expect(setLinePrepared.mock.calls[1][0].requestId).toBe(setLinePrepared.mock.calls[0][0].requestId);
  await waitFor(() => expect(result.current.orders[0]?.preparedLineIds).toEqual(["water"]));
  expect(client.getQueryData<KitchenOrder[]>(["orders"])?.[0]).toEqual(ready);
});

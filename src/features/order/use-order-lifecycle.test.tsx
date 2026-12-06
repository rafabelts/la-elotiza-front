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

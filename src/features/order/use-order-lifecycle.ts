"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cancelOrder, confirmOrder, listOrders, payCashOrder, payTransferOrder, type CashPaymentInput, type OrderMutationInput, type TransferPaymentInput } from "./service";
import type { DraftOrder, KitchenOrder } from "./types";

export const ordersQueryKey = ["orders"] as const;

export function useOrderLifecycle() {
  const queryClient = useQueryClient();
  const ordersQuery = useQuery({ queryKey: ordersQueryKey, queryFn: listOrders, retry: false, staleTime: 0 });
  function cacheOrder(order: KitchenOrder) {
    queryClient.setQueryData<KitchenOrder[]>(ordersQueryKey, (current) => [
      ...(current ?? []).filter((candidate) => candidate.id !== order.id), order,
    ]);
    void queryClient.invalidateQueries({ queryKey: ordersQueryKey });
  }
  const mutation = useMutation({
    mutationFn: ({ kind, input }: { kind: "confirm" | "cancel"; input: OrderMutationInput }) =>
      kind === "confirm" ? confirmOrder(input) : cancelOrder(input),
    onSuccess: cacheOrder,
  });
  const paymentMutation = useMutation({ mutationFn: payCashOrder, onSuccess: cacheOrder });
  const transferMutation = useMutation({ mutationFn: payTransferOrder, onSuccess: cacheOrder });
  const inFlight = useRef<{ key: string; promise: Promise<KitchenOrder> } | null>(null);
  const retryOperation = useRef<{ key: string; requestId: string } | null>(null);
  const retryPayment = useRef<{ key: string; requestId: string } | null>(null);
  const retryTransfer = useRef<{ key: string; requestId: string } | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  function perform(kind: "confirm" | "cancel", draft: DraftOrder, orderId?: string): Promise<KitchenOrder> {
    const key = JSON.stringify({ kind, orderId, draft });
    if (inFlight.current) {
      if (inFlight.current.key === key) return inFlight.current.promise;
      return Promise.reject(new Error("Espera a que termine la operación actual."));
    }
    if (retryOperation.current?.key !== key) retryOperation.current = { key, requestId: crypto.randomUUID() };
    const current = orderId ? queryClient.getQueryData<KitchenOrder[]>(ordersQueryKey)?.find((candidate) => candidate.id === orderId) : undefined;
    if (orderId && !current) {
      const error = new Error("La orden ya no está disponible. Actualiza la pantalla.");
      setMutationError(error.message);
      return Promise.reject(error);
    }
    setMutationError(null);
    const input: OrderMutationInput = {
      draft, orderId, expectedRevision: current?.revision,
      requestId: retryOperation.current.requestId,
    };
    const promise = mutation.mutateAsync({ kind, input }).then((order) => {
      retryOperation.current = null;
      return order;
    }).catch((error: unknown) => {
      setMutationError(error instanceof Error ? error.message : "No se pudo guardar la orden.");
      throw error;
    }).finally(() => { inFlight.current = null; });
    inFlight.current = { key, promise };
    return promise;
  }

  function payCash(orderId: string, receivedCents: number): Promise<KitchenOrder> {
    const key = JSON.stringify({ kind: "cash", orderId, receivedCents });
    if (inFlight.current) {
      if (inFlight.current.key === key) return inFlight.current.promise;
      return Promise.reject(new Error("Espera a que termine la operación actual."));
    }
    if (retryPayment.current?.key !== key) retryPayment.current = { key, requestId: crypto.randomUUID() };
    const current = queryClient.getQueryData<KitchenOrder[]>(ordersQueryKey)?.find((candidate) => candidate.id === orderId);
    if (!current) {
      const error = new Error("La orden ya no está disponible. Actualiza la pantalla.");
      setPaymentError(error.message);
      return Promise.reject(error);
    }
    setPaymentError(null);
    const input: CashPaymentInput = {
      orderId, receivedCents, expectedRevision: current.revision,
      requestId: retryPayment.current.requestId,
    };
    const promise = paymentMutation.mutateAsync(input).then((order) => {
      retryPayment.current = null;
      return order;
    }).catch((error: unknown) => {
      setPaymentError(error instanceof Error ? error.message : "No se pudo cobrar la orden.");
      throw error;
    }).finally(() => { inFlight.current = null; });
    inFlight.current = { key, promise };
    return promise;
  }

  function payTransfer(orderId: string): Promise<KitchenOrder> {
    const key = JSON.stringify({ kind: "transfer", orderId });
    if (inFlight.current) {
      if (inFlight.current.key === key) return inFlight.current.promise;
      return Promise.reject(new Error("Espera a que termine la operación actual."));
    }
    if (retryTransfer.current?.key !== key) retryTransfer.current = { key, requestId: crypto.randomUUID() };
    const current = queryClient.getQueryData<KitchenOrder[]>(ordersQueryKey)?.find((candidate) => candidate.id === orderId);
    if (!current) {
      const error = new Error("La orden ya no está disponible. Actualiza la pantalla.");
      setPaymentError(error.message);
      return Promise.reject(error);
    }
    setPaymentError(null);
    const input: TransferPaymentInput = {
      orderId, expectedRevision: current.revision,
      requestId: retryTransfer.current.requestId,
    };
    const promise = transferMutation.mutateAsync(input).then((order) => {
      retryTransfer.current = null;
      return order;
    }).catch((error: unknown) => {
      setPaymentError(error instanceof Error ? error.message : "No se pudo cobrar la orden.");
      throw error;
    }).finally(() => { inFlight.current = null; });
    inFlight.current = { key, promise };
    return promise;
  }

  return {
    orders: ordersQuery.data ?? [],
    isLoading: ordersQuery.isPending,
    isError: ordersQuery.isError,
    refresh: ordersQuery.refetch,
    isSaving: mutation.isPending,
    mutationError,
    isPaying: paymentMutation.isPending || transferMutation.isPending,
    paymentError,
    confirm: (draft: DraftOrder, orderId?: string) => perform("confirm", draft, orderId),
    cancel: (draft: DraftOrder, orderId?: string) => perform("cancel", draft, orderId),
    payCash,
    payTransfer,
  };
}

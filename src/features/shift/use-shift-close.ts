"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { closeShift, getShiftSnapshot, openShift } from "./service";
import { requireAmountCents, salesSignature } from "./rules";
import type { ShiftCloseRecord, ShiftSnapshot } from "./types";

export const shiftQueryKey = ["shift"] as const;

export function useShiftClose() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: shiftQueryKey, queryFn: getShiftSnapshot, retry: false, staleTime: 0 });
  const opening = useMutation({ mutationFn: openShift, onSuccess: (snapshot) => {
    queryClient.setQueryData(shiftQueryKey, snapshot);
    void queryClient.invalidateQueries({ queryKey: shiftQueryKey });
  } });
  const closing = useMutation({ mutationFn: closeShift, onSuccess: (record) => {
    queryClient.setQueryData<ShiftSnapshot>(shiftQueryKey, (current) => current ? {
      ...current, id: null, revision: 0, startedAt: null, openingFundCents: null,
      sales: [], transferSales: [],
      totals: { saleCount: 0, totalSalesCents: 0, cashSalesCents: 0, transferSalesCents: 0, expectedCashCents: null },
      lastClose: record,
      closeHistory: [record, ...current.closeHistory.filter((saved) => saved.id !== record.id)],
    } : current);
    void queryClient.invalidateQueries({ queryKey: shiftQueryKey });
  } });
  const pending = useRef<{ key: string; promise: Promise<ShiftSnapshot | ShiftCloseRecord> } | null>(null);
  const retry = useRef<{ key: string; requestId: string } | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  function operate(kind: "open", amountCents: number): Promise<ShiftSnapshot>;
  function operate(kind: "close", amountCents: number): Promise<ShiftCloseRecord>;
  function operate(kind: "open" | "close", amountCents: number): Promise<ShiftSnapshot | ShiftCloseRecord> {
    const key = JSON.stringify({ kind, amountCents });
    if (pending.current) {
      if (pending.current.key === key) return pending.current.promise;
      return Promise.reject(new Error("Espera a que termine la operación actual."));
    }
    try { requireAmountCents(amountCents, kind === "open" ? "El fondo" : "El efectivo contado"); }
    catch (error) {
      const message = error instanceof Error ? error.message : "El monto no es válido.";
      setMutationError(message);
      return Promise.reject(error);
    }
    const snapshot = queryClient.getQueryData<ShiftSnapshot>(shiftQueryKey);
    if (!snapshot) {
      const error = new Error("El turno no está disponible. Actualiza la pantalla.");
      setMutationError(error.message);
      return Promise.reject(error);
    }
    if (retry.current?.key !== key) retry.current = { key, requestId: crypto.randomUUID() };
    setMutationError(null);
    const requestId = retry.current.requestId;
    const promise = (kind === "open"
      ? opening.mutateAsync({ openingFundCents: amountCents, expectedRevision: snapshot.revision, requestId })
      : closing.mutateAsync({ shiftId: snapshot.id ?? "", expectedRevision: snapshot.revision,
        expectedSalesSignature: salesSignature(snapshot.sales), countedCashCents: amountCents, requestId }))
      .then((result) => { retry.current = null; return result; })
      .catch((error: unknown) => {
        setMutationError(error instanceof Error ? error.message : "No se pudo guardar el corte.");
        throw error;
      }).finally(() => { pending.current = null; });
    pending.current = { key, promise };
    return promise;
  }

  return {
    snapshot: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refresh: query.refetch,
    isOpening: opening.isPending,
    isClosing: closing.isPending,
    mutationError,
    openShift: (openingFundCents: number) => operate("open", openingFundCents),
    closeShift: (countedCashCents: number) => operate("close", countedCashCents),
  };
}

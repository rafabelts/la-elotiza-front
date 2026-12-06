import { closeMockShift, getMockShiftSnapshot, openMockShift } from "./mock-service";
import type { CloseShiftInput, OpenShiftInput, ShiftCloseRecord, ShiftSnapshot } from "./types";

// Provisional boundary; no backend route has been specified.
export interface ShiftService {
  snapshot(): Promise<ShiftSnapshot>;
  open(input: OpenShiftInput): Promise<ShiftSnapshot>;
  close(input: CloseShiftInput): Promise<ShiftCloseRecord>;
}

const mockService: ShiftService = {
  snapshot: getMockShiftSnapshot,
  open: openMockShift,
  close: closeMockShift,
};

let service: ShiftService = mockService;

export function setShiftService(next: ShiftService): void { service = next; }
export function resetShiftService(): void { service = mockService; }
export function getShiftSnapshot(): Promise<ShiftSnapshot> { return service.snapshot(); }
export function openShift(input: OpenShiftInput): Promise<ShiftSnapshot> { return service.open(input); }
export function closeShift(input: CloseShiftInput): Promise<ShiftCloseRecord> { return service.close(input); }

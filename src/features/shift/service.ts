import { isMockData } from "@/lib/api/config";
import { apiShiftService } from "./api-service";
import { closeMockShift, getMockShiftSnapshot, openMockShift } from "./mock-service";
import type { CloseShiftInput, OpenShiftInput, ShiftCloseRecord, ShiftSnapshot } from "./types";

// Shared domain boundary for the API adapter and explicit demo service.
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

const defaultService = () => isMockData() ? mockService : apiShiftService;
let service: ShiftService | undefined;

export function setShiftService(next: ShiftService): void { service = next; }
export function resetShiftService(): void { service = undefined; }
export function getShiftSnapshot(): Promise<ShiftSnapshot> { return (service ?? defaultService()).snapshot(); }
export function openShift(input: OpenShiftInput): Promise<ShiftSnapshot> { return (service ?? defaultService()).open(input); }
export function closeShift(input: CloseShiftInput): Promise<ShiftCloseRecord> { return (service ?? defaultService()).close(input); }

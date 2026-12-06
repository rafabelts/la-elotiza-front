import { isMockData } from "@/lib/api/config";
import { readApiCatalog } from "./api-service";
import { readMockCatalog } from "./mock-service";
import type { Catalog } from "./types";

export interface CatalogReadService {
  readCatalog(): Promise<Catalog>;
}

const defaultService: CatalogReadService = { readCatalog: () => isMockData() ? readMockCatalog() : readApiCatalog() };
let service: CatalogReadService = defaultService;

export function setCatalogReadService(nextService: CatalogReadService): void {
  service = nextService;
}

export function resetCatalogReadService(): void {
  service = defaultService;
}

export async function readCatalog(): Promise<Catalog> {
  return service.readCatalog();
}

import { apiRequest } from "@/lib/api/client";
import type { Catalog, CatalogProduct, OptionGroup } from "./types";

export interface ApiMenuGroup {
  id: number; grupo_id: number; titulo: string; etiqueta: string; minimo: number;
  maximo: number | null; incluidas: number; presentacion_id: number | null;
  opciones: { id: number; nombre: string; precio: number; disponible: boolean }[];
}
export interface ApiMenuProduct {
  id: number; nombre: string; descripcion: string; precio: number | null;
  disponible: boolean; presentaciones: { id: number; nombre: string; precio: number }[];
  grupos: ApiMenuGroup[];
}
export interface ApiMenuCategory { id: number; nombre: string; productos: ApiMenuProduct[] }
export const cents = (amount: number): number => Math.round(amount * 100);

export function mapMenu(categories: ApiMenuCategory[]): Catalog {
  return {
    categories: categories.map((category) => ({ id: String(category.id), name: category.nombre })),
    products: categories.flatMap((category) => category.productos.filter((p) => p.disponible).map((product): CatalogProduct => {
      const sizes: OptionGroup[] = product.presentaciones.length ? [{
        id: "size", label: "Presentación", selection: "single", minSelections: 1,
        maxSelections: 1, priceRole: "base", options: product.presentaciones.map((size) => ({
          id: String(size.id), label: size.nombre, priceCents: cents(size.precio),
        })),
      }] : [];
      return {
        id: String(product.id), categoryId: String(category.id), name: product.nombre,
        description: product.descripcion, allowsSpecialInstructions: true,
        basePriceCents: cents(product.precio ?? product.presentaciones[0]?.precio ?? 0),
        optionGroups: [...sizes, ...product.grupos.map((group): OptionGroup => ({
          id: String(group.id), label: group.titulo || group.etiqueta,
          selection: group.maximo === 1 ? "single" : "multiple",
          minSelections: group.minimo, maxSelections: group.maximo ?? undefined,
          appliesToSizeId: group.presentacion_id === null ? undefined : String(group.presentacion_id),
          includedCheapestSelections: group.incluidas,
          options: group.opciones.filter((o) => o.disponible).map((option) => ({
            id: String(option.id), label: option.nombre, priceCents: cents(option.precio),
          })),
        }))],
      };
    })),
  };
}
export async function readApiCatalog(): Promise<Catalog> {
  return mapMenu(await apiRequest<ApiMenuCategory[]>("/menu"));
}

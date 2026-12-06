import { describe, expect, it } from "vitest";
import { mapMenu, type ApiMenuCategory } from "./api-service";
import { calculateUnitPriceCents, validateConfiguration } from "./rules";

const menu: ApiMenuCategory[] = [{ id: 42, nombre: "Menú del día", productos: [{
  id: 7, nombre: "Especial", descripcion: "Preparado", precio: null, disponible: true,
  presentaciones: [{ id: 10, nombre: "Chico", precio: 40.25 }, { id: 20, nombre: "Grande", precio: 60 }],
  grupos: [{ id: 30, grupo_id: 3, titulo: "Toppings", etiqueta: "Topping", minimo: 1, maximo: 2, incluidas: 1, presentacion_id: 20,
    opciones: [{ id: 31, nombre: "Barato", precio: 5, disponible: true }, { id: 32, nombre: "Premium", precio: 12.5, disponible: true }, { id: 33, nombre: "Agotado", precio: 10, disponible: false }],
  }],
}, { id: 8, nombre: "Agotado", descripcion: "", precio: 20, disponible: false, presentaciones: [], grupos: [] }] }];

describe("real menu adapter", () => {
  it("preserves database IDs and converts peso prices into integer cents", () => {
    const catalog = mapMenu(menu);
    expect(catalog.categories).toEqual([{ id: "42", name: "Menú del día" }]);
    expect(catalog.products).toHaveLength(1);
    expect(catalog.products[0]).toMatchObject({ id: "7", categoryId: "42", basePriceCents: 4025 });
    expect(catalog.products[0].optionGroups[0].options[0].priceCents).toBe(4025);
    expect(catalog.products[0].optionGroups[1].options.map((option) => option.id)).toEqual(["31", "32"]);
  });

  it("only enforces presentation-specific required groups for their presentation", () => {
    const product = mapMenu(menu).products[0];
    expect(validateConfiguration(product, { size: ["10"] }, 1).valid).toBe(true);
    expect(validateConfiguration(product, { size: ["20"] }, 1).valid).toBe(false);
    expect(validateConfiguration(product, { size: ["20"], "30": ["31"] }, 1).valid).toBe(true);
  });

  it("matches backend pricing by including the cheapest selected modifiers", () => {
    const product = mapMenu(menu).products[0];
    expect(calculateUnitPriceCents(product, { size: ["20"], "30": ["32", "31"] })).toBe(7250);
    expect(calculateUnitPriceCents(product, { size: ["20"], "30": ["32"] })).toBe(6000);
    expect(calculateUnitPriceCents(product, { size: ["10"], "30": ["31", "32"] })).toBe(4025);
  });
});

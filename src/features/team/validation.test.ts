import { describe, expect, it } from "vitest";
import { normalizedTeamName, teamNameKey, validateAddTeamMember } from "./validation";

describe("team member validation", () => {
  it("normalizes a name and accepts exactly four ASCII PIN digits and a supported role", () => {
    expect(normalizedTeamName("  María   López  ")).toBe("María López");
    expect(teamNameKey(" MARÍA  LÓPEZ ")).toBe(teamNameKey("María López"));
    expect(validateAddTeamMember({ name: "  Carmen  Ríos ", pin: "0123", role: "cajero" }))
      .toEqual({ ok: true, value: { name: "Carmen Ríos", pin: "0123", role: "cajero" } });
  });

  it("returns field-specific failures for invalid name, PIN, and role", () => {
    expect(validateAddTeamMember(null)).toMatchObject({ ok: false, code: "validation" });
    expect(validateAddTeamMember({ name: "   ", pin: "1234", role: "cajero" }))
      .toMatchObject({ ok: false, field: "name" });
    for (const pin of ["123", "12345", "12x4", "１２３４", 1234]) {
      expect(validateAddTeamMember({ name: "Carmen", pin, role: "cajero" }))
        .toMatchObject({ ok: false, field: "pin" });
    }
    expect(validateAddTeamMember({ name: "Carmen", pin: "1234", role: "admin" }))
      .toMatchObject({ ok: false, field: "role" });
  });
});

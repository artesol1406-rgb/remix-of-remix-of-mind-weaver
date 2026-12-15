import { describe, expect, it } from "vitest";
import { memoryChunks, memorySnapshot, needsCrystal, validateCrystal } from "./memory-crystals";

describe("memorias del laboratorio", () => {
  it("procesa toda la fuente sin perder el final", () => {
    const original = "Recuerdo importante ".repeat(4000) + "ÚLTIMA DECISIÓN";
    expect(memoryChunks(original).join("")).toBe(original);
    expect(memoryChunks(original).every(c => c.length <= 24000)).toBe(true);
  });
  it("incluye todas las memorias, diario, versiones y conversación", () => {
    const snapshot = memorySnapshot({ messages: [{ role: "user", ts: "hoy", content: "primer recuerdo" }], memory: "regla", journal: "decisión", selfTalk: "idea", memoryHistory: "versión anterior" });
    for (const value of ["primer recuerdo", "regla", "decisión", "idea", "versión anterior"]) expect(snapshot).toContain(value);
  });
  it("exige un cristal más pequeño y conserva la fuente ante un resultado inválido", () => {
    expect(validateCrystal("fuente extensa con hechos", "hechos")).toBe("hechos");
    expect(() => validateCrystal("breve", "un resumen más largo")).toThrow();
    expect(() => validateCrystal("original", "")).toThrow();
    expect(() => validateCrystal("x".repeat(10000), "x".repeat(6001))).toThrow();
  });
  it("compacta cuando crece el contexto, no vuelve a procesar intercambios cubiertos", () => {
    expect(needsCrystal(24, 0, 0)).toBe(true);
    expect(needsCrystal(24, 12, 0)).toBe(false);
    expect(needsCrystal(1, 0, 16001)).toBe(true);
  });
});
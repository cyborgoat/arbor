import { describe, it, expect } from "vitest";
import type { EdgeType } from "./graph.gen";

describe("graph types", () => {
  it("edge type should be valid strings", () => {
    const prerequisite: EdgeType = "prerequisite";
    const related: EdgeType = "related";
    
    expect(prerequisite).toBe("prerequisite");
    expect(related).toBe("related");
  });
});

import { describe, expect, it, vi } from "vitest";
import { materialBuffer } from "./material-buffer";

const draft = { filename: "Field notes.md", content: "First observation" };

describe("materialBuffer", () => {
  it("flushes the latest draft once when leaving before autosave", async () => {
    const write = vi.fn(async () => ({ id: "a" }));
    const buffer = materialBuffer("a", write);
    buffer.stage({ ...draft, content: "First" });
    buffer.stage(draft);
    expect(await buffer.flush()).toBe(true);
    await buffer.flush();
    expect(write).toHaveBeenCalledExactlyOnceWith({ ...draft, materialId: "a" });
  });

  it("waits for in-flight saves and follows a changed attachment ID", async () => {
    const write = vi.fn(async () => ({ id: "b" }));
    const buffer = materialBuffer("a", write);
    buffer.stage(draft);
    const saving = buffer.flush();
    const next = { ...draft, content: "Second observation" };
    buffer.stage(next);
    expect(await Promise.all([saving, buffer.flush()])).toEqual([true, true]);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith({ ...next, materialId: "b" });
  });

  it("blocks navigation on failure and retains the draft for retry", async () => {
    const write = vi.fn(async () => ({ id: "a" })).mockRejectedValueOnce(new Error("Storage full"));
    const buffer = materialBuffer("a", write);
    buffer.stage(draft);
    expect(await buffer.flush()).toBe(false);
    expect(await buffer.flush()).toBe(true);
    expect(write).toHaveBeenLastCalledWith({ ...draft, materialId: "a" });
  });
});

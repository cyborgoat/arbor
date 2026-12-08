import { describe, expect, it } from "vitest";
import {
  attachmentKindLabel,
  isMarkdownFilename,
  isTextAttachment,
} from "./attachment-kind";

describe("attachment-kind", () => {
  it("treats UTF-8 text/plain files as readable text", () => {
    expect(isTextAttachment({ mime: "text/plain", filename: "notes.txt" })).toBe(true);
    expect(isTextAttachment({ mime: "text/plain", filename: "guide.md" })).toBe(true);
    expect(isTextAttachment({ mime: "image/png", filename: "diagram.png" })).toBe(false);
    expect(isTextAttachment({ mime: "application/pdf", filename: "paper.pdf" })).toBe(false);
  });

  it("detects markdown by filename extension", () => {
    expect(isMarkdownFilename("Overview.MD")).toBe(true);
    expect(isMarkdownFilename("notes.markdown")).toBe(true);
    expect(isMarkdownFilename("notes.txt")).toBe(false);
  });

  it("labels attachment kinds for the UI", () => {
    expect(attachmentKindLabel({ mime: "text/plain", filename: "a.md" })).toBe("Markdown");
    expect(attachmentKindLabel({ mime: "text/plain", filename: "a.txt" })).toBe("Text");
    expect(attachmentKindLabel({ mime: "image/webp", filename: "a.webp" })).toBe("Image");
    expect(attachmentKindLabel({ mime: "application/pdf", filename: "a.pdf" })).toBe("PDF");
  });
});

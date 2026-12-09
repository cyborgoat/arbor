import { describe, expect, it } from "vitest";
import {
  attachmentKindLabel,
  attachmentTitle,
  isMarkdownFilename,
  isStudyGuideAttachment,
  isTextAttachment,
  withAttachmentExtension,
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

  it("strips text extensions for display titles", () => {
    expect(attachmentTitle("Attention heads overview.md")).toBe("Attention heads overview");
    expect(attachmentTitle("Notes.markdown")).toBe("Notes");
    expect(attachmentTitle("draft.txt")).toBe("draft");
    expect(attachmentTitle("plain")).toBe("plain");
  });

  it("preserves the original extension when renaming by title", () => {
    expect(withAttachmentExtension("New title", "Old.md")).toBe("New title.md");
    expect(withAttachmentExtension("New title.md", "Old.txt")).toBe("New title.txt");
  });

  it("detects study guides from the attachment flag", () => {
    expect(isStudyGuideAttachment({ studyGuide: true })).toBe(true);
    expect(isStudyGuideAttachment({ studyGuide: false })).toBe(false);
  });

  it("labels attachment kinds for the UI", () => {
    expect(attachmentKindLabel({ mime: "text/plain", filename: "Attention.md", studyGuide: true })).toBe("Study guide");
    expect(attachmentKindLabel({ mime: "text/plain", filename: "a.md", studyGuide: false })).toBe("Note");
    expect(attachmentKindLabel({ mime: "text/plain", filename: "a.txt", studyGuide: false })).toBe("Text");
    expect(attachmentKindLabel({ mime: "image/webp", filename: "a.webp", studyGuide: false })).toBe("Image");
    expect(attachmentKindLabel({ mime: "application/pdf", filename: "a.pdf", studyGuide: false })).toBe("PDF");
  });
});

import type { Attachment } from "@/lib/attachments.gen";

export function isImageAttachment(file: Pick<Attachment, "mime">) {
  return file.mime.startsWith("image/");
}

export function isPdfAttachment(file: Pick<Attachment, "mime">) {
  return file.mime === "application/pdf";
}

/** Text and Markdown attachments are stored as UTF-8 `text/plain`. */
export function isTextAttachment(file: Pick<Attachment, "mime" | "filename">) {
  if (file.mime !== "text/plain") return false;
  return !isImageAttachment(file) && !isPdfAttachment(file);
}

export function isMarkdownFilename(filename: string) {
  const lower = filename.toLowerCase();
  return lower.endsWith(".md") || lower.endsWith(".markdown");
}

/** Display title without a trailing text/Markdown extension. */
export function attachmentTitle(filename: string) {
  return filename.replace(/\.(md|markdown|txt)$/i, "");
}

export function attachmentExtension(filename: string) {
  return /\.(md|markdown|txt)$/i.exec(filename)?.[0] ?? "";
}

/** Keep the original text/Markdown extension while the user edits the title stem. */
export function withAttachmentExtension(title: string, filename: string) {
  const extension = attachmentExtension(filename) || (isMarkdownFilename(filename) ? ".md" : ".txt");
  const stem = attachmentTitle(title).trim() || "Note";
  return `${stem}${extension}`;
}

export function isStudyGuideAttachment(file: Pick<Attachment, "studyGuide">) {
  return file.studyGuide;
}

export function attachmentKindLabel(file: Pick<Attachment, "mime" | "filename" | "studyGuide">) {
  if (isPdfAttachment(file)) return "PDF";
  if (isImageAttachment(file)) return "Image";
  if (isStudyGuideAttachment(file)) return "Study guide";
  if (isMarkdownFilename(file.filename)) return "Note";
  if (isTextAttachment(file)) return "Text";
  return "File";
}

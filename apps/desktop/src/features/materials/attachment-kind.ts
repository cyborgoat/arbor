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

export function attachmentKindLabel(file: Pick<Attachment, "mime" | "filename">) {
  if (isPdfAttachment(file)) return "PDF";
  if (isImageAttachment(file)) return "Image";
  if (isMarkdownFilename(file.filename)) return "Markdown";
  if (isTextAttachment(file)) return "Text";
  return "File";
}

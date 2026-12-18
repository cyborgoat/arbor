import { BookOpen, File, FileText, Image } from "lucide-react";
import type { Attachment } from "@/lib/attachments.gen";
import { cn } from "@/lib/utils";
import { isImageAttachment, isTextAttachment } from "./attachment-kind";

export function MaterialIcon({ file }: { file: Attachment }) {
  const Icon = file.studyGuide ? BookOpen : isImageAttachment(file) ? Image : isTextAttachment(file) ? FileText : File;
  return (
    <Icon
      className={cn("size-4 shrink-0", file.studyGuide ? "text-primary" : "text-muted-foreground")}
      aria-hidden="true"
    />
  );
}

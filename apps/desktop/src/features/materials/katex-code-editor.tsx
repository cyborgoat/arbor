import { useMemo } from "react";
import {
  useCodeBlockEditorContext,
  type CodeBlockEditorDescriptor,
  type CodeBlockEditorProps,
} from "@mdxeditor/editor";
import katex from "katex";
import { useMaterialEditorMode } from "./material-editor-mode";
import { cn } from "@/lib/utils";

function KatexCodeEditor({ code }: CodeBlockEditorProps) {
  const context = useCodeBlockEditorContext();
  const { readOnly } = useMaterialEditorMode();
  const html = useMemo(
    () =>
      katex.renderToString(code || "\\,", {
        throwOnError: false,
        displayMode: true,
        strict: "ignore",
      }),
    [code],
  );

  return (
    <div
      className="arbor-math arbor-math-display my-3 space-y-2"
      onKeyDown={(event) => event.nativeEvent.stopImmediatePropagation()}
    >
      <div
        className="overflow-x-auto py-1 text-foreground"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {!readOnly && (
        <textarea
          aria-label="KaTeX source"
          value={code}
          rows={Math.min(12, Math.max(3, code.split("\n").length + 1))}
          onChange={(event) => context.setCode(event.target.value)}
          className={cn(
            "w-full resize-y rounded-xl border border-border/80 bg-background px-3 py-2",
            "font-mono text-xs leading-relaxed text-foreground outline-none",
            "focus-visible:ring-2 focus-visible:ring-ring/40",
          )}
        />
      )}
    </div>
  );
}

/** Fallback for fenced ```math / ```katex blocks; preferred form is `$…$` / `$$…$$`. */
export const katexCodeBlockDescriptor: CodeBlockEditorDescriptor = {
  priority: 90,
  match: (language) => {
    const lang = (language ?? "").toLowerCase();
    return lang === "math" || lang === "katex" || lang === "latex";
  },
  Editor: KatexCodeEditor,
};

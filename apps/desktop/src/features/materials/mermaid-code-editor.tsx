import { useEffect, useId, useRef, useState } from "react";
import {
  useCodeBlockEditorContext,
  type CodeBlockEditorDescriptor,
  type CodeBlockEditorProps,
} from "@mdxeditor/editor";
import { useMaterialEditorMode } from "./material-editor-mode";
import { cn } from "@/lib/utils";

function MermaidDiagram({ code }: { code: string }) {
  const reactId = useId().replace(/:/g, "");
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;

    void (async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "neutral",
          fontFamily: "inherit",
        });
        const id = `arbor-mermaid-${reactId}-${Math.random().toString(36).slice(2, 8)}`;
        const source = code.trim() || "flowchart TD\n  empty[Empty diagram]";
        const { svg } = await mermaid.render(id, source);
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = svg;
        setError(undefined);
      } catch (reason) {
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = "";
        setError(reason instanceof Error ? reason.message : "Couldn’t render this Mermaid diagram.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  return (
    <div className="space-y-2">
      <div
        ref={hostRef}
        className="arbor-mermaid overflow-x-auto rounded-xl bg-muted/35 px-3 py-4 text-foreground [&_svg]:mx-auto [&_svg]:max-w-full"
      />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function MermaidCodeEditor({ code }: CodeBlockEditorProps) {
  const context = useCodeBlockEditorContext();
  const { readOnly } = useMaterialEditorMode();

  return (
    <div
      className="my-3 space-y-2"
      onKeyDown={(event) => event.nativeEvent.stopImmediatePropagation()}
    >
      <MermaidDiagram code={code} />
      {!readOnly && (
        <textarea
          aria-label="Mermaid source"
          value={code}
          rows={Math.min(16, Math.max(4, code.split("\n").length + 1))}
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

export const mermaidCodeBlockDescriptor: CodeBlockEditorDescriptor = {
  priority: 100,
  match: (language) => (language ?? "").toLowerCase() === "mermaid",
  Editor: MermaidCodeEditor,
};

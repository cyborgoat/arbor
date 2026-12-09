import { useState, type ReactElement } from "react";
import {
  $getNodeByKey,
  DecoratorNode,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import katex from "katex";
import { useMaterialEditorMode } from "./material-editor-mode";
import { cn } from "@/lib/utils";

export type MathMode = "inline" | "display";

export type SerializedMathNode = Spread<
  {
    value: string;
    mode: MathMode;
  },
  SerializedLexicalNode
>;

function renderKatex(value: string, displayMode: boolean): string {
  return katex.renderToString(value || "\\,", {
    throwOnError: false,
    displayMode,
    strict: "ignore",
  });
}

function MathEditor({
  nodeKey,
  value,
  mode,
  parentEditor,
}: {
  nodeKey: NodeKey;
  value: string;
  mode: MathMode;
  parentEditor: LexicalEditor;
}) {
  const { readOnly } = useMaterialEditorMode();
  const [editing, setEditing] = useState(false);
  const displayMode = mode === "display";
  const showEditor = editing && !readOnly;
  const html = renderKatex(value, displayMode);

  function setValue(next: string) {
    parentEditor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if ($isMathNode(node)) {
        node.setValue(next);
      }
    });
  }

  return (
    <span
      className={cn(
        "arbor-math",
        displayMode ? "arbor-math-display my-3 block overflow-x-auto py-1" : "arbor-math-inline inline-block align-middle",
      )}
      onKeyDown={(event) => event.nativeEvent.stopImmediatePropagation()}
    >
      {showEditor ? (
        <textarea
          aria-label={displayMode ? "Display math source" : "Inline math source"}
          autoFocus
          value={value}
          rows={displayMode ? Math.min(8, Math.max(2, value.split("\n").length + 1)) : 1}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => setEditing(false)}
          className={cn(
            "w-full resize-y rounded-md border border-border/80 bg-background px-2 py-1",
            "font-mono text-xs leading-relaxed text-foreground outline-none",
            "focus-visible:ring-2 focus-visible:ring-ring/40",
            !displayMode && "min-w-[8rem]",
          )}
        />
      ) : (
        <span
          role={readOnly ? "img" : "button"}
          tabIndex={readOnly ? undefined : 0}
          className={cn(
            "rounded-sm text-left text-foreground",
            !readOnly && "cursor-text hover:outline hover:outline-1 hover:outline-border/70",
            displayMode && "block w-full",
          )}
          aria-label={readOnly ? "Math equation" : "Edit math equation"}
          onClick={() => {
            if (!readOnly) setEditing(true);
          }}
          onKeyDown={(event) => {
            if (readOnly) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setEditing(true);
            }
          }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </span>
  );
}

export class MathNode extends DecoratorNode<ReactElement> {
  __value: string;
  __mode: MathMode;

  static getType(): string {
    return "arbor-math";
  }

  static clone(node: MathNode): MathNode {
    return new MathNode(node.__value, node.__mode, node.__key);
  }

  constructor(value: string, mode: MathMode, key?: NodeKey) {
    super(key);
    this.__value = value;
    this.__mode = mode;
  }

  static importJSON(serializedNode: SerializedMathNode): MathNode {
    return $createMathNode(serializedNode.value, serializedNode.mode);
  }

  exportJSON(): SerializedMathNode {
    return {
      type: "arbor-math",
      version: 1,
      value: this.__value,
      mode: this.__mode,
    };
  }

  createDOM(): HTMLElement {
    return document.createElement(this.__mode === "inline" ? "span" : "div");
  }

  updateDOM(): boolean {
    return false;
  }

  isInline(): boolean {
    return this.__mode === "inline";
  }

  isKeyboardSelectable(): boolean {
    return true;
  }

  getValue(): string {
    return this.__value;
  }

  getMode(): MathMode {
    return this.__mode;
  }

  setValue(value: string): void {
    this.getWritable().__value = value;
  }

  decorate(parentEditor: LexicalEditor): ReactElement {
    return (
      <MathEditor
        nodeKey={this.getKey()}
        value={this.__value}
        mode={this.__mode}
        parentEditor={parentEditor}
      />
    );
  }
}

export function $createMathNode(value: string, mode: MathMode): MathNode {
  return new MathNode(value, mode);
}

export function $isMathNode(node: LexicalNode | null | undefined): node is MathNode {
  return node instanceof MathNode;
}

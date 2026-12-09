import {
  addExportVisitor$,
  addImportVisitor$,
  addLexicalNode$,
  addMdastExtension$,
  addSyntaxExtension$,
  addToMarkdownExtension$,
  realmPlugin,
  type LexicalExportVisitor,
  type MdastImportVisitor,
} from "@mdxeditor/editor";
import { $isElementNode } from "lexical";
import { mathFromMarkdown, mathToMarkdown } from "mdast-util-math";
import { math } from "micromark-extension-math";
import type { InlineMath, Math as MdastMath } from "mdast-util-math";
import { $createMathNode, $isMathNode, MathNode } from "./math-node";

const MdastMathVisitor: MdastImportVisitor<MdastMath | InlineMath> = {
  testNode: (node) => node.type === "math" || node.type === "inlineMath",
  visitNode({ mdastNode, lexicalParent }) {
    if (!$isElementNode(lexicalParent)) return;
    const mode = mdastNode.type === "math" ? "display" : "inline";
    lexicalParent.append($createMathNode(mdastNode.value, mode));
  },
};

const LexicalMathVisitor: LexicalExportVisitor<MathNode, MdastMath | InlineMath> = {
  testLexicalNode: $isMathNode,
  visitLexicalNode({ lexicalNode, mdastParent, actions }) {
    const value = lexicalNode.getValue();
    const mdastNode =
      lexicalNode.getMode() === "display"
        ? ({ type: "math", value } as MdastMath)
        : ({ type: "inlineMath", value } as InlineMath);
    actions.appendToParent(mdastParent, mdastNode);
  },
};

/**
 * Parses `$…$` / `$$…$$` math and renders it with KaTeX in the materials editor.
 */
export const mathPlugin = realmPlugin({
  init(realm) {
    realm.pubIn({
      [addSyntaxExtension$]: math(),
      [addMdastExtension$]: mathFromMarkdown(),
      [addToMarkdownExtension$]: mathToMarkdown(),
      [addImportVisitor$]: MdastMathVisitor,
      [addExportVisitor$]: LexicalMathVisitor,
      [addLexicalNode$]: MathNode,
    });
  },
});

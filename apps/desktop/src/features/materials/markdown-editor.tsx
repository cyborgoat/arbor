import { Suspense, lazy, useEffect, useRef, type ComponentProps } from "react";
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  ChangeCodeMirrorLanguage,
  CodeToggle,
  ConditionalContents,
  CreateLink,
  DiffSourceToggleWrapper,
  InsertCodeBlock,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  Separator,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  tablePlugin,
  type EditorInFocus,
  type MDXEditorMethods,
} from "@mdxeditor/editor";
import { CODE_BLOCK_LANGUAGES } from "./code-block-languages";
import { katexCodeBlockDescriptor } from "./katex-code-editor";
import { MaterialEditorModeProvider } from "./material-editor-mode";
import { mathPlugin } from "./math-plugin";
import { mermaidCodeBlockDescriptor } from "./mermaid-code-editor";
import { cn } from "@/lib/utils";

function handleEditorTableWheel(wrapper: HTMLElement, event: WheelEvent) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (!target.closest("table")) return;

  const inner = wrapper.querySelector<HTMLElement>(".mdxeditor-root-contenteditable");
  let scrollContainer: HTMLElement | null =
    inner && inner.scrollHeight > inner.clientHeight ? inner : null;

  if (!scrollContainer) {
    let node: HTMLElement | null = target.parentElement;
    while (node && wrapper.contains(node)) {
      const { overflowY } = getComputedStyle(node);
      if (
        (overflowY === "auto" || overflowY === "scroll") &&
        node.scrollHeight > node.clientHeight
      ) {
        scrollContainer = node;
        break;
      }
      node = node.parentElement;
    }
  }

  scrollContainer ??= document.scrollingElement as HTMLElement | null;
  if (!scrollContainer) return;

  const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight;
  if (maxScroll <= 0) return;

  const nextScrollTop = Math.min(
    maxScroll,
    Math.max(0, scrollContainer.scrollTop + event.deltaY),
  );

  if (nextScrollTop !== scrollContainer.scrollTop) {
    scrollContainer.scrollTop = nextScrollTop;
    event.preventDefault();
  }
}

function MarkdownEditorToolbar() {
  return (
    <DiffSourceToggleWrapper options={["rich-text", "source"]}>
      <ConditionalContents
        options={[
          {
            when: (editor: EditorInFocus | null) => editor?.editorType === "codeblock",
            contents: () => <ChangeCodeMirrorLanguage />,
          },
          {
            fallback: () => (
              <>
                <UndoRedo />
                <Separator />
                <BlockTypeSelect />
                <Separator />
                <BoldItalicUnderlineToggles />
                <CodeToggle />
                <Separator />
                <ListsToggle />
                <Separator />
                <CreateLink />
                <InsertTable />
                <InsertThematicBreak />
                <InsertCodeBlock />
              </>
            ),
          },
        ]}
      />
    </DiffSourceToggleWrapper>
  );
}

const editorPlugins = [
  headingsPlugin(),
  quotePlugin(),
  listsPlugin(),
  thematicBreakPlugin(),
  markdownShortcutPlugin(),
  linkPlugin(),
  linkDialogPlugin(),
  tablePlugin(),
  mathPlugin(),
  codeBlockPlugin({
    defaultCodeBlockLanguage: "txt",
    codeBlockEditorDescriptors: [mermaidCodeBlockDescriptor, katexCodeBlockDescriptor],
  }),
  codeMirrorPlugin({ codeBlockLanguages: CODE_BLOCK_LANGUAGES }),
  diffSourcePlugin({ viewMode: "rich-text" }),
  toolbarPlugin({
    toolbarContents: () => <MarkdownEditorToolbar />,
    toolbarClassName: "arbor-mdx-toolbar",
  }),
];

function MarkdownEditor({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  fillHeight = false,
  className,
  placeholder = "Write your note in Markdown…",
}: {
  value: string;
  onChange: (markdown: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  fillHeight?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const editorRef = useRef<MDXEditorMethods>(null);
  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef(value);
  const viewing = readOnly || disabled;

  useEffect(() => {
    if (value === lastEmittedRef.current) {
      return;
    }
    editorRef.current?.setMarkdown(value);
    lastEmittedRef.current = value;
  }, [value]);

  useEffect(() => {
    const wrapper = editorWrapperRef.current;
    if (!wrapper) return;

    const onWheel = (event: WheelEvent) => handleEditorTableWheel(wrapper, event);
    wrapper.addEventListener("wheel", onWheel, { passive: false });
    return () => wrapper.removeEventListener("wheel", onWheel);
  }, []);

  function handleChange(markdown: string, initialMarkdownNormalize: boolean) {
    // Opening a file must never rewrite it or strip the unique seed of a new note.
    if (initialMarkdownNormalize) return;
    lastEmittedRef.current = markdown;
    onChange(markdown);
  }

  return (
    <MaterialEditorModeProvider value={{ readOnly: viewing }}>
      <div
        ref={editorWrapperRef}
        data-mode={viewing ? "read" : "edit"}
        className={cn(
          "arbor-mdx-editor overflow-hidden bg-transparent",
          fillHeight && "arbor-mdx-editor-fill flex min-h-0 flex-1 flex-col",
          disabled && "pointer-events-none opacity-50",
          className,
        )}
      >
        <MDXEditor
          ref={editorRef}
          markdown={value}
          onChange={handleChange}
          readOnly={viewing}
          placeholder={placeholder}
          contentEditableClassName="arbor-mdx-prose arbor-mdx-content"
          className="arbor-mdx-root"
          plugins={editorPlugins}
        />
      </div>
    </MaterialEditorModeProvider>
  );
}

const LazyMarkdownEditor = lazy(async () => ({
  default: MarkdownEditor,
}));

export function MarkdownEditorLazy(props: ComponentProps<typeof MarkdownEditor>) {
  return (
    <Suspense
      fallback={
        <div
          className={cn(
            "px-1 py-8 text-center text-sm text-muted-foreground",
            props.fillHeight && "flex min-h-0 flex-1 items-center justify-center",
          )}
        >
          Loading editor…
        </div>
      }
    >
      <LazyMarkdownEditor {...props} />
    </Suspense>
  );
}

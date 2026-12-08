import { Children, isValidElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { cn } from "@/lib/utils";

function fencedLanguage(className?: string) {
  const match = /language-([\w-]+)/.exec(className ?? "");
  return match?.[1];
}

function getFencedCodeFromPreChild(children: ReactNode) {
  const child = Children.toArray(children)[0];
  if (!isValidElement<{ className?: string; children?: ReactNode }>(child)) {
    return null;
  }
  return {
    language: fencedLanguage(child.props.className),
    source: String(child.props.children ?? "").replace(/\n$/, ""),
  };
}

const components: Components = {
  h1: ({ children }) => (
    <h1 className="mt-8 first:mt-0 text-2xl font-medium tracking-tight text-foreground [font-family:var(--font-display)]">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-7 text-xl font-medium tracking-tight text-foreground [font-family:var(--font-display)]">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-6 text-lg font-semibold tracking-tight text-foreground">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-5 text-base font-semibold text-foreground">{children}</h4>
  ),
  p: ({ children }) => (
    <p className="mt-3 first:mt-0 text-base leading-7 text-foreground/85 wrap-anywhere">{children}</p>
  ),
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="font-medium text-primary underline decoration-primary/35 underline-offset-3 transition-colors hover:decoration-primary"
      rel="noreferrer"
      target={href?.startsWith("http") ? "_blank" : undefined}
    >
      {children}
    </a>
  ),
  code: ({ className, children }) => {
    if (fencedLanguage(className)) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.9em] text-foreground wrap-anywhere">
        {children}
      </code>
    );
  },
  pre: ({ children }) => {
    const fenced = getFencedCodeFromPreChild(children);
    return (
      <pre
        className={cn(
          "mt-4 max-w-full overflow-x-auto rounded-xl border border-border/85 bg-muted/55 p-3.5 text-sm leading-relaxed",
          fenced?.language && "relative",
        )}
      >
        {fenced?.language && (
          <span className="mb-2 block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {fenced.language}
          </span>
        )}
        {children}
      </pre>
    );
  },
  ul: ({ children }) => (
    <ul className="mt-3 list-disc space-y-1.5 pl-5 text-base leading-7 text-foreground/85">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-base leading-7 text-foreground/85">{children}</ol>
  ),
  li: ({ children }) => <li className="wrap-anywhere marker:text-muted-foreground">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="mt-4 border-l-2 border-primary/35 pl-4 text-base leading-7 text-muted-foreground italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-8 border-0 border-t border-border/80" />,
  table: ({ children }) => (
    <div className="mt-4 w-full max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="border-b border-border/80 bg-muted/50">{children}</thead>
  ),
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: ({ children }) => <tr className="border-b border-border/55">{children}</tr>,
  th: ({ children }) => (
    <th className="px-3 py-2 text-left align-middle text-xs font-semibold text-muted-foreground">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-2 align-middle text-base leading-7 text-foreground/85">{children}</td>
  ),
  img: ({ src, alt }) => (
    <img src={src} alt={alt ?? ""} className="my-3 h-auto max-w-full rounded-xl border border-border/70" />
  ),
};

export function MarkdownContent({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("arbor-prose w-full min-w-0 max-w-full", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

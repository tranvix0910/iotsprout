import { Children, isValidElement, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { headingId } from "./legal";

const text = (node: ReactNode): string =>
  Children.toArray(node)
    .map((c) =>
      typeof c === "string" || typeof c === "number"
        ? String(c)
        : isValidElement<{ children?: ReactNode }>(c)
          ? text(c.props.children)
          : "",
    )
    .join("");

/**
 * Legal pages as React elements (raw HTML dropped, unsafe URLs filtered by react-markdown).
 * Headings get ids so the notices' "License text N" links work.
 */
const components: Components = {
  h2: ({ children }) => (
    <h2 id={headingId(text(children))} className="mt-10 text-xl font-semibold text-stone-50">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 id={headingId(text(children))} className="mt-6 text-base font-semibold text-stone-100">
      {children}
    </h3>
  ),
  p: ({ children }) => <p className="my-3 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="my-3 list-disc space-y-1 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="my-3 list-decimal space-y-1 pl-6">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-stone-50">{children}</strong>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="text-sprout underline underline-offset-2 hover:text-signal"
      {...(href && /^https?:/i.test(href) ? { rel: "noopener noreferrer" } : {})}
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-4 border-sprout/60 bg-sprout/5 py-1 pl-4">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-md bg-stone-900 p-3 font-mono text-xs text-stone-300">
      {children}
    </pre>
  ),
  code: ({ className, children }) =>
    className ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded bg-stone-800 px-1 py-0.5 font-mono text-[0.9em] text-signal">
        {children}
      </code>
    ),
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-stone-700 bg-stone-800 px-2 py-1 text-left">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border border-stone-700 px-2 py-1 align-top break-words">{children}</td>
  ),
  img: ({ alt }) => <span className="text-stone-400">[image: {alt}]</span>,
};

export function LegalMarkdown({ children }: { children: string }) {
  return (
    <div className="text-stone-300">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

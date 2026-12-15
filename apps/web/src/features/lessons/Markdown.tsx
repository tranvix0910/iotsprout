import type { ReactElement } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Lesson Markdown as React elements, never as an HTML string. Raw HTML in the content is
 * dropped (`skipHtml`), and react-markdown's default URL filter removes javascript: and
 * other unsafe link and image URLs.
 */
const components: Components = {
  h3: (p) => <h3 className="mt-4 text-base font-semibold text-stone-100" {...p} />,
  p: (p) => <p className="my-3 leading-relaxed" {...p} />,
  ul: (p) => <ul className="my-3 list-disc space-y-1 pl-6" {...p} />,
  ol: (p) => <ol className="my-3 list-decimal space-y-1 pl-6" {...p} />,
  strong: (p) => <strong className="font-semibold text-stone-50" {...p} />,
  a: ({ href, ...p }) => {
    const external = !!href && /^https?:/i.test(href);
    return (
      <a
        href={href}
        className="text-sprout underline underline-offset-2 hover:text-signal"
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        {...p}
      />
    );
  },
  blockquote: (p) => (
    <blockquote className="my-3 border-l-4 border-sprout/60 bg-sprout/5 py-1 pl-4" {...p} />
  ),
  pre: (p) => (
    <pre
      className="my-3 overflow-x-auto rounded-md bg-stone-900 p-3 font-mono text-sm text-stone-200"
      {...p}
    />
  ),
  code: ({ className, ...p }) =>
    className ? (
      <code className={className} {...p} />
    ) : (
      <code
        className="rounded bg-stone-800 px-1 py-0.5 font-mono text-[0.9em] text-signal"
        {...p}
      />
    ),
  table: (p) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...p} />
    </div>
  ),
  th: (p) => <th className="border border-stone-700 bg-stone-800 px-2 py-1 text-left" {...p} />,
  td: (p) => <td className="border border-stone-700 px-2 py-1" {...p} />,
  img: ({ alt, src }) => (
    // Lessons have no images yet; the alt text keeps a stray one readable.
    <span className="text-stone-400">[image: {alt || String(src ?? "")}]</span>
  ),
};

// react-markdown passes each element its syntax-tree `node`; keep it off the DOM.
const withoutNode = Object.fromEntries(
  Object.entries(components).map(([tag, C]) => {
    const Component = C as (props: Record<string, unknown>) => ReactElement;
    const Wrapped = (props: Record<string, unknown>) => {
      const rest = { ...props };
      delete rest.node;
      return Component(rest);
    };
    return [tag, Wrapped];
  }),
) as Components;

export function Markdown({ children }: { children: string }) {
  return (
    <div className="text-stone-300">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={withoutNode}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

import type { Embeds } from "@iotsprout/content";
import type { ReactElement } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { BlockDiagram } from "./BlockDiagram";
import { InlineSimulator } from "./InlineSimulator";

/**
 * Lesson Markdown as React elements, never as an HTML string. Raw HTML in the content is
 * dropped (`skipHtml`), and react-markdown's default URL filter removes javascript: and
 * other unsafe link and image URLs.
 *
 * Lesson embeds (content/courses/README.md) come from `embeds`, which @iotsprout/content
 * resolved and checked inside the lesson folder: a ```simulator block naming a project of the
 * lesson becomes a small simulator, and `![alt](images/x.svg)` shows that file. Anything else
 * stays inert: an unknown simulator name renders as text, an unknown image as its alt text.
 */
const components: Components = {
  h3: (p) => <h3 className="mt-4 text-sm font-semibold text-stone-100" {...p} />,
  p: (p) => <p className="my-2.5" {...p} />,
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
      // Long lines scroll sideways: a focus stop lets keyboard users scroll them.
      tabIndex={0}
      className="my-3 overflow-x-auto rounded-md bg-stone-900 p-3 font-mono text-xs leading-5 text-stone-200 focus-visible:outline-2 focus-visible:outline-sprout"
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

const NO_EMBEDS: Embeds = { simulators: {}, images: {} };

/** The text of a ```<lang> block, read from the code element's syntax-tree node. */
function fenced(node: unknown, lang: string): string | undefined {
  const code = (node as { children?: { tagName?: string; properties?: { className?: unknown } }[] })
    ?.children?.[0];
  const cls = code?.properties?.className;
  if (code?.tagName !== "code" || !Array.isArray(cls) || !cls.includes(`language-${lang}`))
    return undefined;
  const text = (code as { children?: { value?: string }[] }).children?.[0]?.value;
  return text;
}

function embedComponents(embeds: Embeds): Components {
  const Pre = withoutNode.pre as (props: Record<string, unknown>) => ReactElement;
  return {
    ...withoutNode,
    pre: (props) => {
      const diagram = fenced(props.node, "blocks");
      if (diagram !== undefined) return <BlockDiagram source={diagram} />;
      const name = fenced(props.node, "simulator")?.trim();
      const sim = name !== undefined ? embeds.simulators[name] : undefined;
      if (sim) return <InlineSimulator project={sim.project} hex={sim.hex} />;
      const rest: Record<string, unknown> = { ...props };
      delete rest.node;
      return Pre(rest);
    },
    img: ({ alt, src }) => {
      const data = typeof src === "string" ? embeds.images[src] : undefined;
      if (!data) return <span className="text-stone-400">[image: {alt || String(src ?? "")}]</span>;
      return (
        // A data: URL from the lesson folder; next/image would add nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data}
          alt={alt ?? ""}
          className="my-3 w-full max-w-md rounded-md bg-stone-100 p-2"
          data-testid="lesson-image"
        />
      );
    },
  };
}

export function Markdown({ children, embeds = NO_EMBEDS }: { children: string; embeds?: Embeds }) {
  return (
    <div className="text-stone-300">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={embedComponents(embeds)}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

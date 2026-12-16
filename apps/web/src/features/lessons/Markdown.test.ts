import type { Embeds } from "@iotsprout/content";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

// createElement's types require `children` in props; the real children are the third argument.
const md = Markdown as (p: { embeds?: Embeds }) => ReturnType<typeof Markdown>;
const html = (text: string, embeds?: Embeds) =>
  renderToStaticMarkup(createElement(md, { embeds }, text));

describe("lesson Markdown", () => {
  it("renders the Markdown the lessons use", () => {
    const out = html(
      "**Bold** and `code`\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```cpp\nint x;\n```",
    );
    expect(out).toContain("<strong");
    expect(out).toContain("<table");
    expect(out).toContain('class="language-cpp"');
    expect(out).not.toContain("node=");
  });

  it("never passes raw HTML or script URLs through", () => {
    const out = html(
      '<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[x](javascript:alert(1)) <b>hi</b>',
    );
    expect(out).not.toMatch(/<script|<img|onerror|javascript:|<b>/i);
  });

  it("opens outside links in a new tab without an opener", () => {
    expect(html("[docs](https://example.com)")).toContain('rel="noopener noreferrer"');
    expect(html("[next](/courses)")).not.toContain("target");
  });
});

describe("lesson embeds", () => {
  const embeds = {
    simulators: {},
    images: { "images/a.svg": "data:image/svg+xml;base64,PHN2Zy8+" },
  };

  it("shows images from the lesson folder and only those", () => {
    const out = html("![The wiring](images/a.svg)", embeds);
    expect(out).toContain('src="data:image/svg+xml;base64,PHN2Zy8+"');
    expect(out).toContain('alt="The wiring"');
    expect(html("![far](https://example.com/x.png)", embeds)).not.toContain("<img");
    expect(html("![x](images/a.svg)")).toContain("[image: x]");
  });

  it("leaves unknown simulator blocks as code", () => {
    const out = html("```simulator\nsolution\n```", embeds);
    expect(out).toContain("<pre");
    expect(out).toContain("solution");
  });
});

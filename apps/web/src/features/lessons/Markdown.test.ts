import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

const html = (md: string) => renderToStaticMarkup(createElement(Markdown, null, md));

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

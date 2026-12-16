import { describe, expect, it } from "vitest";
import { LEGAL_PAGES, headingId, isLegalSlug, loadLegal, parseLegal } from "./legal";

describe("legal pages", () => {
  it("loads every page in content/legal with a title and description", () => {
    for (const slug of LEGAL_PAGES) {
      const page = loadLegal(slug);
      expect(page.title).not.toBe("");
      expect(page.description).not.toBe("");
      expect(page.body).not.toMatch(/^---/);
      expect(page.body).not.toContain(`# ${page.title}\n`);
    }
  });

  it("the notices credit the simulator libraries", () => {
    const { body } = loadLegal("third-party-notices");
    for (const name of ["avr8js", "rp2040js", "@wokwi/elements"]) expect(body).toContain(name);
  });

  it("parses frontmatter and drops the duplicate title heading", () => {
    const page = parseLegal(
      "terms",
      '---\ntitle: "Terms of use"\ndescription: "The rules."\nstatus: draft\n---\n\n# Terms of use\n\nHello.\n',
    );
    expect(page).toEqual({
      slug: "terms",
      title: "Terms of use",
      description: "The rules.",
      body: "Hello.",
    });
  });

  it("drops the title heading after a leading note too", () => {
    const page = parseLegal("privacy", '---\ntitle: "P"\n---\n\n> Draft.\n\n# P\n\nText.\n');
    expect(page.body).toBe("> Draft.\n\n\nText.");
  });

  it("rejects a page without a title", () => {
    expect(() => parseLegal("terms", "---\ndescription: x\n---\nbody")).toThrow(/title/);
    expect(() => parseLegal("terms", "no frontmatter")).toThrow(/frontmatter/);
  });

  it("only knows the published slugs", () => {
    expect(isLegalSlug("privacy")).toBe(true);
    expect(isLegalSlug("../package")).toBe(false);
  });

  it("makes the anchor ids the notices link to", () => {
    expect(headingId("License text 12")).toBe("license-text-12");
    expect(headingId("Part 1: Software in the IoTSprout website")).toBe(
      "part-1-software-in-the-iotsprout-website",
    );
  });
});

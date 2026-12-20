import { describe, expect, it } from "vitest";
import { LEGAL_PAGES } from "@/features/legal/legal";
import { loadCatalog } from "@/features/lessons/catalog";
import { sitePaths } from "./sitemap";

describe("sitemap", () => {
  it("lists the home page, every course and lesson, and the legal pages, once each", () => {
    const paths = sitePaths(loadCatalog(), LEGAL_PAGES);
    expect(paths).toContain("/");
    expect(paths).toContain("/courses/arduino-basics");
    expect(paths).toContain("/courses/arduino-basics/10-traffic-light");
    expect(paths).toContain("/legal/privacy");
    expect(paths).toContain("/legal/third-party-notices");
    expect(paths.filter((p) => p.startsWith("/courses/arduino-basics/"))).toHaveLength(10);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).not.toContain("/projects");
    expect(paths).toContain("/robotics");
    expect(paths).toContain("/robotics/catalog");
    expect(paths).toContain("/robotics/simulator");
    expect(paths).toContain("/robotics/two-wheel-drive");
    expect(paths).toContain("/robotics/competitions");
    expect(paths.filter((p) => p.startsWith("/robotics/")).length).toBe(75);
  });
});

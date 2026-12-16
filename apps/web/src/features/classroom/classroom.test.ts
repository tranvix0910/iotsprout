import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, codeExpiry, newJoinCode, normalizeCode } from "./code";
import { csvField, toCsv } from "./csv";
import { graderReason } from "./repo";
import { assignmentState } from "./status";

describe("CSV export", () => {
  it("neutralises values a spreadsheet would run as formulas", () => {
    for (const evil of ['=HYPERLINK("http://x")', "+1+1", "-2+3", "@SUM(A1)", "\tx", "\rx"])
      expect(csvField(evil)).toBe(`"'${evil.replace(/"/g, '""')}"`);
    expect(csvField('=cmd|"/c calc"!A1')).toBe(`"'=cmd|""/c calc""!A1"`);
  });

  it("quotes every field and doubles quotes, keeping commas and newlines inside", () => {
    expect(csvField('Ada "the first", Lovelace')).toBe('"Ada ""the first"", Lovelace"');
    expect(csvField("two\nlines")).toBe('"two\nlines"');
    expect(csvField(null)).toBe('""');
    expect(csvField(-3)).toBe('"-3"'); // numbers we write are not text from a user
  });

  it("writes a BOM and CRLF rows", () => {
    expect(
      toCsv([
        ["a", 1],
        ["b", 2],
      ]),
    ).toBe('﻿"a","1"\r\n"b","2"\r\n');
  });
});

describe("join codes", () => {
  it("uses 8 unambiguous characters", () => {
    for (let i = 0; i < 200; i++) {
      const c = newJoinCode();
      expect(c).toHaveLength(CODE_LENGTH);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("accepts lowercase, spaces and dashes", () => {
    expect(normalizeCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(normalizeCode("ab cd 23 45")).toBe("ABCD2345");
  });

  it("expires after 30 days", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(codeExpiry(now).toISOString()).toBe("2026-01-31T00:00:00.000Z");
  });
});

describe("assignment states", () => {
  const due = new Date("2026-03-10T12:00:00Z");
  const before = new Date("2026-03-09T12:00:00Z");
  const after = new Date("2026-03-11T12:00:00Z");

  it("covers not started, in progress, overdue, submitted and late", () => {
    const none = { started: false, submittedAt: null };
    expect(assignmentState({ dueAt: due }, none, before)).toBe("not-started");
    expect(assignmentState({ dueAt: due }, { ...none, started: true }, before)).toBe("in-progress");
    expect(assignmentState({ dueAt: due }, none, after)).toBe("overdue");
    expect(assignmentState({ dueAt: due }, { started: true, submittedAt: before }, after)).toBe(
      "submitted",
    );
    expect(assignmentState({ dueAt: due }, { started: true, submittedAt: after }, after)).toBe(
      "late",
    );
    expect(assignmentState({ dueAt: null }, { started: true, submittedAt: after }, after)).toBe(
      "submitted",
    );
    expect(assignmentState({ dueAt: null }, none, after)).toBe("not-started");
  });
});

describe("grader reasons", () => {
  it("shows the first failing rule, else the first rule, else nothing", () => {
    const result = {
      results: [
        { passed: true, reason: "LED wired" },
        { passed: false, reason: "pin 13 never went HIGH" },
      ],
    };
    expect(graderReason(result)).toBe("pin 13 never went HIGH");
    expect(graderReason({ results: [{ passed: true, reason: "ok" }] })).toBe("ok");
    expect(graderReason(null)).toBe("");
    expect(graderReason({ results: "nope" })).toBe("");
  });
});

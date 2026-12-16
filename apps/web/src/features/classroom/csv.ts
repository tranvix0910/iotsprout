/**
 * One CSV field. Values that a spreadsheet would run as a formula (starting with = + - @,
 * a tab or a carriage return) get a leading apostrophe, and every field is quoted.
 */
export function csvField(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Numbers we write ourselves are safe; any text (names, titles) may start a formula.
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export const csvRow = (cells: (string | number | null | undefined)[]) =>
  cells.map(csvField).join(",");

/** CRLF line ends (RFC 4180) and a BOM so spreadsheet apps read UTF-8 names correctly. */
export const toCsv = (rows: (string | number | null | undefined)[][]) =>
  "﻿" + rows.map(csvRow).join("\r\n") + "\r\n";

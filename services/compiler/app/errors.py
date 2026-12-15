"""Turns GCC diagnostics from arduino-cli into structured errors for the editor."""

import re

from pydantic import BaseModel

# e.g. "/sketch/sketch.ino:2:3: error: 'pinMod' was not declared in this scope"
_DIAGNOSTIC = re.compile(
    r"^(?P<file>[^\s:][^:\n]*):(?P<line>\d+):(?P<column>\d+): "
    r"(?P<severity>fatal error|error|warning): (?P<message>.+)$",
    re.MULTILINE,
)


class CompileError(BaseModel):
    file: str
    line: int
    column: int
    severity: str
    message: str


def parse_errors(log: str) -> list[CompileError]:
    errors = []
    for m in _DIAGNOSTIC.finditer(log):
        severity = "error" if m["severity"] == "fatal error" else m["severity"]
        errors.append(
            CompileError(
                file=m["file"].rsplit("/", 1)[-1],
                line=int(m["line"]),
                column=int(m["column"]),
                severity=severity,
                message=m["message"].strip(),
            )
        )
    return errors

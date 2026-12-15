from app.errors import parse_errors

UNDECLARED = """\
/sketch/sketch.ino: In function 'void setup()':
/sketch/sketch.ino:2:3: error: 'pinMod' was not declared in this scope
   pinMod(13, OUTPUT);
   ^~~~~~
/sketch/sketch.ino:2:3: note: suggested alternative: 'pinMode'
Error during build: exit status 1
"""

MISSING_SEMICOLON = """\
/sketch/sketch.ino: In function 'void loop()':
/sketch/sketch.ino:6:3: error: expected ';' before 'delay'
   delay(100);
   ^~~~~
/sketch/sketch.ino:9:1: warning: control reaches end of non-void function [-Wreturn-type]
"""

MISSING_HEADER = """\
/sketch/sketch.ino:1:10: fatal error: NoSuchLib.h: No such file or directory
 #include <NoSuchLib.h>
          ^~~~~~~~~~~~~
compilation terminated.
"""


def test_undeclared_identifier_ignores_notes():
    [err] = parse_errors(UNDECLARED)
    assert (err.file, err.line, err.column, err.severity) == ("sketch.ino", 2, 3, "error")
    assert err.message == "'pinMod' was not declared in this scope"


def test_error_and_warning():
    errs = parse_errors(MISSING_SEMICOLON)
    assert [(e.line, e.severity) for e in errs] == [(6, "error"), (9, "warning")]


def test_fatal_error_is_reported_as_error():
    [err] = parse_errors(MISSING_HEADER)
    assert (err.line, err.column, err.severity) == (1, 10, "error")
    assert err.message.startswith("NoSuchLib.h")


def test_no_diagnostics():
    assert parse_errors("Sketch uses 922 bytes (2%) of program storage space.") == []

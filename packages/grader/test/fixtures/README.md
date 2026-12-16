# Grader fixtures

Correct and incorrect lesson solutions. Each `.ino` has a matching `.hex` compiled by the real
toolchain. Rebuild with the compiler running:

```bash
scripts/build-fixtures.sh http://127.0.0.1:8010 packages/grader/test/fixtures
```

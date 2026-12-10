# Vendored rc10r-core

The RC-10R settings reader and MIDI messages shared with RC-10R Workbench (spec 194). The source of truth is `rc10r-core/` in the private EduardTheThird/RC10R-Workbench repository. `VENDORED_FROM.json` names the Workbench commit and the SHA-256 of every file copied from it.

Do not edit these files here. `rc10r-core.test.ts` fails when a file no longer matches its recorded hash. To change the reader:

1. Change `rc10r-core/` in Workbench, regenerate `fixtures/expected.json` there and merge it.
2. Copy the folder here (all files except this README and `VENDORED_FROM.json`), then rewrite `VENDORED_FROM.json` with the new commit and hashes.
3. Run the tests. The app reads settings through `../rc10r-system.ts`, which names the fields it compares.

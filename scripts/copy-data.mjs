// tsc does not copy files it does not compile, and the corpus is read at runtime
// rather than imported, so it has to be copied into dist explicitly.
import { cpSync, existsSync } from "node:fs";

if (existsSync("src/data")) {
  cpSync("src/data", "dist/data", { recursive: true });
  console.log("copied src/data to dist/data");
}

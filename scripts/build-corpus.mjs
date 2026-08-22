// Generates src/data/popular.json. Run at release time, never at runtime.
import { writeFileSync, mkdirSync } from "node:fs";
import { npmHighImpact } from "npm-high-impact";

const names = [...npmHighImpact].sort();
mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/popular.json", JSON.stringify(names));
console.log(`wrote src/data/popular.json with ${names.length} names`);

// Imported by the preinstall gate. Runs the audit and sets a non-zero exit code only
// on a critical finding, so a warning never blocks somebody's install.
import { auditPackages } from "../engine/audit.js";
import { readProject } from "../engine/project.js";
import { loadCorpus } from "../engine/corpus.js";
import { renderReport } from "./report.js";

const refs = readProject(process.cwd());
if (refs.length > 0) {
  const verdicts = await auditPackages(refs, { corpus: loadCorpus() });
  const critical = verdicts.filter((v) => v.level === "critical");
  const warnings = verdicts.filter((v) => v.level === "warn");

  if (critical.length > 0 || warnings.length > 0) {
    process.stderr.write(renderReport(verdicts));
  }
  if (critical.length > 0) {
    process.stderr.write("vetdeps: blocked. Remove the package above, or set VETDEPS_OFF=1 to bypass.\n");
    if (!process.env.VETDEPS_OFF) process.exitCode = 1;
  }
}

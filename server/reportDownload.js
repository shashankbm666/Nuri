import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { reportPdf } from "../src/services/reportPdf.js";
import { reportName } from "../src/services/reportName.js";

const resolve = createRequire(import.meta.url).resolve;
let fonts;

// Render only the submitted report. This route cannot look up other patient records.
export async function reportDownload(req, res) {
  res.set("Cache-Control", "private, no-store");
  const { visit, patient } = req.body || {};
  if (!visit || !patient || JSON.stringify(req.body).length > 6000)
    return res.sendStatus(400);
  let name;
  try {
    name = reportName(visit, patient);
  } catch {
    return res.sendStatus(400);
  }
  // Never accept clinical reference approvals from a browser.
  delete visit.approved_references;
  fonts ??= Promise.all([400, 600].map(weight => readFile(resolve(
    `@fontsource/source-sans-3/files/source-sans-3-latin-${weight}-normal.woff`
  ))));
  const bytes = await reportPdf(visit, patient, await fonts, process.env);
  res.attachment(name).send(Buffer.from(bytes));
}

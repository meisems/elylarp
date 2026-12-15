// Starts Chromium for the marketing scripts: playwright-core (a dev dependency) driving the installed Chrome, or Edge
// if Chrome is missing.
import { chromium } from "playwright-core";

export async function launch() {
  for (const channel of ["chrome", "msedge"]) {
    try { return await chromium.launch({ channel }); } catch { /* try the next browser */ }
  }
  throw new Error("No Chrome or Edge found for playwright-core.");
}

/* Runs the in-game synchronization test suite (js/synctest.js) in a real Chromium via Playwright
   and writes tests/sync-report.json.

   Usage (game server must be running, e.g. via "Music Drift.bat"):
     node tests/run-sync-tests.js            headed Chromium (real audio device)
     node tests/run-sync-tests.js --headless headless (audio clock runs, output device may be virtual)
   Playwright is resolved from the global npm install if it is not a local dependency. */
const path = require("path"), fs = require("fs");
let pw;
try{ pw = require("playwright"); }
catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }

(async () => {
  const headless = process.argv.includes("--headless"), url = process.env.MD_URL || "http://127.0.0.1:8765/";
  const browser = await pw.chromium.launch({ headless, args: ["--autoplay-policy=no-user-gesture-required", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", e => console.error("page error:", e.message));
  await page.goto(url);
  await page.waitForFunction(() => typeof SyncTest !== "undefined");
  await page.evaluate(() => localStorage.removeItem("syncDebug"));
  console.log(`running SyncTest.all() (${headless ? "headless" : "headed"}) — about 3 minutes…`);
  page.setDefaultTimeout(0);
  const report = await page.evaluate(() => SyncTest.all());
  report.runner = { headless, browser: "chromium " + browser.version() };
  const out = path.join(__dirname, "sync-report.json");
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log("written", out);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

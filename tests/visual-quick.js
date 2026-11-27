/* Quick runner for the visual-sync tests only: node tests/visual-quick.js */
const path = require("path");
let pw; try{ pw = require("playwright"); }catch{ pw = require(path.join(require("child_process").execSync("npm root -g").toString().trim(), "playwright")); }
(async () => {
  const b = await pw.chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage(); p.setDefaultTimeout(0); p.on("pageerror", e => console.error("page error:", e.message));
  await p.goto(process.env.MD_URL || "http://127.0.0.1:8765/"); await p.waitForFunction(() => typeof SyncTest !== "undefined");
  console.log(JSON.stringify(await p.evaluate(() => SyncTest.visual()), null, 1)); await b.close();
})().catch(e => { console.error(e); process.exit(1); });

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ROOT_DIR = process.cwd();
const SCREENSHOTS_DIR = path.join(ROOT_DIR, "screenshots");
const SCENES = ["salon", "irkuck", "jakuck", "krater", "osada"];

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".mp4": "video/mp4",
  ".svg": "image/svg+xml"
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      const relPath = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
      const filePath = path.join(ROOT_DIR, relPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/index.html` });
    });
  });
}

async function runTests() {
  if (!fs.existsSync(path.join(ROOT_DIR, "index.html"))) {
    console.error("❌ Nie znaleziono pliku index.html w głównym folderze repozytorium!");
    process.exit(1);
  }

  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });

  const runtimeErrors = [];
  page.on("pageerror", (err) => runtimeErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") runtimeErrors.push(`console.error: ${msg.text()}`);
  });

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(() => (typeof gameState !== "undefined" && gameState.loaded === true) || (window.gameState && window.gameState.loaded === true), null, { timeout: 35000 });
    await page.waitForTimeout(500);

    const autoTest = await page.evaluate(() => {
      if (typeof window.runAutoTest === "function") {
        window.runAutoTest();
        return window.__DEV_BOX__?.lastAutoTest || null;
      }
      return null;
    });

    if (autoTest?.results) {
      console.log("\n🧪 Wyniki wbudowanego Auto-Testu:");
      for (const r of autoTest.results) {
        console.log(`  ${r.ok ? "✅" : "❌"} ${r.name}: ${r.detail}`);
      }
    }

    console.log("\n📸 Zapisuję zrzuty ekranu dla 5 scen:");
    for (const sc of SCENES) {
      await page.evaluate((k) => window.goToScene && window.goToScene(k), sc);
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `${sc}.png`) });
      console.log(`  📷 screenshots/${sc}.png`);
    }

    const devErrors = await page.evaluate(() => window.__DEV_BOX__?.errors || []);
    const total = runtimeErrors.length + devErrors.length;
    if (total === 0) {
      console.log("\n✅ TEST ZAKOŃCZONY SUKCESEM: 0 błędów JS!");
    } else {
      console.error(`\n❌ WYKRYTO BŁĘDY (${total}):`, runtimeErrors, devErrors);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
}

runTests().catch((err) => {
  console.error("❌ Błąd krytyczny podczas testu:", err);
  process.exit(1);
});

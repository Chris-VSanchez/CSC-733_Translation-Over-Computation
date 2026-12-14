// Renders the deck in headless Chrome and writes slides.pptx + slides.pdf next to this folder
// (one full-slide image per slide; slide notes become PowerPoint speaker notes).
// Same approach as powerpoints/_build/build.mjs in the class repo.
//   npm run export
// Needs Google Chrome installed, or set CHROME_PATH to a Chromium/Chrome binary.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import PptxGenJS from "pptxgenjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, "..");
const W = 1600, H = 900, SCALE = 1.5, PORT = 4734;

function startVite() {
  const proc = spawn(process.execPath, [path.join(here, "node_modules", "vite", "bin", "vite.js"), "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("vite did not start in 30s")), 30000);
    proc.stdout.on("data", (d) => { if (String(d).includes("Local")) { clearTimeout(t); resolve(proc); } });
    proc.on("exit", (c) => reject(new Error(`vite exited early (${c})`)));
  });
}

const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" };
const browser = await chromium.launch(launch);
const vite = await startVite();
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/#1`, { waitUntil: "networkidle" });
  await page.waitForSelector(".stage");
  const total = await page.evaluate(() => Number(document.querySelector(".foot-num").textContent.split("/")[1]));
  const slides = [];
  for (let i = 0; i < total; i++) {
    // reveal every build step so the exported slide shows the full content
    for (let k = 0; k < 8; k++) {
      const hidden = await page.$(".reveal.hidden");
      if (!hidden) break;
      await hidden.click();
    }
    await page.waitForTimeout(250);
    const box = await page.evaluate(() => { const r = document.querySelector(".stage").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    const image = await page.screenshot({ clip: box });
    await page.keyboard.press("n");
    const notes = await page.evaluate(() => document.querySelector(".notes-body")?.innerText ?? "");
    await page.keyboard.press("n");
    slides.push({ image, notes });
    await page.goto(`http://127.0.0.1:${PORT}/#${i + 2}`);
    await page.reload({ waitUntil: "networkidle" });
  }

  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_16x9";
  pptx.title = "Translation Over Computation";
  for (const s of slides) {
    const slide = pptx.addSlide();
    slide.addImage({ data: "image/png;base64," + s.image.toString("base64"), x: 0, y: 0, w: 10, h: 5.625 });
    if (s.notes) slide.addNotes(s.notes);
  }
  await pptx.writeFile({ fileName: path.join(outDir, "slides.pptx") });

  const pdf = await browser.newPage();
  await pdf.setContent(`<style>@page{size:1280px 720px;margin:0}body{margin:0}img{width:1280px;height:720px;display:block;page-break-after:always}</style>` +
    slides.map((s) => `<img src="data:image/png;base64,${s.image.toString("base64")}">`).join(""));
  await pdf.pdf({ path: path.join(outDir, "slides.pdf"), width: "1280px", height: "720px", printBackground: true });
  console.log(`${slides.length} slides -> slides.pptx, slides.pdf${errors.length ? ` | page errors: ${errors.join("; ")}` : ""}`);
} finally {
  vite.kill();
  await browser.close();
}
process.exit(0);

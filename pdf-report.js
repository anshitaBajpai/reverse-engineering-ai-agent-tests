// A Playwright reporter that saves every test's screenshot to one PDF.
//
//   npm run pdf    run the tests, then create test-screenshots.pdf

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const projectDir = path.dirname(fileURLToPath(import.meta.url));

const escapeHtml = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default class PdfReport {
  results = new Map(); // one entry per test; a retry replaces the earlier try

  constructor(options = {}) {
    this.fileName = options.file || "test-screenshots.pdf";
  }

  onTestEnd(test, result) {
    this.results.set(test.id, {
      file: path.basename(test.location.file, ".spec.js").replaceAll("-", " "),
      title: test.title,
      passed: result.status === "passed",
      status: result.status,
      images: result.attachments.filter((a) => a.contentType === "image/png" && a.path),
    });
  }

  async onEnd() {
    const tests = [...this.results.values()].sort((a, b) => a.file.localeCompare(b.file));
    if (!tests.length) return;
    const passed = tests.filter((test) => test.passed).length;

    const pages = tests.map((test) => {
      const images = test.images
        .map((image) => `<img src="data:image/png;base64,${fs.readFileSync(image.path, "base64")}">`)
        .join("");
      return `<section>
        <h2>${escapeHtml(test.file)}</h2>
        <h3>${escapeHtml(test.title)}
          <span class="${test.passed ? "pass" : "fail"}">${escapeHtml(test.status.toUpperCase())}</span></h3>
        ${images || "<p>No screenshot.</p>"}
      </section>`;
    });

    const html = `<!doctype html><meta charset="utf-8"><style>
      body { font-family: Arial, sans-serif; color: #111; margin: 0; }
      section { break-before: page; }
      h2 { text-transform: capitalize; margin: 0 0 4px; }
      h3 { font-weight: normal; margin: 0 0 12px; }
      img { max-width: 100%; max-height: 155mm; border: 1px solid #ccc; }
      .pass { color: #137333; font-weight: bold; }
      .fail { color: #c5221f; font-weight: bold; }
    </style>
    <h1>Test screenshots</h1>
    <p>${escapeHtml(new Date().toLocaleString())}</p>
    <p>${passed} of ${tests.length} tests passed.</p>
    ${pages.join("")}`;

    const file = path.join(projectDir, this.fileName);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(html);
      await page.pdf({
        path: file,
        format: "A4",
        landscape: true,
        margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" },
      });
      console.log(`\nPDF saved: ${file}`);
    } catch (error) {
      console.error(`\nCould not save the PDF (is it open in another program?): ${error.message}`);
    } finally {
      await browser.close();
    }
  }
}

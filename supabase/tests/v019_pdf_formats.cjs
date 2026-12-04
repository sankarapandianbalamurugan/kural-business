const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const url = new URL(process.env.KURAL_TEST_WEB_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.protocol, "http:");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.KURAL_TEST_CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--disable-dev-shm-usage", "--no-zygote", "--single-process"],
  });
  const work = mkdtempSync(join(tmpdir(), "kural-v019-pdf-"));
  try {
    const page = await browser.newPage();
    await page.goto(url.href);
    const sizes = {
      A4: [210, 297],
      A5: [148, 210],
      "58mm": [58, 180],
      "80mm": [80, 180],
    };
    for (const [paper, mm] of Object.entries(sizes)) {
      const pdf = await page.evaluate(
        async ({ paper }) => {
          const { invoicePdf } = await import("/src/features/invoices/pdf.ts");
          const doc = {
            number: "QA/7",
            issuedAt: "2026-12-04T00:00:00Z",
            reversed: false,
            paid: "700000",
            outstanding: "200000",
            snapshot: {
              shop: "காவிரி Hardware",
              address: "தமிழ்நாடு",
              email: null,
              phone: null,
              gstin: null,
              customer: "மீனா",
              customerPhone: null,
              date: "2026-12-04",
              paper,
              footer: "Thank you · நன்றி",
              logo: null,
              total: "900000",
              paid: "500000",
              outstanding: "400000",
              lines: [
                {
                  name: "Cement · சிமெண்ட்",
                  unit: "மூட்டை",
                  quantity: "20000",
                  price: "45000",
                  discount: "0",
                  tax: "0",
                  taxRate: "0",
                  total: "900000",
                },
              ],
            },
          };
          const tamil = await invoicePdf(doc, true);
          const english = await invoicePdf(doc, false);
          return [
            Array.from(new Uint8Array(await tamil.arrayBuffer())),
            Array.from(new Uint8Array(await english.arrayBuffer())),
          ];
        },
        { paper },
      );
      const [tamil, english] = pdf.map((bytes) => Buffer.from(bytes));
      assert.ok(!tamil.equals(english));
      for (const [language, file] of [
        ["ta", tamil],
        ["en", english],
      ]) {
        const path = join(work, paper + "-" + language + ".pdf");
        writeFileSync(path, file);
        const meta = execFileSync("pdfinfo", [path], { encoding: "utf8" });
        const dimensions = meta.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/);
        assert.ok(dimensions);
        assert.ok(
          mm.every(
            (value, index) =>
              Math.abs((value * 72) / 25.4 - Number(dimensions[index + 1])) <
              0.1,
          ),
        );
        assert.ok(file.includes(Buffer.from("/Subtype /Image")));
      }
    }
    console.log(
      "PASS: repeated Tamil/English generated PDF downloads, embedded page images and A4/A5/58 mm/80 mm dimensions",
    );
  } finally {
    await browser.close();
    rmSync(work, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

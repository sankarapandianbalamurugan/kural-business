import { jsPDF } from "jspdf";
import tamilFont from "@fontsource/noto-sans-tamil/files/noto-sans-tamil-tamil-400-normal.woff2?url";
import { invoiceText, type Invoice } from "./document";

export async function invoicePdf(doc: Invoice, tamil: boolean) {
  const font = new FontFace("Kural Invoice Tamil", `url(${tamilFont})`);
  const loaded = await font.load();
  document.fonts.add(loaded);
  try {
    const paper = doc.snapshot.paper;
    const format: [number, number] =
      paper === "A4"
        ? [210, 297]
        : paper === "A5"
          ? [148, 210]
          : [parseInt(paper, 10), 180];
    const [width, height] = format;
    const pdf = new jsPDF({ unit: "mm", format, compress: true });
    const scale = 6;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("PDF canvas unavailable");
    let row = 0;
    const margin = paper === "A4" || paper === "A5" ? 40 : 18;
    const step = 30;
    const graphemes = new Intl.Segmenter(tamil ? "ta" : "en", {
      granularity: "grapheme",
    });
    function reset() {
      ctx!.fillStyle = "#fff";
      ctx!.fillRect(0, 0, canvas.width, canvas.height);
      ctx!.fillStyle = "#111";
      ctx!.font = '20px "Kural Invoice Tamil", sans-serif';
      ctx!.textBaseline = "top";
      row = margin;
    }
    function flush() {
      pdf.addImage(
        canvas.toDataURL("image/jpeg", 0.94),
        "JPEG",
        0,
        0,
        width,
        height,
      );
    }
    function write(line: string) {
      if (row + step > canvas.height - margin) {
        flush();
        pdf.addPage(format);
        reset();
      }
      ctx!.fillText(line, margin, row);
      row += step;
    }
    reset();
    if (doc.snapshot.logo) {
      const image = new Image();
      image.src = doc.snapshot.logo;
      await image.decode();
      const fit = Math.min(
        (canvas.width - 2 * margin) / image.width,
        100 / image.height,
        1,
      );
      ctx.drawImage(image, margin, row, image.width * fit, image.height * fit);
      row += image.height * fit + 12;
    }
    for (const text of invoiceText(doc, tamil))
      for (const paragraph of text.split(/\r?\n/)) {
        let line = "";
        for (const { segment } of graphemes.segment(paragraph)) {
          if (
            line &&
            ctx.measureText(line + segment).width > canvas.width - 2 * margin
          ) {
            write(line);
            line = "";
          }
          line += segment;
        }
        write(line);
      }
    flush();
    return new File(
      [pdf.output("blob")],
      `invoice-${doc.number.replaceAll("/", "-")}.pdf`,
      { type: "application/pdf" },
    );
  } finally {
    document.fonts.delete(loaded);
  }
}

import { datesFor, week, labels, attendanceNotes, type State } from "./model";
export function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function rows(ds: number[], k: number[], state: State) {
  const y = state.yearNumber;
  const { day, dow } = datesFor(y);
  return [
    ["日期", "星期", "簽到", "排班備註", "簽退"],
    ...ds.map((d) => [
      String(day(d)),
      week[dow(d)],
      "",
      [
        k[d] === 1 ? "休假日" : k[d] ? labels[k[d]] : "",
        ...attendanceNotes(state, d),
      ]
        .filter(Boolean)
        .join(" · "),
      "",
    ]),
  ];
}
export async function output(type: string, title: string, data: string[][]) {
  const file = title.replace(/[\\/:*?"<>|]/g, "_");
  if (type === "Excel") {
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    const sh = book.addWorksheet("出席簽到表", {
      pageSetup: {
        orientation: "portrait",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        margins: {
          left: 0.35,
          right: 0.35,
          top: 0.4,
          bottom: 0.4,
          header: 0,
          footer: 0,
        },
      },
    });
    sh.mergeCells("A1:E1");
    sh.getCell("A1").value = title;
    sh.getRow(1).height = 44;
    sh.getCell("A1").font = { name: "微軟正黑體", bold: true, size: 17 };
    sh.getCell("A1").alignment = {
      horizontal: "center",
      vertical: "middle",
      shrinkToFit: true,
    };
    [8, 8, 19, 23, 19].forEach((w, i) => (sh.getColumn(i + 1).width = w));
    data.forEach((row, i) => {
      const r = sh.addRow(row);
      r.height = 700 / data.length;
      r.eachCell((c) => {
        c.font = { name: "微軟正黑體", size: 12, bold: !i };
        c.alignment = {
          horizontal: "center",
          vertical: "middle",
          shrinkToFit: true,
        };
        const line = { style: "thin" as const };
        c.border = { top: line, bottom: line, left: line, right: line };
        if (!i)
          c.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFE6EBF1" },
          };
      });
    });
    return save(new Blob([await book.xlsx.writeBuffer()]), file + ".xlsx");
  }
  const { jsPDF } = await import("jspdf");
  const c = document.createElement("canvas");
  c.width = 1654;
  c.height = 2339;
  const g = c.getContext("2d")!;
  g.fillStyle = "white";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#111";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = 'bold 48px "Microsoft JhengHei",sans-serif';
  g.fillText(title, 827, 124, 1470);
  const x = [84, 230, 376, 766, 1180, 1570],
    h = 2050 / data.length;
  g.lineWidth = 2;
  data.forEach((row, i) =>
    row.forEach((v, j) => {
      const y = 200 + i * h,
        w = x[j + 1] - x[j];
      if (!i) {
        g.fillStyle = "#e6ebf1";
        g.fillRect(x[j], y, w, h);
      }
      g.strokeRect(x[j], y, w, h);
      g.fillStyle = "#111";
      g.font = (i ? "" : "bold ") + '32px "Microsoft JhengHei",sans-serif';
      g.fillText(v, x[j] + w / 2, y + h / 2, w - 16);
    }),
  );
  const doc = new jsPDF();
  doc.addImage(
    c.toDataURL("image/png"),
    "PNG",
    0,
    0,
    210,
    297,
    undefined,
    "FAST",
  );
  doc.save(file + ".pdf");
}

import { date, year, id } from "./model";

export const calendarUrl = "https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/2027.json";

export function parseCalendar(data: unknown) {
  if (!Array.isArray(data) || data.length !== year.length) throw Error("缺少全年資料");
  const dates = new Map(year.map(d => [date(d).toISOString().slice(0,10).replaceAll("-",""), d]));
  const result: Record<number,string> = {};
  for (const row of data) {
    const d = dates.get(row?.date);
    if (!d || typeof row.isHoliday !== "boolean" || typeof row.description !== "string")
      throw Error("日期重複或格式錯誤");
    dates.delete(row.date);
    const name = row.description.trim();
    if (!row.isHoliday || !name || /補假|補休|調整放假|補班|調整上班/.test(name)) continue;
    if (name.length > 80) throw Error("名稱過長");
    result[d] = name === "春節" && d >= id(2,6) && d <= id(2,8)
      ? ["初一","初二","初三"][d-id(2,6)]
      : ({"開國紀念日":"元旦","農曆除夕":"除夕","孔子誕辰紀念日/教師節":"教師節","臺灣光復暨金門古寧頭大捷紀念日":"臺灣光復節"} as Record<string,string>)[name] ?? name;
  }
  if (!result[1] || !result[id(2,5)] || !result[id(12,25)]) throw Error("缺少主要節日");
  return result;
}

export async function fetchCalendar(){
  const response = await fetch(calendarUrl,{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error("無法下載行事曆");
  return parseCalendar(await response.json());
}

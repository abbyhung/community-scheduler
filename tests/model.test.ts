import { expect, it } from "vitest";
import { parseCalendar } from "../src/calendar";
it("API 的新增節日進入排班，排除週末與辦公補假，手動調整優先", () => {
  const rows = year.map((d) => ({
    date: new Date(Date.UTC(2027, 0, d))
      .toISOString()
      .slice(0, 10)
      .replaceAll("-", ""),
    isHoliday: true,
    description: holidays[d] || "",
  }));
  rows[39].description = "補假";
  rows[99].description = "新增節日";
  const b = fresh();
  b.calendar = parseCalendar(rows.reverse(), 2027);
  expect(plan(b).names[100]).toBe("新增節日");
  expect(plan(b).names[40]).toBeUndefined();
  expect(keys(b.calendar)).toHaveLength(17);
  b.extra[100] = "自訂名稱";
  b.off.push(100);
  expect(plan(b).names[100]).toBe("自訂名稱");
  expect(plan(b).k[100]).toBe(0);
  expect(() => parseCalendar(rows.slice(1), 2027)).toThrow();
  rows[0] = rows[1];
  expect(() => parseCalendar(rows, 2027)).toThrow();
});
import {
  datesFor,
  keys,
  plan,
  fresh as empty,
  valid,
  conflicts,
  copy,
  springRange,
} from "../src/model";
const { year, id } = datesFor(2027);
const holidays = Object.fromEntries(
  [1, 35, 36, 37, 38, 39, 59, 94, 95, 121, 160, 258, 271, 283, 298, 359].map(
    (d) => [d, "測試節日"],
  ),
);
Object.assign(holidays, {
  35: "小年夜",
  36: "除夕",
  37: "春節",
  38: "春節",
  39: "春節",
});
const fresh = () => ({
  ...empty(2027),
  spring: springRange(holidays),
  calendar: { ...holidays },
});
it("首次啟動沒有預載假日", () => expect(empty(2027).calendar).toEqual({}));
it("休假日加班停止補假額度，取消加班後恢復待補假", () => {
  const b = fresh();
  const holiday = id(2, 4);
  b.targets[holiday] = id(3, 6);
  expect(valid(b)).toBe(true);
  b.overtime[holiday] = "full";
  expect(plan(b).bad).toContain(holiday);
  expect(plan(b).pending).not.toContain(holiday);
  delete b.targets[holiday];
  expect(valid(b)).toBe(true);
  delete b.overtime[holiday];
  expect(plan(b).pending).toContain(holiday);
});
it("全年完整且不重複套用政府辦公補假", () => {
  expect(year.length).toBe(365);
  expect(keys(holidays)).toHaveLength(16);
  expect(holidays[id(2, 9)]).toBeUndefined();
  expect(holidays[id(12, 31)]).toBeUndefined();
  for (let i = 0; i < 7; i++)
    for (let j = i + 1; j < 7; j++) {
      const b = fresh();
      b.weeks = b.weeks.map(() => [i, j]);
      const p = plan(b);
      expect(valid(b)).toBe(true);
      expect(keys(p.due).length + year.filter((d) => p.k[d] === 2).length).toBe(
        16,
      );
      for (const d of year) expect(p.k[d]).toBeLessThan(6);
    }
});
it("元旦與前一年週四相鄰，春節同日重疊優先", () => {
  const b = fresh();
  const p = plan(b);
  expect(p.due[1]).toBe(4);
  expect(p.due[35]).toBe(3);
  expect(p.k.slice(36, 39)).toEqual([2, 2, 2]);
  b.off = [35];
  expect(plan(b).due[35]).toBeUndefined();
  b.weeks[1] = [0, 4];
  expect(plan(b).due[38]).toBeUndefined();
  expect(plan(b).k.slice(36, 40)).toEqual([2, 2, 2, 2]);
});
it("跨月移假與撤銷，禁止重複、連假與鎖月", () => {
  const b = fresh();
  b.targets[1] = id(3, 6);
  expect(valid(b)).toBe(true);
  expect(plan(b).k[id(3, 6)]).toBe(4);
  b.locks = [3];
  const a = copy(b);
  delete a.targets[1];
  expect(conflicts(b, a)).toContain(id(3, 6));
  expect(plan(a).pending).toContain(1);
  b.targets[35] = id(3, 6);
  expect(valid(b)).toBe(false);
  b.targets[35] = id(3, 7);
  expect(valid(b)).toBe(false);
  b.targets[35] = id(1, 31);
  expect(valid(b)).toBe(false);
});
it("代班為工作日，禁止與補假同日", () => {
  const b = fresh();
  b.subs = [id(3, 5)];
  b.targets[35] = id(3, 6);
  expect(valid(b)).toBe(true);
  b.subs = [id(3, 6)];
  expect(valid(b)).toBe(false);
});
it("連續七天跨月出勤警告與代班中斷", () => {
  const b = fresh();
  b.weeks[0] = [1, 2];
  b.weeks[1] = [5, 6];
  b.off = [35, 36, 37, 38, 39];
  expect(plan(b).warnings).toContain(id(2, 2));
  b.subs = [id(1, 31)];
  expect(plan(b).warnings).not.toContain(id(2, 2));
});
it("無效備份及不合法調休拒絕", () => {
  const b = fresh();
  b.swap[id(3, 1)] = id(3, 3);
  expect(valid(b)).toBe(false);
  b.swap[id(3, 1)] = id(3, 6);
  expect(valid(b)).toBe(true);
  b.weeks[0] = [2, 2];
  expect(valid(b)).toBe(false);
});
it("不同年份的閏日及跨月春節由當年資料決定", () => {
  expect(datesFor(2024).year.length).toBe(366);
  expect(datesFor(2024).fmt(60)).toBe("2/29");
  expect(datesFor(2025).fmt(60)).toBe("3/1");
  const b = empty(2022);
  b.calendar = { 1: "元旦", 31: "除夕", 32: "初一", 33: "初二", 34: "初三" };
  b.spring = springRange(b.calendar);
  expect(b.spring).toEqual([31, 34]);
  expect(valid(b)).toBe(true);
  expect(plan(b).k.slice(31, 35)).toEqual([2, 2, 2, 2]);
});

import { expect, it } from "vitest";
import {
  year,
  id,
  keys,
  plan,
  fresh,
  valid,
  conflicts,
  copy,
  holidays,
  month,
} from "../src/model";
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
  expect(plan(b).k.slice(36,40)).toEqual([2,2,2,2]);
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

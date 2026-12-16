export function datesFor(y: number) {
  const year = Array.from(
    { length: new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1 ? 366 : 365 },
    (_, i) => i + 1,
  );
  const date = (d: number) => new Date(Date.UTC(y, 0, d));
  const month = (d: number) => date(d).getUTCMonth() + 1;
  const day = (d: number) => date(d).getUTCDate();
  const dow = (d: number) => date(d).getUTCDay();
  const fmt = (d: number) => month(d) + "/" + day(d);
  const id = (m: number, n: number) =>
    (Date.UTC(y, m - 1, n) - Date.UTC(y, 0, 0)) / 86400000;

  return { year, date, month, day, dow, fmt, id };
}
export function springDays(calendar: Record<number, string>) {
  const eve = Number(
    Object.keys(calendar).find((d) => calendar[+d] === "除夕"),
  );
  if (!eve) return [];
  return [eve - 1, eve, eve + 1, eve + 2, eve + 3].filter(
    (d) => d !== eve - 1 || calendar[d] === "小年夜",
  );
}
export function springRange(calendar: Record<number, string>) {
  const days = springDays(calendar);
  return [days[0], days[days.length - 1]];
}
export const week = "日一二三四五六";
export const months = Array.from({ length: 12 }, (_, i) => i + 1);
export const labels = ["出勤", "週休", "國定假日", "補假", "移假", "代班"];
export const overtimeLabels = {
  am: "上午加班",
  pm: "下午加班",
  full: "全天加班",
  pending: "加班時段待確認",
} as const;
export type Overtime = keyof typeof overtimeLabels;
export const isRestDay = (kind: number) => kind >= 1 && kind <= 4;
export const fresh = (y: number) => ({
  yearNumber: y,
  version: 1,
  calendar: {} as Record<number, string>,
  synced: 0,
  name: "",
  weeks: months.map(() => [1, 4]),
  ready: false,
  locks: [] as number[],
  subs: [] as number[],
  half: {} as Record<number, "am" | "pm">,
  overtime: {} as Record<number, Overtime>,
  off: [] as number[],
  waived: [] as number[],
  move: [] as number[],
  extra: {} as Record<number, string>,
  swap: {} as Record<number, number>,
  targets: {} as Record<number, number>,
  spring: [] as number[],
});
export type State = ReturnType<typeof fresh>;
export function attendanceNotes(s: State, d: number) {
  return [
    s.half[d] === "am" ? "上午出勤" : s.half[d] === "pm" ? "下午出勤" : "",
    overtimeLabels[s.overtime[d]],
  ].filter(Boolean);
}
export const copy = (s: State): State => JSON.parse(JSON.stringify(s));
export const locked = (s: State, d: number) =>
  s.locks.includes(new Date(Date.UTC(s.yearNumber, 0, d)).getUTCMonth() + 1);
export const keys = (o: object) => Object.keys(o).map(Number);
export function plan(s: State) {
  const { year, month, dow } = datesFor(s.yearNumber);
  const festival = springDays(s.calendar);
  const k = Array(year.length + 2).fill(0) as number[],
    names = { ...s.calendar, ...s.extra },
    due: Record<number, number> = {},
    from: Record<number, number> = {},
    bad: number[] = [],
    badSwap: number[] = [],
    badSub: number[] = [];
  const fixed = (d: number) => s.weeks[month(d) - 1].includes(dow(d));
  k[0] = s.weeks[0].includes(dow(0)) ? 1 : 0;
  k[year.length + 1] = 1;
  for (const d of year) if (fixed(d) && !s.swap[d]) k[d] = 1;
  for (const d of keys(s.swap)) {
    const t = s.swap[d];
    if (
      !fixed(d) ||
      fixed(t) ||
      k[t] ||
      s.subs.includes(t) ||
      (names[t] && !s.off.includes(t))
    )
      badSwap.push(d);
    else {
      k[t] = 1;
      from[t] = d;
    }
  }
  const spring = (d: number) => d >= s.spring[0] && d <= s.spring[1];
  for (const d of keys(names)) {
    if (s.off.includes(d)) continue;
    // 除夕至初三優先算國定假日；保留舊班表中已指定的補假，交由使用者確認變更。
    if (
      spring(d) &&
      festival.includes(d) &&
      s.calendar[d] !== "小年夜" &&
      !s.move.includes(d) &&
      !s.targets[d] &&
      !s.waived.includes(d)
    )
      k[d] = 2;
    else if (k[d] === 1) {
      due[d] = 3;
      if (s.waived.includes(d)) k[d] = 2;
    } else if (
      s.move.includes(d) ||
      (!spring(d) && (k[d - 1] || k[d + 1] || festival.includes(d)))
    )
      due[d] = 4;
    else k[d] = 2;
  }
  const available = (t: number) =>
    year.includes(t) && !k[t] && !k[t - 1] && !k[t + 1] && !s.subs.includes(t);
  const overtimeComp = keys(due).filter(
    (d) => due[d] === 3 && s.overtime[d] && s.overtime[d] !== "pending",
  );
  for (const d of keys(s.targets)) {
    const t = s.targets[d];
    if (
      t === d ||
      !due[d] ||
      s.waived.includes(d) ||
      overtimeComp.includes(d) ||
      !available(t)
    )
      bad.push(d);
    else {
      k[t] = due[d];
      from[t] = d;
    }
  }
  for (const d of keys(s.swap)) {
    const t = s.swap[d];
    if ((k[t - 1] || k[t + 1]) && !badSwap.includes(d)) badSwap.push(d);
  }
  for (const d of s.subs) {
    if (k[d]) badSub.push(d);
    else k[d] = 5;
  }
  const warnings: number[] = [];
  let run = 0;
  for (const d of year) {
    run = k[d] === 0 ? run + 1 : 0;
    if (run > 6) warnings.push(d);
  }
  return {
    k,
    names,
    due,
    from,
    bad,
    badSwap,
    badSub,
    warnings,
    overtimeComp,
    pending: keys(due).filter(
      (d) =>
        !s.waived.includes(d) &&
        !overtimeComp.includes(d) &&
        (!s.targets[d] || bad.includes(d)),
    ),
  };
}
export function conflicts(a: State, b: State) {
  const { year, month } = datesFor(a.yearNumber);
  const festival = springDays(a.calendar);
  const x = plan(a),
    y = plan(b);
  return year.filter(
    (d) =>
      locked(a, d) &&
      JSON.stringify([
        x.k[d],
        x.names[d],
        x.due[d],
        x.from[d],
        a.targets[d],
        a.swap[d],
        a.half[d],
        a.overtime[d],
        a.off.includes(d),
        a.waived.includes(d),
        a.move.includes(d),
        a.weeks[month(d) - 1],
        festival.includes(d) ? a.spring : null,
      ]) !==
        JSON.stringify([
          y.k[d],
          y.names[d],
          y.due[d],
          y.from[d],
          b.targets[d],
          b.swap[d],
          b.half[d],
          b.overtime[d],
          b.off.includes(d),
          b.waived.includes(d),
          b.move.includes(d),
          b.weeks[month(d) - 1],
          festival.includes(d) ? b.spring : null,
        ]),
  );
}
export function valid(s: State) {
  if (!s || !Number.isInteger(s.yearNumber) || !s.calendar) return false;
  const { year } = datesFor(s.yearNumber);
  const festival = springDays(s.calendar);
  const list = (v: number[], pool = year) =>
    Array.isArray(v) &&
    v.every((d) => pool.includes(d)) &&
    new Set(v).size === v.length;
  const obj = (v: object) =>
    v &&
    v.constructor === Object &&
    Object.keys(v).every((x) => year.includes(+x) && String(+x) === x);
  if (
    !s ||
    s.version !== 1 ||
    typeof s.ready !== "boolean" ||
    typeof s.name !== "string" ||
    s.name.length > 32 ||
    !Array.isArray(s.weeks) ||
    s.weeks.length !== 12 ||
    !s.weeks.every((w) => list(w, [0, 1, 2, 3, 4, 5, 6]) && w.length === 2) ||
    !list(s.locks, months) ||
    ![s.subs, s.off, s.move, s.waived].every((l) => list(l)) ||
    !Array.isArray(s.spring) ||
    s.spring.length !== 2 ||
    !s.spring.every((d) => Number.isInteger(d) && festival.includes(d)) ||
    s.spring[0] > s.spring[1] ||
    !obj(s.calendar) ||
    !s.calendar[1] ||
    !Number.isSafeInteger(s.synced) ||
    !keys(s.calendar).every(
      (d) =>
        typeof s.calendar[d] === "string" &&
        s.calendar[d].trim() &&
        s.calendar[d].length <= 80,
    ) ||
    !obj(s.half) ||
    !Object.values(s.half).every((v) => v === "am" || v === "pm") ||
    !obj(s.overtime) ||
    !Object.values(s.overtime).every(
      (v) => typeof v === "string" && Object.hasOwn(overtimeLabels, v),
    ) ||
    !obj(s.extra) ||
    !keys(s.extra).every(
      (d) =>
        typeof s.extra[d] === "string" &&
        s.extra[d].length <= 24 &&
        s.extra[d].trim(),
    ) ||
    ![s.swap, s.targets].every((o) => obj(o) && list(Object.values(o)))
  )
    return false;
  const p = plan(s);
  return (
    !p.bad.length &&
    !p.badSub.length &&
    keys(s.half).every((d) => p.k[d] === 0) &&
    keys(s.overtime).every((d) => isRestDay(p.k[d])) &&
    s.waived.every((d) => p.due[d] === 3 && !s.targets[d]) &&
    !p.badSwap.length &&
    [...s.off, ...s.move].every((d) => p.names[d]) &&
    !s.off.some((d) => s.move.includes(d))
  );
}

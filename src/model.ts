export const year = Array.from({ length: 365 }, (_, i) => i + 1);
export const date = (d: number) => new Date(Date.UTC(2027, 0, d));
export const month = (d: number) => date(d).getUTCMonth() + 1;
export const day = (d: number) => date(d).getUTCDate();
export const dow = (d: number) => date(d).getUTCDay();
export const fmt = (d: number) => month(d) + "/" + day(d);
export const id = (m: number, n: number) =>
  (Date.UTC(2027, m - 1, n) - Date.UTC(2027, 0, 0)) / 86400000;
export const week = "日一二三四五六";
export const months = Array.from({ length: 12 }, (_, i) => i + 1);
export const holidays: Record<number, string> = {};
for (const pair of "1/1元旦 2/4小年夜 2/5除夕 2/6初一 2/7初二 2/8初三 2/28和平紀念日 4/4兒童節 4/5清明節 5/1勞動節 6/9端午節 9/15中秋節 9/28教師節 10/10國慶日 10/25臺灣光復節 12/25行憲紀念日".split(
  " ",
)) {
  const [, m, n, name] = pair.match(/(\d+)\/(\d+)(.+)/)!;
  holidays[id(+m, +n)] = name;
}
export const labels = ["出勤", "週休", "國定假日", "補假", "移假", "代班"];
export const fresh = () => ({
  version: 1,
  name: "",
  weeks: months.map(() => [1, 4]),
  ready: false,
  locks: [] as number[],
  subs: [] as number[],
  off: [] as number[],
  waived: [] as number[],
  move: [] as number[],
  extra: {} as Record<number, string>,
  swap: {} as Record<number, number>,
  targets: {} as Record<number, number>,
  spring: [35, 39],
});
export type State = ReturnType<typeof fresh>;
export const copy = (s: State): State => JSON.parse(JSON.stringify(s));
export const locked = (s: State, d: number) => s.locks.includes(month(d));
export const keys = (o: object) => Object.keys(o).map(Number);
export function plan(s: State) {
  const k = Array(367).fill(0) as number[],
    names = { ...holidays, ...s.extra },
    due: Record<number, number> = {},
    from: Record<number, number> = {},
    bad: number[] = [],
    badSwap: number[] = [],
    badSub: number[] = [];
  const fixed = (d: number) => s.weeks[month(d) - 1].includes(dow(d));
  k[0] = s.weeks[0].includes(dow(0)) ? 1 : 0;
  k[366] = 1;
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
    if (spring(d) && d >= id(2,5) && d <= id(2,8) && !s.move.includes(d) && !s.targets[d] && !s.waived.includes(d)) k[d] = 2;
    else if (k[d] === 1) {
      due[d] = 3;
      if (s.waived.includes(d)) k[d] = 2;
    }
    else if (
      s.move.includes(d) ||
      (!spring(d) && (k[d - 1] || k[d + 1] || (d >= 35 && d <= 39)))
    )
      due[d] = 4;
    else k[d] = 2;
  }
  const available = (t: number) =>
    year.includes(t) && !k[t] && !k[t - 1] && !k[t + 1] && !s.subs.includes(t);
  for (const d of keys(s.targets)) {
    const t = s.targets[d];
    if (t === d || !due[d] || s.waived.includes(d) || !available(t)) bad.push(d);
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
    pending: keys(due).filter((d) => !s.waived.includes(d) && (!s.targets[d] || bad.includes(d))),
  };
}
export function conflicts(a: State, b: State) {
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
        a.off.includes(d),
        a.waived.includes(d),
        a.move.includes(d),
        a.weeks[month(d) - 1],
        month(d) === 2 ? a.spring : null,
      ]) !==
        JSON.stringify([
          y.k[d],
          y.names[d],
          y.due[d],
          y.from[d],
          b.targets[d],
          b.swap[d],
          b.off.includes(d),
          b.waived.includes(d),
          b.move.includes(d),
          b.weeks[month(d) - 1],
          month(d) === 2 ? b.spring : null,
        ]),
  );
}
export function valid(s: State) {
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
    !s.spring.every((d) => Number.isInteger(d) && d >= 35 && d <= 39) ||
    s.spring[0] > s.spring[1] ||
    !obj(s.extra) ||
    !keys(s.extra).every(
      (d) =>
        !holidays[d] &&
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
    s.waived.every((d) => p.due[d] === 3 && !s.targets[d]) &&
    !p.badSwap.length &&
    [...s.off, ...s.move].every((d) => p.names[d]) &&
    !s.off.some((d) => s.move.includes(d))
  );
}

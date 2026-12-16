<script setup lang="ts">
import { ref, computed, nextTick } from "vue";
import Tour from "./Tour.vue";
import { watch } from "vue";
import Button from "primevue/button";
import {
  datesFor,
  springDays,
  springRange,
  months,
  week,
  fresh,
  attendanceNotes,
  isRestDay,
  type Overtime,
  plan,
  keys,
  valid,
  copy,
  labels,
  conflicts,
  locked,
  type State,
} from "./model";
import { save, rows, output } from "./export";
import { fetchCalendar, calendarUrl } from "./calendar";
const now = new Date().getFullYear();
const prefix = "community-scheduler:";
const legacyYear = 2027; // v1 backups without a year came from the original single-year release
const yearKey = (y: number) => prefix + y + ":v1";
function preferredYear() {
  try {
    const saved = Number(localStorage.getItem(prefix + "selected"));
    if (saved >= 2017 && saved <= now + 1) return saved;
    if (localStorage.getItem(yearKey(legacyYear))) return legacyYear;
  } catch {}
  return now;
}
const y = preferredYear();
const years = ref(
  Array.from({ length: now - 2017 + 2 }, (_, i) => now + 1 - i),
);
const { year, day, dow, fmt, month, id } = datesFor(y);
function switchYear(e: Event) {
  const select = e.target as HTMLSelectElement;
  const target = Number(select.value);
  select.value = String(y);
  if (target === y) return;
  if (
    origin.value &&
    !confirm("切換年度會結束本次日期選取，已儲存的排班不受影響。")
  )
    return;
  try {
    localStorage.setItem(prefix + "selected", String(target));
    if (tour.value === 0)
      sessionStorage.setItem("scheduler-guide", String(target));
    location.reload();
  } catch {
    alert("請允許網站儲存資料後再切換年度。");
  }
}
fetch("https://api.github.com/repos/ruyut/TaiwanCalendar/contents/data", {
  referrerPolicy: "no-referrer",
})
  .then((r) => r.json())
  .then((data) => {
    const available: number[] = data
      .filter((item: { name: string }) => /^\d{4}\.json$/.test(item.name))
      .map((item: { name: string }) => Number(item.name.slice(0, 4)));
    if (available.length)
      years.value = [
        ...new Set([
          y,
          ...available,
          ...years.value.filter((n) => localStorage.getItem(yearKey(n))),
        ]),
      ].sort((a, b) => b - a);
  })
  .catch(() => {});
function readState(text: string, source?: State): State {
  const b = JSON.parse(text);
  b.waived ??= [];
  b.half ??= {};
  b.overtime ??= {};
  for (const d of Object.keys(b.overtime)) {
    if (typeof b.overtime[d] === "number") b.overtime[d] = "pending";
  }
  b.yearNumber ??= legacyYear;
  if (b.yearNumber !== y) throw Error("年度不同");
  if (source) {
    b.calendar = source.calendar;
    b.synced = source.synced;
  }
  if (!valid(b)) {
    const current = plan(b);
    for (const d of keys(b.overtime))
      if (!isRestDay(current.k[d])) delete b.overtime[d];
    if (!valid(b)) throw Error();
  }
  return b;
}
const key = yearKey(y);
const error = ref(""),
  s = ref(fresh(y));
let raw: string | null = null;
try {
  raw = localStorage.getItem(key);
  if (raw && JSON.parse(raw).synced > 0) {
    s.value = readState(raw);
  }
} catch {
  error.value = "無法讀取原資料，請先備份或還原。";
}
const m = ref(1),
  tab = ref(0),
  modal = ref<HTMLDialogElement>(),
  mode = ref(""),
  selected = ref(1),
  origin = ref(0),
  swap = ref(false),
  draft = ref<number[]>([]),
  halfDraft = ref<"am" | "pm" | "">(""),
  overtimeDraft = ref<Overtime | "">(""),
  spring = ref<number[]>([]),
  title = ref(""),
  newDate = ref(""),
  newName = ref(""),
  busy = ref(false);
const tabs = ["月排班", "年度假日管理", "系統設定"],
  icons = ["calendar", "list", "cog"];
const past = ref<State[]>([]),
  future = ref<State[]>([]);
const p = computed(() => plan(s.value)),
  ds = computed(() => year.filter((d) => month(d) === m.value)),
  count = computed(() =>
    labels.map((_, kind) =>
      ds.value.reduce((total, d) => {
        if (p.value.k[d] !== kind) return total;
        return total + (kind === 0 && s.value.half[d] ? 0.5 : 1);
      }, 0),
    ),
  );
const grid = computed(() => {
  const n = dow(ds.value[0]);
  return Array.from(
    { length: Math.ceil((n + ds.value.length) / 7) * 7 },
    (_, i) => ds.value[0] + i - n,
  );
});
const frozen = computed(() => s.value.locks.includes(m.value));
const heading = computed(() =>
  [
    s.value.name,
    "民國" + (y - 1911) + "年" + m.value + "月",
    "清潔人員出席簽到表",
  ]
    .filter(Boolean)
    .join(" "),
);
const printRows = computed(() => rows(ds.value, p.value.k, s.value));
const halfCount = computed(
  () => ds.value.filter((d) => s.value.half[d]).length,
);
const overtimeDays = computed(() =>
  ds.value.reduce((total, d) => {
    const slot = s.value.overtime[d];
    return (
      total + (slot === "full" ? 1 : slot === "am" || slot === "pm" ? 0.5 : 0)
    );
  }, 0),
);
const warn = computed(() =>
  p.value.warnings.filter((d) => month(d) === m.value),
);
const toggle = (a: number[], d: number) =>
  a.includes(d) ? a.filter((v) => v !== d) : [...a, d];
const except = (a: number[], d: number) => a.filter((v) => v !== d);
function close() {
  modal.value?.close();
}
function show(t: string, d = 1) {
  halfDraft.value = s.value.half[d] ?? "";
  overtimeDraft.value = s.value.overtime[d] ?? "";
  selected.value = d;
  mode.value = t;
  draft.value = [...s.value.weeks[m.value - 1]];
  spring.value = [...s.value.spring];
  title.value = s.value.name;
  modal.value?.showModal();
}
function write(b: State, clear = false) {
  try {
    if (localStorage.getItem(key) !== raw) {
      alert("其他分頁已更新資料，請重新整理後再操作。");
      return false;
    }
    const str = clear ? null : JSON.stringify(b);
    if (str) localStorage.setItem(key, str);
    else localStorage.removeItem(key);
    raw = str;
    error.value = "";
  } catch {
    alert("儲存失敗，請檢查瀏覽器的網站資料權限或容量。");
    return false;
  }
  s.value = b;
  if (clear) void syncCalendar();
  origin.value = 0;
  close();
  return true;
}
function commit(b: State) {
  const issues: string[] = [];
  for (let pass = 0; pass <= year.length; pass++) {
    const q = plan(b);
    if (q.badSwap.length) {
      for (const d of q.badSwap) {
        issues.push("撤回調休 " + fmt(d) + " → " + fmt(b.swap[d]));
        delete b.swap[d];
      }
      continue;
    }
    if (q.bad.length) {
      for (const d of q.bad) {
        issues.push(
          "解除 " +
            fmt(d) +
            " → " +
            fmt(b.targets[d]) +
            (q.overtimeComp.includes(d)
              ? "，原日加班，取消補假"
              : q.due[d]
                ? "，退回待安排"
                : "，依新週休重算"),
        );
        delete b.targets[d];
      }
      continue;
    }
    if (q.badSub.length) {
      for (const d of q.badSub) {
        issues.push("取消代班 " + fmt(d));
        b.subs = except(b.subs, d);
      }
    }
    break;
  }
  const updated = plan(b);
  for (const d of keys(b.half)) {
    if (updated.k[d] === 0) continue;
    issues.push("移除 " + fmt(d) + " 的半日出勤");
    delete b.half[d];
  }
  for (const d of keys(b.overtime)) {
    if (isRestDay(updated.k[d])) continue;
    issues.push("移除 " + fmt(d) + " 的本人加班紀錄");
    delete b.overtime[d];
  }
  b.waived = b.waived.filter((d) => updated.due[d] === 3);
  const locks = conflicts(s.value, b);
  if (locks.length)
    return alert(
      "異動影響已鎖定日期 " + locks.map(fmt).join("、") + "，請先解除鎖定。",
    );
  if (!valid(b)) return alert("設定有衝突，請重新檢查。");
  if (
    issues.length &&
    !confirm("以下日期會受影響，是否繼續？\n" + issues.join("\n"))
  )
    return;
  const old = copy(s.value);
  if (write(b)) {
    past.value = [...past.value.slice(-49), old];
    future.value = [];
  }
}
function change(f: (b: State) => void) {
  const b = copy(s.value);
  f(b);
  commit(b);
}
function undo(reverse = false) {
  const a = reverse ? future : past,
    b = reverse ? past : future;
  const old = copy(s.value),
    v = a.value.at(-1);
  if (v && write(v)) {
    a.value.pop();
    b.value.push(old);
  }
}
function setWeeks() {
  change((b) => {
    if (!b.ready) b.weeks = months.map(() => [...draft.value]);
    else b.weeks[m.value - 1] = [...draft.value];
    b.ready = true;
  });
}
function flip(e: Event, d: number) {
  holiday(d, s.value.off.includes(d) ? "恢復" : "取消");
  (e.target as HTMLInputElement).checked = !s.value.off.includes(d);
}
function holiday(d: number, action: string) {
  change((b) => {
    b.move = except(b.move, d);
    b.off = except(b.off, d);
    b.waived = except(b.waived, d);
    delete b.targets[d];
    if (action === "取消") b.off.push(d);
    if (action === "移假") b.move.push(d);
    if (action === "刪除") delete b.extra[d];
  });
}
function add() {
  const d = id(+newDate.value.slice(5, 7), +newDate.value.slice(8));
  if (
    !year.includes(d) ||
    !newDate.value.startsWith(y + "-") ||
    !newName.value.trim() ||
    p.value.names[d]
  )
    return alert("請選擇沒有節日的 " + y + " 年日期並填寫名稱。");
  change((b) => (b.extra[d] = newName.value.trim()));
  newName.value = "";
}
function pick(d: number, isSwap = false) {
  swap.value = isSwap;
  origin.value = d;
  tab.value = 0;
  close();
  m.value = month(s.value.targets[d] || d);
  window.scrollTo(0, 0);
}
const options = computed(() => {
  const out: Record<number, string> = {},
    d = origin.value;
  if (!d) return out;
  const b = copy(s.value);
  delete b.targets[d];
  if (swap.value) delete b.swap[d];
  const q = plan(b);
  for (const t of ds.value) {
    let reason =
      t === d
        ? "原日期"
        : locked(b, t)
          ? "已鎖定"
          : q.k[t]
            ? labels[q.k[t]]
            : swap.value && q.names[t] && !b.off.includes(t)
              ? "節日"
              : !swap.value &&
                  [t - 1, t + 1].some((i) => !!q.k[i] && q.k[i] !== 5)
                ? "會連休"
                : "";
    if (!reason) {
      const v = copy(b);
      (swap.value ? v.swap : v.targets)[d] = t;
      const r = plan(v);
      if (swap.value && r.from[t] === d && r.badSwap.includes(d))
        reason = "會連休";
      else if (
        r.badSwap.includes(d) ||
        r.bad.includes(d) ||
        conflicts(s.value, v).length
      )
        reason = "有衝突";
    }
    out[t] = reason;
  }
  return out;
});
function click(d: number) {
  if (!origin.value) return show("日期安排", d);
  if (!options.value[d] && !locked(s.value, origin.value))
    change((b) => ((swap.value ? b.swap : b.targets)[origin.value] = d));
}
function waive(d: number) {
  if (
    !s.value.waived.includes(d) &&
    !confirm(
      fmt(d) +
        " " +
        p.value.names[d] +
        (s.value.targets[d]
          ? " 將撤銷 " + fmt(s.value.targets[d]) + " 的補假。"
          : " 將移出待安排清單。") +
        "當天改列國定假日，不另計週休或補假。確定變更？",
    )
  )
    return;
  change((b) => {
    delete b.targets[d];
    b.waived = toggle(b.waived, d);
  });
}
function status(d: number) {
  if (p.value.overtimeComp.includes(d)) return "已登記加班，免補假";
  if (s.value.waived.includes(d)) return "國定假日";
  return s.value.off.includes(d)
    ? "已取消"
    : p.value.due[d]
      ? s.value.targets[d]
        ? fmt(s.value.targets[d]) + " " + labels[p.value.due[d]]
        : "待" + labels[p.value.due[d]]
      : "原日休假";
}
function reset(level: number) {
  const b = copy(s.value),
    all = level !== 0,
    inScope = (d: number) => all || month(d) === m.value;
  const links: string[] = [];
  for (const map of [b.swap, b.targets])
    for (const d of keys(map))
      if (inScope(d) || inScope(map[d])) {
        links.push(fmt(d) + " → " + fmt(map[d]));
        delete map[d];
      }
  if (b.locks.some((v) => all || v === m.value))
    return alert("請先解除相關月份鎖定。");
  for (const d of keys(b.extra)) if (inScope(d)) delete b.extra[d];
  for (const k of ["off", "move", "subs", "waived"] as const)
    b[k] = b[k].filter((d) => !inScope(d));
  for (const d of keys(b.half)) if (inScope(d)) delete b.half[d];
  for (const d of keys(b.overtime)) if (inScope(d)) delete b.overtime[d];
  if (all || springDays(b.calendar).some(inScope))
    b.spring = springRange(b.calendar);
  if (
    !confirm(
      [
        "重設 " + m.value + " 月手動調整",
        "重設全年排班，保留名稱與週休",
        "清空 " + y + " 年全部資料及操作歷史，無法復原",
      ][level] +
        "？" +
        (links.length ? "\n受影響安排：" + links.join("、") : ""),
    )
  )
    return;
  if (level === 2) {
    if (write(fresh(y), true)) {
      past.value = [];
      future.value = [];
      m.value = 1;
      tab.value = 0;
    }
  } else commit(b);
}
async function restore(e: Event) {
  const el = e.target as HTMLInputElement,
    f = el.files?.[0];
  el.value = "";
  if (!f) return;
  try {
    if (f.size > 500000) throw Error();
    const b = readState(await f.text(), s.value);
    if (s.value.locks.length) return alert("請先解除月份鎖定。");
    if (confirm("以備份覆蓋本機全年資料？") && write(b)) {
      request++;
      syncing.value = false;
      syncNote.value = "已還原排班設定，沿用目前 API 行事曆。";
      past.value = [];
      future.value = [];
      tab.value = 0;
    }
  } catch {
    alert("請選用 " + y + " 年的有效排班備份，原資料未變更。");
  }
}
async function download(t: string) {
  busy.value = true;
  try {
    if (t === "列印") {
      close();
      await nextTick();
      window.print();
    } else {
      await output(t, heading.value, printRows.value);
      close();
    }
  } catch {
    alert("匯出失敗，請重新載入後再試。");
  } finally {
    busy.value = false;
  }
}
function saveAttendance() {
  const d = selected.value;
  change((b) => {
    if (p.value.k[d] === 0 && halfDraft.value) b.half[d] = halfDraft.value;
    else delete b.half[d];
    if (isRestDay(p.value.k[d]) && overtimeDraft.value)
      b.overtime[d] = overtimeDraft.value;
    else delete b.overtime[d];
  });
}
function describe(d: number) {
  return p.value.from[d]
    ? fmt(p.value.from[d]) + " 調入"
    : s.value.swap[d]
      ? "調至 " + fmt(s.value.swap[d])
      : p.value.names[d] && !s.value.off.includes(d)
        ? p.value.names[d]
        : "";
}
function backup() {
  save(
    new Blob([JSON.stringify(s.value)], { type: "application/json" }),
    "backup-" + y + ".json",
  );
}
function nav(i: number) {
  tab.value = i;
  origin.value = 0;
}
const syncing = ref(false),
  syncNote = ref("");
let request = 0;
async function syncCalendar(manual = false) {
  const token = ++request;
  syncing.value = true;
  syncNote.value = "";
  try {
    const calendar = await fetchCalendar(y);
    if (token !== request) return;
    const initial = !s.value.synced;
    let b = copy(s.value);
    if (initial && raw) {
      try {
        b = readState(raw, { ...b, calendar, synced: Date.now() });
      } catch {
        syncNote.value = "舊班表與最新行事曆衝突，原資料已保留。";
        return;
      }
    }
    const diff = year.filter((d) => calendar[d] !== b.calendar[d]);
    if (diff.length && raw && !initial) {
      if (!manual) {
        syncNote.value = "有新的假日資料，請按「更新行事曆」檢視變更。";
        return;
      }
      const changes = diff.map(
        (d) =>
          fmt(d) +
          " " +
          (b.calendar[d] || "無") +
          " → " +
          (calendar[d] || "無"),
      );
      if (!confirm("套用以下變更？自訂假日優先保留。\n" + changes.join("\n"))) {
        syncNote.value = "保留原班表。";
        return;
      }
    }
    // Keep removed sources when the user has already assigned or edited them.
    for (const d of diff)
      if (
        !calendar[d] &&
        !b.extra[d] &&
        (b.targets[d] ||
          b.move.includes(d) ||
          b.off.includes(d) ||
          b.waived.includes(d))
      )
        b.extra[d] = b.calendar[d];
    if (!b.spring.length) b.spring = springRange(calendar);
    b.calendar = calendar;
    b.synced = Date.now();
    if (!valid(b) || (!initial && conflicts(s.value, b).length)) {
      syncNote.value =
        "更新會影響已鎖定或已安排的日期，已保留原班表。請檢查 " +
        diff.map(fmt).join("、");
      return;
    }
    if (localStorage.getItem(key) !== raw) {
      syncNote.value = "其他分頁已更新，請重新整理。";
      return;
    }
    const str = JSON.stringify(b);
    localStorage.setItem(key, str);
    raw = str;
    s.value = b;
    if (diff.length) {
      past.value = [];
      future.value = [];
    } else
      for (const previous of [...past.value, ...future.value])
        previous.synced = b.synced;
    syncNote.value = "已從 API 載入 " + keys(calendar).length + " 個國定假日。";
  } catch {
    if (token === request)
      syncNote.value = s.value.synced
        ? "更新失敗，使用上次 API 同步資料。"
        : "無法載入 " + y + " 年行事曆，請確認網路連線及瀏覽器儲存權限後重試。";
  } finally {
    if (token === request) syncing.value = false;
  }
}
if (!error.value) void syncCalendar();
const tour = ref(-1);
watch(origin, () => {
  if (tour.value === 5)
    nextTick(() => {
      tourRefresh.value++;
    });
});
const tourRefresh = ref(0);
const guideSteps = computed(() => [
  {
    page: 0,
    target: ".year-tools select",
    title: "選擇排班年度",
    body: "點選年份可載入該年行事曆。各年度的班表分開保存。",
    action: "使用 " + y + " 年",
  },
  {
    page: 0,
    target: ".month",
    title: "選擇排班月份",
    body: "點亮框中的月份切換月曆，或直接使用目前的月份。",
    action: "使用 " + m.value + " 月",
  },
  {
    page: 0,
    target: s.value.ready
      ? "aside section:first-child .between"
      : ".onboard button",
    title: "設定每週兩天休假",
    body: !s.value.ready
      ? "選好兩天後按「儲存週休」。首次設定會套用全年。"
      : frozen.value
        ? "本月已鎖定。解鎖後才可修改週休。"
        : "已設定週休。點「修改」只會變更這個月。",
    action: !s.value.ready ? "設定固定週休" : "保留並繼續",
  },
  {
    page: 0,
    target: "nav button:nth-child(2)",
    title: "打開年度假日管理",
    body: "點選亮框中的「年度假日管理」，查看從行事曆載入的節日。",
    action: "查看年度假日",
  },
  {
    page: 1,
    target: ".ledger .entry label",
    title: "核對國定假日",
    body: "勾選代表保留休假額度。想換日期請用移假，取消勾選會移除額度。這一步只需查看。",
    action: "回月曆看待安排",
  },
  {
    page: 0,
    target: origin.value
      ? ".month"
      : p.value.pending.slice(0, 4).some((d) => !locked(s.value, d))
        ? "aside button.pending:not(:disabled)"
        : "aside section:last-child .between",
    title: "安排補假或移假",
    body: origin.value
      ? "可依需要切換月份。請結束導覽後點綠色「可安排」的日期，或取消選取。"
      : p.value.pending.slice(0, 4).some((d) => !locked(s.value, d))
        ? "點選亮框中的待安排項目，系統會標出可安排日期。這一步可以略過。"
        : "目前清單沒有可直接安排的日期。可在年度假日管理查看其他紀錄，已鎖定的月份須先解鎖。",
    action: origin.value ? "前往選日期" : undefined,
  },
  {
    page: 0,
    target: ".cell.k0, .cell.k1",
    title: "查看單日安排",
    body: frozen.value
      ? "本月已鎖定，可查看日期狀態。"
      : "點亮框中的日期查看可用操作。出勤日可設代班，週休日可單次調休。只想看看，按關閉即可。",
  },
  {
    page: 2,
    target: ".settings section:first-child button",
    title: "填寫社區名稱",
    body: "點「編輯名稱」輸入要印在簽到表上的社區名稱。也可以先略過。",
  },
  {
    page: 2,
    target: ".settings section:nth-child(2) .row",
    title: "備份這一年的排班",
    body: "排班只存在目前的瀏覽器。更換裝置前，請下載這一年的 JSON 備份。",
    action: "回月曆看匯出",
  },
  {
    page: 0,
    target: ".tools .primary",
    title: "匯出單月簽到表",
    body: "點「匯出班表」可下載 Excel、PDF 或直接列印。確認完成後，可鎖定月份避免誤改。",
  },
]);
let previousView = 0,
  previousScroll = 0;
const guideDismissedKey = prefix + "guide-dismissed";
let guideDismissed = false;
try {
  guideDismissed = localStorage.getItem(guideDismissedKey) === "1";
} catch {
  // An unavailable store must not prevent the page from loading.
}
function beginGuide() {
  previousView = tab.value;
  previousScroll = window.scrollY;
  goGuide(0);
}
function endGuide() {
  guideDismissed = true;
  try {
    localStorage.setItem(guideDismissedKey, "1");
    sessionStorage.removeItem("scheduler-guide");
  } catch {
    // The current page still remembers the dismissal.
  }
  tour.value = -1;
  if (origin.value) return;
  nav(previousView);
  nextTick(() => window.scrollTo(0, previousScroll));
}
function goGuide(n: number) {
  if (tour.value === 5 && origin.value && n === 6) {
    return endGuide();
  }
  if (n >= guideSteps.value.length) return endGuide();
  if (n === 3 && !s.value.ready) {
    show("固定週休");
    return;
  }
  nav(guideSteps.value[n].page);
  tour.value = n;
}
function afterDialog() {
  if (tour.value === 2 && s.value.ready) goGuide(3);
  else if (tour.value === 6 || tour.value === 7) goGuide(tour.value + 1);
  else if (tour.value === 9) endGuide();
}
watch(
  () => Boolean(s.value.synced),
  (ready) => {
    if (!ready || tour.value >= 0) return;
    try {
      if (sessionStorage.getItem("scheduler-guide") === String(y)) {
        sessionStorage.removeItem("scheduler-guide");
        goGuide(1);
        return;
      }
    } catch {
      // Continue with the first-visit check.
    }
    if (!guideDismissed) beginGuide();
  },
  { immediate: true },
);
</script>
<template>
  <div class="screen">
    <header>
      <div class="wrap top">
        <strong
          ><i class="pi pi-calendar-clock logo"></i>社區清潔排班系統</strong
        >
        <nav v-if="s.synced">
          <button
            v-for="(t, i) in tabs"
            :class="{ active: tab === i }"
            @click="tour === 3 && i === 1 ? goGuide(4) : nav(i)"
          >
            <i :class="'pi pi-' + icons[i]"></i>{{ t }}
          </button>
        </nav>
        <div class="year-tools">
          <select aria-label="選擇年份" :value="y" @change="switchYear">
            <option v-for="n in years" :key="n" :value="n">{{ n }} 年</option>
          </select>
          <button
            class="link"
            @click="beginGuide"
            :disabled="!s.synced || !!origin"
          >
            <i class="pi pi-question-circle" />操作指南
          </button>
        </div>
      </div>
    </header>
    <main class="wrap" v-if="!s.synced">
      <section aria-live="polite">
        <h2>
          {{ syncing ? "正在載入 " + y + " 年行事曆…" : "尚未載入行事曆" }}
        </h2>
        <p>
          {{
            error ||
            syncNote ||
            "首次使用須連線至 TaiwanCalendar 取得國定假日。"
          }}
        </p>
        <button
          v-if="!syncing && !error"
          class="primary"
          @click="syncCalendar()"
        >
          重新載入
        </button>
      </section>
    </main>
    <main class="wrap" v-else>
      <p v-if="error" class="alert">{{ error }}</p>
      <template v-if="tab === 0">
        <div class="onboard" v-if="!s.ready">
          <div>
            <b>先選定 {{ y }} 年每週休息的兩天</b>
            <div>下方是預覽。設定後可逐月修改，再點日期安排代班或調休。</div>
          </div>
          <button
            class="primary"
            @click="tour === 2 ? show('固定週休') : beginGuide()"
          >
            開始引導排班
          </button>
        </div>
        <div class="tools">
          <div class="row">
            <button aria-label="上個月" :disabled="m === 1" @click="m--">
              <i class="pi pi-chevron-left" />
            </button>
            <select class="month" aria-label="選擇月份" v-model="m">
              <option v-for="n in months" :value="n">{{ n }} 月</option>
            </select>
            <button aria-label="下個月" :disabled="m === 12" @click="m++">
              <i class="pi pi-chevron-right" />
            </button>
          </div>
          <div class="row">
            <button title="復原" :disabled="!past.length" @click="undo()">
              <i class="pi pi-undo" /></button
            ><button
              title="重做"
              :disabled="!future.length"
              @click="undo(true)"
            >
              <i class="pi pi-refresh" />
            </button>
            <button
              @click="change((b) => (b.locks = toggle(b.locks, m)))"
              :disabled="!!origin || !s.ready"
            >
              <i :class="frozen ? 'pi pi-lock' : 'pi pi-lock-open'" />{{
                frozen ? "解除鎖定" : "鎖定月份"
              }}
            </button>
            <Button
              class="primary"
              icon="pi pi-download"
              label="匯出班表"
              :disabled="!!origin || !s.ready"
              @click="show('匯出班表')"
            />
          </div>
        </div>
        <div v-if="origin" class="banner">
          <b
            >{{ fmt(origin) }}
            {{
              swap
                ? "單次調休"
                : p.names[origin] + " · " + labels[p.due[origin]]
            }}</b
          >選擇可安排日期，可切換月份<button @click="origin = 0">
            取消選取
          </button>
        </div>
        <div v-if="warn.length" class="alert">
          本人已連續出勤超過六天：{{ warn.map(fmt).join("、") }}
        </div>
        <div class="layout">
          <section class="calendar">
            <div class="weekdays">
              <span v-for="w in week">週{{ w }}</span>
            </div>
            <div class="grid">
              <template v-for="d in grid" :key="d"
                ><div v-if="month(d) !== m" class="outside">{{ day(d) }}</div>
                <button
                  v-else
                  class="cell"
                  :class="['k' + p.k[d], { available: origin && !options[d] }]"
                  :disabled="!!origin && !!options[d]"
                  @click="click(d)"
                >
                  <span class="num"
                    >{{ day(d)
                    }}<i
                      v-if="p.pending.includes(d)"
                      title="待安排"
                      class="pi pi-clock"
                  /></span>
                  <span class="badge">{{
                    origin ? options[d] || "可安排" : labels[p.k[d]]
                  }}</span>
                  <template v-if="!origin">
                    <small
                      v-for="note in attendanceNotes(s, d)"
                      :key="note"
                      class="attendance-note"
                      :title="note"
                      >{{ note }}</small
                    >
                    <small v-if="describe(d)">{{ describe(d) }}</small>
                  </template>
                </button></template
              >
            </div>
          </section>
          <aside>
            <section>
              <div class="between">
                <h3><i class="pi pi-sliders-h" />固定週休</h3>
                <button
                  class="link"
                  :disabled="frozen || !!origin"
                  @click="show('固定週休')"
                >
                  {{ s.ready ? "修改" : "設定全年" }}
                </button>
              </div>
              <div class="days">
                <span
                  v-for="(w, i) in week"
                  :class="{ on: s.weeks[m - 1].includes(i) }"
                  >{{ w }}</span
                >
              </div>
              <small v-if="!s.ready">目前為預覽，請選定每週兩個休息日。</small>
            </section>
            <section>
              <div class="between">
                <h3>本月統計</h3>
                <small>共 {{ ds.length }} 天</small>
              </div>
              <div class="stats">
                <div
                  v-if="halfCount || overtimeDays"
                  class="attendance-summary"
                >
                  <span
                    >半日出勤 <b>{{ halfCount }}</b> 次</span
                  >
                  <span
                    >加班 <b>{{ overtimeDays }}</b> 天</span
                  >
                </div>
                <div v-for="i in [0, 5, 1, 2, 3, 4]" :class="'k' + i">
                  <span
                    ><i class="dot" />{{
                      [
                        "本人出勤",
                        "固定週休",
                        "國定實休",
                        "補假",
                        "移假",
                        "代班",
                      ][i]
                    }}</span
                  ><b>{{ count[i] }} <small>天</small></b>
                </div>
              </div>
            </section>
            <section>
              <div class="between">
                <h3>
                  全年待安排 <em>{{ p.pending.length }}</em>
                </h3>
                <button class="link" @click="nav(1)">查看全部</button>
              </div>
              <p v-if="!p.pending.length">全年假日已安排完畢</p>
              <button
                class="pending"
                v-for="d in p.pending.slice(0, 4)"
                :disabled="locked(s, d) || !s.ready"
                @click="pick(d)"
              >
                <span>{{ fmt(d) }}　{{ p.names[d] }}</span
                ><small>{{ status(d) }} <i class="pi pi-angle-right" /></small>
              </button>
            </section>
          </aside></div
      ></template>
      <template v-if="tab === 1">
        <div class="tools">
          <h1>{{ y }} 年度假日管理</h1>
          <div class="row">
            <button
              :disabled="springDays(s.calendar).some((d) => locked(s, d))"
              @click="show('春節連休期間')"
            >
              春節連休 {{ fmt(s.spring[0]) }} – {{ fmt(s.spring[1]) }}</button
            ><button class="primary" @click="show('新增假日')">
              ＋ 新增假日
            </button>
          </div>
        </div>
        <section class="ledger">
          <div class="between">
            <div aria-live="polite">
              <a
                :href="calendarUrl(y)"
                target="_blank"
                rel="noopener noreferrer"
                >TaiwanCalendar</a
              >
              · 上次更新 {{ new Date(s.synced).toLocaleString("zh-TW") }}
              <p>{{ syncing ? "正在載入年度行事曆…" : syncNote }}</p>
            </div>
            <button :disabled="syncing || !!error" @click="syncCalendar(true)">
              更新行事曆
            </button>
          </div>
          <h3>全年待安排 {{ p.pending.length }} 天</h3>
          <p>
            勾選代表保留休假額度。取消勾選會移除額度，保留額度另選日期請用「移假」。
          </p>
          <div class="entry" v-for="d in keys(p.names)">
            <label
              ><input
                type="checkbox"
                :checked="!s.off.includes(d)"
                :disabled="locked(s, d)"
                @change="flip($event, d)"
              />
              {{ fmt(d) }}（{{ week[dow(d)] }}）{{ p.names[d] }}</label
            >
            <span :class="{ amber: p.pending.includes(d) }">{{
              status(d)
            }}</span>
            <div class="row" v-if="!locked(s, d)">
              <button
                v-if="p.due[d] === 3 && !p.overtimeComp.includes(d)"
                :disabled="!s.ready"
                @click="waive(d)"
              >
                {{ s.waived.includes(d) ? "改回週休並補假" : "列為國定假日" }}
              </button>
              <button
                v-if="
                  p.due[d] &&
                  !s.waived.includes(d) &&
                  !p.overtimeComp.includes(d)
                "
                :disabled="!s.ready"
                @click="pick(d)"
              >
                {{ s.targets[d] ? "改期" : "安排" + labels[p.due[d]] }}
              </button>
              <button
                v-if="s.targets[d]"
                @click="change((b) => delete b.targets[d])"
              >
                退回待排
              </button>
              <button
                v-if="!p.due[d] && !s.off.includes(d)"
                @click="holiday(d, '移假')"
              >
                移假
              </button>
              <button v-if="s.move.includes(d)" @click="holiday(d, '恢復')">
                恢復原日
              </button>
              <button v-if="s.extra[d]" @click="holiday(d, '刪除')">
                刪除
              </button>
            </div>
            <small v-else>月份已鎖定</small>
          </div>
        </section></template
      >
      <template v-if="tab === 2"
        ><h1>系統設定</h1>
        <div class="settings">
          <section>
            <h3>社區名稱</h3>
            <p>{{ s.name || "尚未設定" }} · 用於簽到表標題</p>
            <button @click="show('社區名稱')">編輯名稱</button>
          </section>
          <section>
            <h3>資料備份與還原</h3>
            <p>
              排班僅儲存在此瀏覽器。清除網站資料或更換裝置前，請下載全年備份。
            </p>
            <div class="row">
              <button @click="backup()">下載 JSON 備份</button
              ><button @click="($refs.file as HTMLInputElement).click()">
                還原備份</button
              ><input
                hidden
                ref="file"
                type="file"
                accept=".json"
                @change="restore"
              />
            </div>
          </section>
          <section>
            <h3>重設與清空</h3>
            <p>
              重設保留社區名稱和固定週休。清空只移除
              {{ y }} 年資料，其他年份不受影響。
            </p>
            <div class="row">
              <button @click="reset(0)">重設 {{ m }} 月</button
              ><button @click="reset(1)">重設全年</button
              ><button class="danger" @click="reset(2)">清空本年度資料</button>
            </div>
          </section>
        </div></template
      >
    </main>
    <Tour
      :key="tourRefresh"
      v-if="tour >= 0"
      :index="tour"
      :steps="guideSteps"
      @go="goGuide"
      @exit="endGuide"
    />
    <dialog ref="modal" @close="afterDialog">
      <div class="between">
        <h2>{{ mode }}</h2>
        <button aria-label="關閉" @click="close">
          <i class="pi pi-times" />
        </button>
      </div>
      <div class="actions">
        <small v-if="tour >= 0"
          >操作導覽 {{ tour + 1 }} / {{ guideSteps.length }} ·
          {{ guideSteps[tour].title }}</small
        >
        <template v-if="mode === '固定週休'"
          ><p>
            {{
              s.ready ? "只變更 " + m + " 月" : "首次設定將套用至全年"
            }}，請選兩天。
          </p>
          <div class="days">
            <button
              v-for="(w, i) in week"
              :class="{ on: draft.includes(i) }"
              @click="draft = toggle(draft, i)"
            >
              {{ w }}
            </button>
          </div>
          <button
            class="primary"
            :disabled="draft.length !== 2"
            @click="setWeeks"
          >
            儲存週休
          </button></template
        >
        <template v-if="mode === '日期安排'">
          <h3>
            {{ fmt(selected) }}（週{{ week[dow(selected)] }}） ·
            {{ labels[p.k[selected]] }} {{ describe(selected) }}
          </h3>
          <p v-if="frozen">本月已鎖定</p>
          <p v-if="attendanceNotes(s, selected).length">
            {{ attendanceNotes(s, selected).join(" · ") }}
          </p>
          <button
            v-if="!frozen && !s.ready"
            class="primary"
            @click="show('固定週休')"
          >
            先設定全年固定週休
          </button>
          <template v-if="!frozen && s.ready">
            <form
              v-if="p.k[selected] !== 5"
              class="attendance-form"
              @submit.prevent="saveAttendance"
            >
              <label v-if="p.k[selected] === 0">
                出勤時段
                <select v-model="halfDraft">
                  <option value="">全日出勤</option>
                  <option value="am">上午出勤</option>
                  <option value="pm">下午出勤</option>
                </select>
              </label>
              <label v-if="isRestDay(p.k[selected])">
                加班時段
                <select v-model="overtimeDraft">
                  <option value="">不加班</option>
                  <option value="am">上午加班</option>
                  <option value="pm">下午加班</option>
                  <option value="full">全天加班</option>
                  <option
                    v-if="s.overtime[selected] === 'pending'"
                    value="pending"
                  >
                    加班時段待確認
                  </option>
                </select>
              </label>
              <button class="primary" type="submit">
                {{ isRestDay(p.k[selected]) ? "儲存加班" : "儲存出勤" }}
              </button>
            </form>
            <button
              v-if="[0, 5].includes(p.k[selected])"
              @click="change((b) => (b.subs = toggle(b.subs, selected)))"
            >
              {{ p.k[selected] === 5 ? "取消代班，恢復出勤" : "設為代班" }}
            </button>
            <button
              v-if="p.k[selected] === 1 && !p.from[selected]"
              @click="pick(selected, true)"
            >
              單次調休
            </button>
            <button
              v-if="
                s.swap[selected] || (p.k[selected] === 1 && p.from[selected])
              "
              @click="
                change((b) => delete b.swap[p.from[selected] || selected])
              "
            >
              恢復原週休
            </button>
            <button
              v-if="p.k[selected] === 2 && !s.waived.includes(selected)"
              @click="holiday(selected, '移假')"
            >
              轉為待移假
            </button>
            <button
              v-if="p.due[selected] === 3 && !p.overtimeComp.includes(selected)"
              @click="waive(selected)"
            >
              {{
                s.waived.includes(selected) ? "改回週休並補假" : "列為國定假日"
              }}
            </button>
            <button
              v-if="
                p.due[selected] &&
                !s.waived.includes(selected) &&
                !p.overtimeComp.includes(selected)
              "
              @click="pick(selected)"
            >
              {{ status(selected) }} · 選擇日期
            </button>
            <button
              v-if="p.k[selected] === 3 || p.k[selected] === 4"
              @click="change((b) => delete b.targets[p.from[selected]])"
            >
              撤銷安排，退回額度
            </button>
            <button
              v-if="s.move.includes(selected)"
              @click="holiday(selected, '恢復')"
            >
              恢復原日
            </button>
            <button
              @click="
                close();
                nav(1);
              "
            >
              管理全年假日與補假
            </button></template
          ></template
        >
        <template v-if="mode === '社區名稱'"
          ><input
            v-model="title"
            placeholder="輸入社區名稱"
            maxlength="32"
          /><button
            class="primary"
            @click="change((b) => (b.name = title.trim()))"
          >
            儲存名稱
          </button></template
        >
        <template v-if="mode === '新增假日'"
          ><input
            type="date"
            :min="y + '-01-01'"
            :max="y + '-12-31'"
            v-model="newDate"
          /><input
            v-model="newName"
            placeholder="假日名稱"
            maxlength="24"
          /><button class="primary" @click="add">新增</button></template
        >
        <template v-if="mode === '春節連休期間'"
          ><p>
            區間外的春節假日保留額度，轉為待移假。相鄰週休可從月曆單次調休。
          </p>
          <label v-for="i in [0, 1]"
            >{{ i ? "結束" : "開始" }}日期　<select v-model="spring[i]">
              <option v-for="d in springDays(s.calendar)" :value="d">
                {{ fmt(d) }}
              </option>
            </select></label
          ><button
            class="primary"
            :disabled="spring[0] > spring[1]"
            @click="change((b) => (b.spring = spring))"
          >
            套用期間
          </button></template
        >
        <template v-if="mode === '匯出班表'"
          ><h3>{{ heading }}</h3>
          <small>A4 直式 · 單月一頁</small>
          <p v-if="p.pending.length">
            全年尚有 {{ p.pending.length }} 天待安排，仍可匯出目前班表。
          </p>
          <button
            v-for="t in ['Excel', 'PDF', '列印']"
            :disabled="busy"
            @click="download(t)"
          >
            {{ t === "列印" ? "直接列印" : "下載 " + t }}
          </button></template
        >
      </div>
    </dialog>
  </div>
  <article>
    <h2 :style="{ fontSize: Math.min(16, 500 / heading.length) + 'pt' }">
      {{ heading }}
    </h2>
    <table>
      <tr v-for="r in printRows">
        <td v-for="v in r">{{ v }}</td>
      </tr>
    </table>
  </article>
</template>

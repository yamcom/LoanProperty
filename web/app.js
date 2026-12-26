const GROUP_KEY = "loanproperty-mutual-aid-groups-v41";
const CONFIG_KEY = "loanproperty-cashflow-v41";
const FEE_PER_SLOT = 9000;
const DEFAULT_CONFIG = {
  cash: null,
  asOf: "2026-12-08",
  weekendRule: "next_plus_3_business_days",
  holidays: [],
  schedule: [
    { day: 1, count: 4 }, { day: 2, count: 5 }, { day: 3, count: 4 },
    { day: 9, count: 2 }, { day: 10, count: 5 }, { day: 11, count: 4 },
    { day: 12, count: 3 }, { day: 22, count: 5 }, { day: 25, count: 4 },
    { day: 26, count: 4 }, { day: 27, count: 3 }, { day: 28, count: 5 },
    { day: 29, count: 4 }
  ]
};

class Group {
  constructor(id, period = 0, won = []) {
    this.id = id;
    this.period = Math.max(0, Math.min(25, Number(period) || 0));
    const validWon = normalizeWonPeriods(won);
    this.slots = [];
    for (let i = 0; i < 5; i++) {
      this.slots.push(i < validWon.length
        ? { status: "won", paid: 15000 + Math.max(0, validWon[i] - 1) * FEE_PER_SLOT, won: validWon[i] }
        : { status: "active", paid: 15000 + this.period * FEE_PER_SLOT, won: null });
    }
  }
  get active() { return this.slots.filter(s => s.status === "active").length; }
  get retired() { return this.active === 0 || this.period >= 25; }
  step(mode, rnd) {
    if (this.retired) return { pay: 0, payout: 0, interest: 0, invested: 0 };
    this.period++;
    const t = this.period;
    const u = this.active;
    const probability = Math.min(1, u / Math.max(1, 26 - t));
    const win = u > 0 && (mode === "worst" ? t >= 21 : rnd() < probability);
    let payout = 0;
    if (win) {
      const slot = this.slots.find(x => x.status === "active");
      slot.status = "won";
      slot.won = t;
      payout = t >= 25 ? 250000 : 10000 * t + 240 * (25 - t);
    }
    const activeSlots = this.slots.filter(s => s.status === "active");
    activeSlots.forEach(s => { s.paid += FEE_PER_SLOT; });
    return {
      pay: activeSlots.length * FEE_PER_SLOT,
      payout,
      interest: activeSlots.reduce((sum, s) => sum + s.paid * 0.001, 0),
      invested: activeSlots.reduce((sum, s) => sum + s.paid, 0)
    };
  }
}

function normalizeWonPeriods(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 25))].sort((a, b) => a - b);
}
function fmt(n) { return "$" + Math.round(Number(n) || 0).toLocaleString("zh-TW"); }
function esc(s) {
  return String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function readGroups() {
  return [...document.querySelectorAll("#groups tr")].map(row => ({
    group_id: row.querySelector(".gid").value.trim(),
    current_period: Number(row.querySelector(".period").value),
    won_periods: normalizeWonPeriods(row.querySelector(".won").value.split(",").map(x => x.trim()).filter(Boolean))
  })).filter(x => x.group_id);
}
function saveGroups() {
  const rows = [...document.querySelectorAll("#groups tr")];
  const entries = rows.map(row => ({ group_id: row.querySelector(".gid").value.trim(), current_period: Number(row.querySelector(".period").value), periodRaw: row.querySelector(".period").value.trim(), won_periods: row.querySelector(".won").value.split(",").map(x => x.trim()).filter(Boolean).map(Number).filter(n => n !== 0) })).filter(x => x.group_id);
  const ids = new Set();
  for (const item of entries) {
    if (ids.has(item.group_id)) throw new Error("會組編號重複：" + item.group_id);
    ids.add(item.group_id);
    if (item.periodRaw === "" || !Number.isInteger(item.current_period) || item.current_period < 0 || item.current_period > 25) throw new Error("會組 " + item.group_id + " 的目前期數必須是 0～25 整數");
    if (item.won_periods.length > 5 || item.won_periods.some(n => !Number.isInteger(n) || n < 1 || n > item.current_period)) throw new Error("會組 " + item.group_id + " 的得標期數需介於 1 至目前期數，且不得超過 5 筆");
  }
  localStorage.setItem(GROUP_KEY, JSON.stringify(entries.map(x => ({...x, won_periods: normalizeWonPeriods(x.won_periods)}))));
}
function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || "null");
    if (!saved || typeof saved !== "object") return structuredClone(DEFAULT_CONFIG);
    return {
      ...structuredClone(DEFAULT_CONFIG), ...saved,
      cash: saved.cashSetupConfirmed === true && saved.cash !== null && saved.cash !== undefined && saved.cash !== "" ? Number(saved.cash) : null,
      schedule: Array.isArray(saved.schedule) ? saved.schedule : structuredClone(DEFAULT_CONFIG.schedule),
      holidays: Array.isArray(saved.holidays) ? saved.holidays : []
    };
  } catch { return structuredClone(DEFAULT_CONFIG); }
}
let config = loadConfig();
function saveConfig() {
  const cashRaw = document.querySelector("#cashBalance").value.trim();
  config.cash = cashRaw === "" ? null : Number(cashRaw);
  config.cashSetupConfirmed = cashRaw !== "";
  config.asOf = document.querySelector("#cashDate").value || DEFAULT_CONFIG.asOf;
  config.holidays = document.querySelector("#holidays").value.split(",").map(x => x.trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
  config.schedule = [...document.querySelectorAll("#scheduleRows tr")].map(row => ({
    day: Number(row.querySelector(".schedule-day").value),
    count: Number(row.querySelector(".schedule-count").value)
  })).filter(x => Number.isInteger(x.day) && x.day >= 1 && x.day <= 31 && Number.isInteger(x.count) && x.count >= 0);
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  renderLiquidity();
}
function setGroupValidation(message) {
  const el = document.querySelector("#groupValidation");
  el.textContent = message || "";
  if (message) {
    const section = document.querySelector("#groupsSection");
    if (section) section.open = true;
  }
}
function add(d = { group_id: "", current_period: 0, won_periods: [] }) {
  const row = document.createElement("tr");
  row.innerHTML = '<td class="sn"></td><td><input class="cell-input gid" value="' + esc(d.group_id) + '" placeholder="會組編號"></td>' +
    '<td><input class="cell-input period" type="number" min="0" max="25" value="' + Number(d.current_period || 0) + '"></td>' +
    '<td><input class="cell-input won" value="' + esc(normalizeWonPeriods(d.won_periods || []).join(", ")) + '" placeholder="例：1, 3"></td>' +
    '<td><button class="secondary delete-row" type="button">刪除</button></td>';
  row.querySelector(".delete-row").onclick = () => { row.remove(); renum(); try { saveGroups(); setGroupValidation(""); renderProbability(); simulate(); } catch (error) { setGroupValidation(error.message); } };
  row.querySelectorAll("input").forEach(input => input.addEventListener("change", () => {
    try { saveGroups(); setGroupValidation(""); renderProbability(); simulate(); }
    catch (error) { setGroupValidation(error.message); }
  }));
  document.querySelector("#groups").appendChild(row);
  renum();
}
function renum() {
  const rows = document.querySelectorAll("#groups tr");
  rows.forEach((r, i) => r.querySelector(".sn").textContent = i + 1);
  const meta = document.querySelector("#groupsSummaryMeta");
  if (meta) meta.textContent = "共 " + rows.length + " 組";
}

function renderProbability() {
  const groups = readGroups().map(g => ({ ...g, won_periods: normalizeWonPeriods(g.won_periods) }));
  let expected = 0;
  const rows = groups.map(g => {
    const active = Math.max(0, 5 - g.won_periods.length);
    const denominator = Math.max(0, 25 - Math.min(25, Math.max(0, g.current_period)));
    const probability = active && denominator > 0 ? Math.min(1, active / denominator) : 0;
    expected += probability;
    return '<tr><td>' + esc(g.group_id) + '</td><td>' + g.current_period + '</td><td>' + active + '</td><td>' +
      denominator + '</td><td>' + (probability * 100).toFixed(2) + '%</td></tr>';
  }).join("");
  document.querySelector("#probabilityRows").innerHTML = rows || '<tr><td colspan="5">尚無會組資料</td></tr>';
  document.querySelector("#expectedWins").textContent = expected.toFixed(3) + " 會";
  document.querySelector("#probabilityNote").textContent = "以各組下一期獨立抽籤估算：活會數 ÷（25－目前期數），單組機率上限 100%；不把 0 視為得標期數。";
}

function parseLocalDate(iso) {
  const parts = iso.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}
function isoDate(date) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
const DGPA_HOLIDAYS = [
  "2026-01-01","2026-02-16","2026-02-17","2026-02-18","2026-02-19","2026-02-20","2026-02-27",
  "2026-04-03","2026-04-06","2026-05-01","2026-06-19","2026-09-25","2026-09-28","2026-10-09","2026-10-26","2026-12-25",
  "2027-01-01","2027-02-04","2027-02-05","2027-02-08","2027-02-09","2027-02-10","2027-03-01",
  "2027-04-05","2027-04-06","2027-04-30","2027-06-09","2027-09-15","2027-09-28","2027-10-11","2027-10-25","2027-12-24","2027-12-31"
];
function isBusinessDay(date, holidaySet) {
  const day = date.getDay();
  return day !== 0 && day !== 6 && !holidaySet.has(isoDate(date));
}
function shiftToNextBusinessDay(date, holidaySet) {
  const adjusted = new Date(date);
  while (!isBusinessDay(adjusted, holidaySet)) adjusted.setDate(adjusted.getDate() + 1);
  return adjusted;
}
function addBusinessDays(date, count, holidaySet) {
  const adjusted = new Date(date);
  let remaining = count;
  while (remaining > 0) {
    adjusted.setDate(adjusted.getDate() + 1);
    if (isBusinessDay(adjusted, holidaySet)) remaining--;
  }
  return adjusted;
}
function scheduledDueDate(scheduled, holidaySet) {
  // Actual rule verified against the December 2026 statement:
  // postpone a weekend/holiday scheduled date to the next business day,
  // then deduct 3 business days later.
  return addBusinessDays(shiftToNextBusinessDay(scheduled, holidaySet), 3, holidaySet);
}
function getNextBusinessDays(startIso, count, holidaySet) {
  const dates = [];
  const date = parseLocalDate(startIso);
  while (dates.length < count) {
    date.setDate(date.getDate() + 1);
    if (isBusinessDay(date, holidaySet)) dates.push(new Date(date));
  }
  return dates;
}
function buildScheduledPayments(startIso, endDate, holidaySet) {
  const start = parseLocalDate(startIso);
  const payments = new Map();
  const monthCursor = new Date(start.getFullYear(), start.getMonth() - 1, 1, 12);
  const lastMonth = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 1, 12);
  while (monthCursor <= lastMonth) {
    for (const item of config.schedule) {
      const year = monthCursor.getFullYear(), month = monthCursor.getMonth();
      const lastDay = new Date(year, month + 1, 0, 12).getDate();
      const scheduled = new Date(year, month, Math.min(item.day, lastDay), 12);
      const due = scheduledDueDate(scheduled, holidaySet);
      const key = isoDate(due);
      if (key > startIso && due <= endDate) payments.set(key, (payments.get(key) || 0) + item.count * FEE_PER_SLOT);
    }
    monthCursor.setMonth(monthCursor.getMonth() + 1);
  }
  return payments;
}
const SCHEDULE_BAR_PALETTE = [
  "#0000ff", "#ffff00", "#ff00ff", "#00bfff", "#ff0000", "#32cd32",
  "#800000", "#0080ff", "#ff8c00", "#00ffff", "#80ff00", "#808080",
  "#8b5cf6"
];
const scheduleBarLabelsPlugin = {
  id: "scheduleBarLabels",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data) return;
    const values = chart.data.datasets[0].data || [];
    ctx.save();
    ctx.fillStyle = "#111827";
    ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft JhengHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    meta.data.forEach((bar, i) => {
      const val = Number(values[i] ?? 0);
      ctx.fillText(String(val), bar.x, bar.y - 3);
    });
    ctx.restore();
  }
};
const schedulePlotBorderPlugin = {
  id: "schedulePlotBorder",
  afterDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    if (!chartArea) return;
    ctx.save();
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 1;
    ctx.strokeRect(
      chartArea.left,
      chartArea.top,
      chartArea.right - chartArea.left,
      chartArea.bottom - chartArea.top
    );
    const xScale = scales.x;
    if (xScale) {
      const yPos = xScale.top + (xScale.bottom - xScale.top) / 2;
      ctx.fillStyle = "#111827";
      ctx.font = "700 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft JhengHei', sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("日", chartArea.right + 12, yPos);
    }
    ctx.restore();
  }
};
function readScheduleFromDOM() {
  return [...document.querySelectorAll("#scheduleRows tr")].map(row => ({
    day: Number(row.querySelector(".schedule-day").value),
    count: Math.max(0, Number(row.querySelector(".schedule-count").value) || 0)
  })).filter(x => Number.isInteger(x.day) && x.day >= 1 && x.day <= 31);
}
function drawScheduleChart(scheduleList = config.schedule) {
  const counts = Array(31).fill(0);
  for (const item of (Array.isArray(scheduleList) ? scheduleList : [])) {
    const d = Number(item.day);
    const c = Number(item.count);
    if (Number.isInteger(d) && d >= 1 && d <= 31 && Number.isFinite(c) && c >= 0) {
      counts[d - 1] += c;
    }
  }
  const total = counts.reduce((sum, v) => sum + v, 0);
  const totalEl = document.querySelector("#scheduleChartTotal");
  if (totalEl) totalEl.textContent = "總會數：" + total;

  const canvas = document.querySelector("#scheduleChart");
  if (!canvas) return;
  if (typeof window.Chart === "undefined") {
    if (!window._scheduleChartRetry) window._scheduleChartRetry = 0;
    if (window._scheduleChartRetry < 30) {
      window._scheduleChartRetry++;
      setTimeout(() => drawScheduleChart(scheduleList), 100);
    }
    return;
  }
  if (window.scheduleChartInstance && typeof window.scheduleChartInstance.destroy === "function") {
    window.scheduleChartInstance.destroy();
  }
  let colorIdx = 0;
  const colors = counts.map(v => {
    if (v <= 0) return "transparent";
    const c = SCHEDULE_BAR_PALETTE[colorIdx % SCHEDULE_BAR_PALETTE.length];
    colorIdx++;
    return c;
  });
  const borderColors = counts.map(v => v > 0 ? "#111827" : "transparent");
  const maxVal = Math.max(5, ...counts);

  window.scheduleChartInstance = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")),
      datasets: [{
        label: "當日開標會數",
        data: counts,
        backgroundColor: colors,
        borderColor: borderColors,
        borderWidth: 1,
        barPercentage: 0.96,
        categoryPercentage: 0.88
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 150 },
      layout: { padding: { top: 20, right: 32, left: 4, bottom: 2 } },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: "#111827",
            maxRotation: 0,
            minRotation: 0,
            autoSkip: false,
            font: { size: 11 }
          },
          title: { display: false }
        },
        y: {
          beginAtZero: true,
          suggestedMax: maxVal,
          grid: { display: false },
          border: { display: false },
          ticks: {
            stepSize: 1,
            precision: 0,
            color: "#111827",
            font: { size: 11 }
          },
          title: { display: false }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => "每月 " + items[0].label + " 日",
            label: item => "會數：" + item.parsed.y + " 會（" + fmt(item.parsed.y * FEE_PER_SLOT) + "）"
          }
        }
      }
    },
    plugins: [scheduleBarLabelsPlugin, schedulePlotBorderPlugin]
  });
}
function renderScheduleEditor() {
  document.querySelector("#scheduleRows").innerHTML = config.schedule.map(item =>
    '<tr><td><input class="schedule-day" type="number" min="1" max="31" value="' + item.day + '"></td>' +
    '<td><input class="schedule-count" type="number" min="0" value="' + item.count + '"></td>' +
    '<td class="schedule-amount">' + fmt(item.count * FEE_PER_SLOT) + '</td></tr>'
  ).join("");
  drawScheduleChart(config.schedule);
}
function renderLiquidity() {
  const cashRaw = document.querySelector("#cashBalance").value.trim();
  const cashKnown = cashRaw !== "" && Number.isFinite(Number(cashRaw)) && Number(cashRaw) >= 0;
  const cash = cashKnown ? Number(cashRaw) : null;
  const asOf = document.querySelector("#cashDate").value || DEFAULT_CONFIG.asOf;
  const holidays = document.querySelector("#holidays").value.split(",").map(x => x.trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
  const holidaySet = new Set([...DGPA_HOLIDAYS, ...holidays]);
  const businessDays = getNextBusinessDays(asOf, 5, holidaySet);
  const endDate = businessDays[businessDays.length - 1];
  const payments = buildScheduledPayments(asOf, endDate, holidaySet);
  let running = cash;
  let firstShortage = null;
  const rows = businessDays.map(date => {
    const key = isoDate(date);
    const amount = payments.get(key) || 0;
    if (cashKnown) {
      running -= amount;
      if (running < 0 && !firstShortage) firstShortage = key;
    }
    return '<tr><td>' + key + '</td><td>' + fmt(amount) + '</td><td class="' + (cashKnown && running < 0 ? "negative" : "") + '">' + (cashKnown ? fmt(running) : "待填") + '</td></tr>';
  }).join("");
  const totalOut = [...payments.values()].reduce((a, b) => a + b, 0);
  document.querySelector("#forecastRows").innerHTML = rows;
  document.querySelector("#forecastTotal").textContent = fmt(totalOut);
  document.querySelector("#forecastEndCash").textContent = cashKnown ? fmt(running) : "待填";
  document.querySelector("#firstShortage").textContent = cashKnown ? (firstShortage || "未發現") : "—";
  const shortage = cashKnown ? Math.max(0, -running) : 0;
  const shortageEl = document.querySelector("#shortageAmount");
  shortageEl.textContent = cashKnown ? fmt(shortage) : "—";
  shortageEl.classList.toggle("negative", cashKnown && shortage > 0);
  document.querySelector("#liquidityStatus").textContent = !cashKnown
    ? "請先填入目前剩餘資金，系統才會判斷是否足以支付扣款。"
    : running < 0
      ? "⚠️ 未來五個工作日資金不足，至少需補足 " + fmt(-Math.min(0, ...businessDays.map((d, i) => {
          let bal = cash;
          businessDays.slice(0, i + 1).forEach(x => bal -= payments.get(isoDate(x)) || 0);
          return bal;
        }))) + "。"
      : "目前資金可支應預估的五個工作日扣款。";
  document.querySelector("#monthlyScheduleTotal").textContent =
    config.schedule.reduce((sum, item) => sum + item.count, 0) + " 會／月 · " +
    fmt(config.schedule.reduce((sum, item) => sum + item.count * FEE_PER_SLOT, 0)) + "／月";
  drawScheduleChart(config.schedule);
}

function simulate() {
  try { saveGroups(); setGroupValidation(""); }
  catch (error) { setGroupValidation(error.message); return; }
  const capital = Number(document.querySelector("#capital").value) || 0;
  const target = Number(document.querySelector("#target_groups").value) || 1;
  const months = Number(document.querySelector("#total_months").value) || 1;
  const safe = Number(document.querySelector("#safe_months").value) || 1;
  const mode = document.querySelector("#sim_mode").value;
  const auto = document.querySelector("#auto_replenish").checked;
  const groups = readGroups().map(x => new Group(x.group_id, x.current_period, x.won_periods));
  let past = groups.reduce((sum, g) => sum + g.slots.reduce((x, s) => x + s.paid, 0), 0);
  let payout = groups.reduce((sum, g) => sum + g.slots.filter(s => s.status === "won")
    .reduce((x, s) => x + (s.won >= 25 ? 250000 : 10000 * s.won + 240 * (25 - s.won)), 0), 0);
  let n = groups.length + 1;
  while (groups.length < target) { groups.push(new Group("NEW_" + String(n++).padStart(2, "0"))); past += 75000; }
  let cash = capital - past + payout;
  let seed = 42;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const records = [{ m: 0, g: groups.length, a: groups.reduce((x, g) => x + g.active, 0), pay: 0, payout: 0, interest: 0,
    invested: groups.reduce((x, g) => x + g.slots.filter(s => s.status === "active").reduce((z, s) => z + s.paid, 0), 0), cash, note: "起點" }];
  for (let m = 1; m <= months; m++) {
    let pay = 0, po = 0, interest = 0, invested = 0;
    for (const g of groups.filter(g => !g.retired)) {
      const result = g.step(mode, rnd); pay += result.pay; po += result.payout; interest += result.interest; invested += result.invested;
    }
    cash += -pay + po + interest;
    const live = groups.filter(g => !g.retired);
    const need = target - live.length;
    let note = "正常運作";
    if (auto && need > 0) {
      const cushion = live.reduce((x, g) => x + g.active, 0) * FEE_PER_SLOT * safe;
      for (let i = 0; i < need; i++) {
        if (cash >= 75000 + cushion) { groups.push(new Group("REP_" + String(n++).padStart(2, "0"))); cash -= 75000; invested += 75000; }
        else { note = "現金未達安全氣墊，暫緩遞補"; break; }
      }
    } else if (!auto && need > 0) note = "已退場 " + need + " 組（自然結束模式）";
    records.push({ m, g: groups.filter(g => !g.retired).length, a: groups.reduce((x, g) => x + g.active, 0), pay, payout: po, interest, invested, cash, note });
  }
  render(records);
}
function render(records) {
  const min = Math.min(...records.map(x => x.cash));
  document.querySelector("#start_cash").textContent = fmt(records[0].cash);
  document.querySelector("#min_cash").textContent = fmt(min);
  const debt = document.querySelector("#debt");
  debt.textContent = min < 0 ? "⚠️ 曾落入負債" : "✅ 全程未落入負債";
  debt.style.color = min < 0 ? "var(--red)" : "var(--green)";
  document.querySelector("#records").innerHTML = records.map(x =>
    '<tr><td>' + (x.m ? "M" + x.m : "起點") + '</td><td>' + x.g + '</td><td>' + x.a + '</td><td>' + fmt(x.pay) +
    '</td><td>' + fmt(x.payout) + '</td><td>' + fmt(x.interest) + '</td><td>' + fmt(x.invested) +
    '</td><td class="' + (x.cash < 0 ? "negative" : "") + '">' + fmt(x.cash) + '</td><td>' + esc(x.note) + '</td></tr>'
  ).join("");
  draw(records);
}
function draw(records) {
  if (typeof window.Chart === "undefined") return;
  const canvas = document.querySelector("#chart");
  const interestCanvas = document.querySelector("#interestChart");
  if (!canvas || !interestCanvas) return;
  if (window.cashChartInstance && typeof window.cashChartInstance.destroy === "function") window.cashChartInstance.destroy();
  if (window.interestChartInstance && typeof window.interestChartInstance.destroy === "function") window.interestChartInstance.destroy();
  const labels = records.map(x => x.m === 0 ? "起點" : "M" + x.m);
  const money = v => "$" + Number(v).toLocaleString("zh-TW");
  window.cashChartInstance = new Chart(canvas.getContext("2d"), { type: "line", data: { labels, datasets: [
    { label: "總資金（現金＋在會本金）", data: records.map(x => x.cash + x.invested), borderColor: "#dc2626", tension: .2 },
    { label: "剩餘未投入現金", data: records.map(x => x.cash), borderColor: "#2563eb", backgroundColor: "rgba(37,99,235,.07)", fill: true, tension: .2 },
    { label: "在會累積本金", data: records.map(x => x.invested), borderColor: "#16a34a", borderDash: [5, 5], tension: .2 }
  ] }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
    scales: { y: { ticks: { callback: money } } }, plugins: { tooltip: { callbacks: { label: c => c.dataset.label + ": " + money(Math.round(c.parsed.y)) } } } } });
  window.interestChartInstance = new Chart(interestCanvas.getContext("2d"), { type: "bar", data: { labels, datasets: [
    { label: "每月 0.1% 活會配息收入", data: records.map(x => x.interest), backgroundColor: "rgba(245,158,11,.72)" }
  ] }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: money } } } } });
}

document.querySelector("#add").onclick = () => add();
document.querySelector("#run").onclick = simulate;
document.querySelector("#saveCashflow").onclick = saveConfig;
document.querySelector("#cashBalance").value = config.cash === null || config.cash === undefined ? "" : String(config.cash);
document.querySelector("#cashDate").value = config.asOf;
document.querySelector("#holidays").value = config.holidays.join(", ");
renderScheduleEditor();
document.querySelector("#scheduleRows").addEventListener("input", event => {
  if (!event.target.classList.contains("schedule-count") && !event.target.classList.contains("schedule-day")) return;
  const rows = [...document.querySelectorAll("#scheduleRows tr")];
  if (event.target.classList.contains("schedule-count")) {
    const count = Math.max(0, Number(event.target.value) || 0);
    event.target.closest("tr").querySelector(".schedule-amount").textContent = fmt(count * FEE_PER_SLOT);
  }
  const total = rows.reduce((sum, row) => sum + Math.max(0, Number(row.querySelector(".schedule-count").value) || 0), 0);
  document.querySelector("#monthlyScheduleTotal").textContent = total + " 會／月 · " + fmt(total * FEE_PER_SLOT) + "／月";
  drawScheduleChart(readScheduleFromDOM());
});
document.querySelector("#scheduleRows").addEventListener("change", saveConfig);
document.querySelector("#cashBalance").addEventListener("change", saveConfig);
document.querySelector("#cashDate").addEventListener("change", saveConfig);
document.querySelector("#holidays").addEventListener("change", saveConfig);

document.querySelector("#export").onclick = () => {
  const groups = readGroups();
  if (!groups.length) { alert("目前清單為空，請先新增會組！"); return; }
  const cashRaw = document.querySelector("#cashBalance").value.trim();
  const data = {
    cash: cashRaw === "" ? null : Number(cashRaw),
    as_of: document.querySelector("#cashDate").value || DEFAULT_CONFIG.asOf,
    schedule: config.schedule,
    holidays: config.holidays,
    groups
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "loanproperty_state.json"; a.click();
  URL.revokeObjectURL(url);
};
document.querySelector("#import").onchange = event => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const raw = JSON.parse(reader.result);
      const isState = raw && typeof raw === "object" && !Array.isArray(raw);
      const rawGroups = Array.isArray(raw) ? raw : (isState ? raw.groups : null);
      if (!Array.isArray(rawGroups)) throw new Error("最外層必須是會組陣列，或包含 groups 陣列的資金狀態物件");
      let importedConfig = null;
      if (isState) {
        const cash = raw.cash === null || raw.cash === undefined || raw.cash === "" ? null : Number(raw.cash);
        if (cash !== null && (!Number.isFinite(cash) || cash < 0)) throw new Error("cash 必須是 0 以上的數字或 null");
        const asOf = String(raw.as_of ?? raw.asOf ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error("as_of 必須是 YYYY-MM-DD 日期");
        if (!Array.isArray(raw.schedule) || !raw.schedule.length) throw new Error("schedule 必須是非空陣列");
        const schedule = raw.schedule.map((item, index) => {
          const day = Number(item && item.day), count = Number(item && item.count);
          if (!Number.isInteger(day) || day < 1 || day > 31 || !Number.isInteger(count) || count < 0) throw new Error("schedule 第 " + (index + 1) + " 筆的 day 必須是 1～31、count 必須是 0 以上整數");
          return { day, count };
        });
        const holidays = raw.holidays === undefined ? [] : raw.holidays;
        if (!Array.isArray(holidays) || holidays.some(x => !/^\d{4}-\d{2}-\d{2}$/.test(String(x)))) throw new Error("holidays 必須是 YYYY-MM-DD 日期陣列");
        importedConfig = { cash, asOf, schedule, holidays: holidays.map(String) };
      }
      const ids = new Set();
      const cleaned = rawGroups.map((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("第 " + (index + 1) + " 筆不是物件");
        const id = String(item.group_id ?? "").trim();
        const period = Number(item.current_period);
        if (!id) throw new Error("第 " + (index + 1) + " 筆缺少 group_id");
        if (ids.has(id)) throw new Error("會組編號重複：" + id);
        ids.add(id);
        if (!Number.isInteger(period) || period < 0 || period > 25) throw new Error("會組 " + id + " 的 current_period 必須是 0 至 25 的整數");
        if (item.won_periods !== undefined && !Array.isArray(item.won_periods)) throw new Error("會組 " + id + " 的 won_periods 必須是陣列");
        const rawWon = item.won_periods || [];
        if (rawWon.some(v => !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 25)) throw new Error("會組 " + id + " 的得標期數只能是 0 至 25 的整數");
        const wins = normalizeWonPeriods(rawWon);
        if (wins.length > 5) throw new Error("會組 " + id + " 的得標數不得超過 5");
        if (wins.some(win => win > period)) throw new Error("會組 " + id + " 的得標期數不得大於目前期數");
        return { group_id: id, current_period: period, won_periods: wins };
      });
      const stateNote = importedConfig ? "，並同時帶入剩餘資金、基準日與扣款排程" : "";
      if (!confirm("驗證成功，共 " + cleaned.length + " 組。匯入後會取代目前清單" + stateNote + "；其中 0 會視為未得標標記並排除。是否繼續？")) return;
      document.querySelector("#groups").innerHTML = "";
      cleaned.forEach(add);
      saveGroups();
      if (importedConfig) {
        config = { ...config, ...importedConfig, cashSetupConfirmed: importedConfig.cash !== null };
        document.querySelector("#cashBalance").value = importedConfig.cash === null ? "" : String(importedConfig.cash);
        document.querySelector("#cashDate").value = importedConfig.asOf;
        document.querySelector("#holidays").value = importedConfig.holidays.join(", ");
        renderScheduleEditor();
        saveConfig();
      }
      renderProbability(); simulate(); renderLiquidity();
      const backup = importedConfig
        ? { cash: importedConfig.cash, as_of: importedConfig.asOf, schedule: importedConfig.schedule, holidays: importedConfig.holidays, groups: cleaned }
        : cleaned;
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = importedConfig ? "loanproperty_state_normalized.json" : "mutual_aid_groups_normalized.json"; a.click();
      URL.revokeObjectURL(url);
      alert("匯入完成，並已下載標準化資料備份。");
    } catch (error) { alert("匯入失敗，原有資料未變更：\n" + error.message); }
    finally { event.target.value = ""; }
  };
  reader.readAsText(file, "utf-8");
};

try {
  const saved = JSON.parse(localStorage.getItem(GROUP_KEY) || "[]");
  if (Array.isArray(saved)) saved.forEach(add);
} catch {}
if (document.querySelectorAll("#groups tr").length === 0) {
  try { const legacy = JSON.parse(localStorage.getItem("loanproperty-mutual-aid-groups-v4") || "[]"); if (Array.isArray(legacy)) legacy.forEach(add); } catch {}
}
renum();
renderProbability();
renderLiquidity();
window.addEventListener("DOMContentLoaded", () => simulate());

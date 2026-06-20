import { useState, useEffect, useCallback, useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, Legend } from "recharts";

// ─── Storage helpers (shared = visible to everyone who opens this app) ──
const withTimeout = (promise, ms = 6000) =>
  Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error("storage timeout")), ms))]);

const STORE = {
  async get(k) {
    try {
      const r = await withTimeout(window.storage.get(k, true));
      return r ? JSON.parse(r.value) : null;
    } catch { return null; }
  },
  async set(k, v) {
    try { await withTimeout(window.storage.set(k, JSON.stringify(v), true)); return true; }
    catch { return false; }
  }
};

const monthKey = (y, m) => `reports-${y}-${String(m).padStart(2, "0")}`;
const getMonthReports = async (y, m) => (await STORE.get(monthKey(y, m))) || {};
const setMonthReports = async (y, m, data) => STORE.set(monthKey(y, m), data);
const getProducts = async () => (await STORE.get("bean-products")) || [];
const setProducts = async (list) => STORE.set("bean-products", list);

// ─── Bulk seed (one-time helper, 2026-06) ───────────────────────────
const BULK_SALES = {
  "2026-06-03": 64250, "2026-06-04": 41900, "2026-06-05": 51100, "2026-06-06": 84510,
  "2026-06-07": 40900, "2026-06-08": 75100, "2026-06-09": 43350, "2026-06-10": 108210,
  "2026-06-11": 86350, "2026-06-12": 50450, "2026-06-13": 59514, "2026-06-14": 93900,
  "2026-06-15": 75950, "2026-06-16": 63350, "2026-06-17": 61200, "2026-06-18": 48600,
};
const BULK_BEANS = {
  "2026-06-03": [3, 8500], "2026-06-04": [2, 5650], "2026-06-05": [1, 2350], "2026-06-06": [5, 13100],
  "2026-06-07": [1, 3000], "2026-06-08": [9, 31700], "2026-06-09": [3, 8250], "2026-06-10": [9, 31700],
  "2026-06-11": [10, 37336], "2026-06-12": [4, 11760], "2026-06-13": [5, 15094], "2026-06-14": [9, 28650],
  "2026-06-15": [4, 46200], "2026-06-16": [2, 5100], "2026-06-17": [5, 13844], "2026-06-18": [2, 8334],
};
const BULK_DRINKS = {
  "2026-06-01": 41, "2026-06-02": 44, "2026-06-03": 33, "2026-06-04": 31,
  "2026-06-05": 48, "2026-06-06": 58, "2026-06-07": 35, "2026-06-08": 33,
  "2026-06-09": 27, "2026-06-10": 53, "2026-06-11": 39, "2026-06-12": 24,
  "2026-06-13": 36, "2026-06-14": 47, "2026-06-15": 37, "2026-06-16": 0,
  "2026-06-17": 37, "2026-06-18": 32,
};

async function seedJuneIfNeeded() {
  const done = await STORE.get("bulk-seed-2026-06-v2-done");
  if (done) return;
  const existing = await getMonthReports(2026, 6);
  const merged = { ...existing };
  for (const [dateStr, sales] of Object.entries(BULK_SALES)) {
    merged[dateStr] = { ...(merged[dateStr] || {}), sales };
  }
  for (const [dateStr, [qty, amount]] of Object.entries(BULK_BEANS)) {
    merged[dateStr] = { ...(merged[dateStr] || {}), bean_qty: qty, bean_amount: amount };
  }
  for (const [dateStr, count] of Object.entries(BULK_DRINKS)) {
    merged[dateStr] = { ...(merged[dateStr] || {}), drink_count: count };
  }
  await setMonthReports(2026, 6, merged);
  await STORE.set("bulk-seed-2026-06-v2-done", true);
}

// ─── Utilities ─────────────────────────────────────────────────────
const DAYS_JA = ["日","月","火","水","木","金","土"];
const fmt = (n) => n == null || n === "" ? "" : Number(n).toLocaleString();
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
const toDateStr = (y, m, d) => `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;

// ─── Dashboard ─────────────────────────────────────────────────────
function Dashboard({ navigate }) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [config, setConfig] = useState(null);
  const [reports, setReports] = useState({});
  const [loading, setLoading] = useState(true);
  const [warn, setWarn] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setWarn(false);
    try {
      if (typeof window.storage === "undefined") {
        setWarn(true);
        setConfig(null);
        setReports({});
        return;
      }
      if (year === 2026 && month === 6) {
        await seedJuneIfNeeded();
      }
      const [cfg, reps] = await Promise.all([
        STORE.get(`config-${year}-${month}`),
        getMonthReports(year, month),
      ]);
      setConfig(cfg);
      setReports(reps);
    } catch {
      setWarn(true);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { load(); }, [load]);

  const days = daysInMonth(year, month);
  const todayStr = toDateStr(today.getFullYear(), today.getMonth()+1, today.getDate());

  const rows = useMemo(() => {
    let cumSales = 0, cumBudget = 0;
    return Array.from({length: days}, (_, i) => {
      const d = i + 1;
      const dateStr = toDateStr(year, month, d);
      const dow = new Date(dateStr).getDay();
      const isHol = dow === 0 || dow === 6;
      const rep = reports[dateStr] || {};
      const budget = rep.budget != null && rep.budget !== "" ? rep.budget
        : (isHol ? config?.holiday_budget : config?.weekday_budget) || 0;
      const sales = rep.sales || 0;
      const isFuture = dateStr > todayStr;
      if (!isFuture) { cumSales += sales; cumBudget += budget; }
      const dayRate = budget > 0 ? Math.round(sales / budget * 100) : null;
      const cumRate = cumBudget > 0 ? (cumSales / cumBudget * 100).toFixed(1) : null;
      const diff = cumSales - cumBudget;
      return { d, dateStr, dow, isHol, rep, budget, sales, cumSales: isFuture ? null : cumSales,
        cumBudget: isFuture ? null : cumBudget, dayRate, cumRate, diff: isFuture ? null : diff, isFuture };
    });
  }, [days, year, month, reports, config, todayStr]);

  // Chart data
  const chartData = useMemo(() => {
    return rows.filter(r => !r.isFuture || r.d === 1).map(r => ({
      day: r.d,
      累計売上: r.isFuture ? null : r.cumSales,
      累計予算: r.isFuture ? null : r.cumBudget,
    }));
  }, [rows]);

  // KPI
  const kpi = useMemo(() => {
    const actual = rows.filter(r => !r.isFuture);
    const totalSales = actual.reduce((s, r) => s + r.sales, 0);
    const totalBudget = actual.reduce((s, r) => s + r.budget, 0);
    const totalBean = actual.reduce((s, r) => s + (r.rep.bean_qty || 0), 0);
    const totalBeanAmt = actual.reduce((s, r) => s + (r.rep.bean_amount || 0), 0);
    const totalDrink = actual.reduce((s, r) => s + (r.rep.drink_count || 0), 0);
    const rate = config?.target ? (totalSales / config.target * 100).toFixed(1) : null;
    return { totalSales, totalBudget, totalBean, totalBeanAmt, totalDrink, rate };
  }, [rows, config]);

  const toggleCheck = async (dateStr, key) => {
    const rep = reports[dateStr] || {};
    const updated = { ...rep, [key]: !rep[key] };
    const next = { ...reports, [dateStr]: updated };
    setReports(next); // optimistic
    await setMonthReports(year, month, next);
  };

  const prevMonth = () => { if (month === 1) { setYear(y => y-1); setMonth(12); } else setMonth(m => m-1); };
  const nextMonth = () => { if (month === 12) { setYear(y => y+1); setMonth(1); } else setMonth(m => m+1); };

  const staffKeys = [
    {k:"check_kanagawa",l:"金川"},{k:"check_yoshino",l:"芳野"},
    {k:"check_miyata",l:"宮田"},{k:"check_matsuda",l:"松田"}
  ];

  // column groups that get a divider on their LEFT edge
  const SOLID_DIVIDER = new Set([3, 5, 7, 9, 10]); // 累計(A), 累計予算(B), 豆(個), 杯数, 確認
  const DOTTED_DIVIDER = new Set([8]); // 豆金額 (dotted, between 個数 and 豆金額)
  const divider = (i) => SOLID_DIVIDER.has(i) ? "border-l border-l-gray-400"
    : DOTTED_DIVIDER.has(i) ? "border-l border-dotted border-l-gray-400" : "";

  const HEADERS = [
    {main:"日付"}, {main:"区分"}, {main:"日別売上", sub:"達成率"}, {main:"累計(A)"},
    {main:"達成率"}, {main:"累計予算(B)"}, {main:"差額"}, {main:"豆(個)"},
    {main:"豆金額"}, {main:"杯数"}, {main:"確認"}, {main:""}
  ];

  if (loading) return (
    <div className="flex-1 flex flex-col items-center justify-center text-gray-400 text-sm gap-2">
      <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin"/>
      読み込み中...
    </div>
  );

  return (
    <div className="flex-1 overflow-auto p-3">
      {warn && (
        <div className="bg-amber-50 border border-amber-200 text-amber-700 text-xs rounded-lg px-3 py-2 mb-3">
          データの保存・読み込みが利用できません。このアプリを「公開(Publish)」した後でないと、入力内容は保存されません。
        </div>
      )}

      {/* Month nav */}
      <div className="flex items-center gap-3 mb-3">
        <button onClick={prevMonth} className="p-1 rounded hover:bg-gray-100">‹</button>
        <span className="font-bold text-base">{year}年{month}月</span>
        <button onClick={nextMonth} className="p-1 rounded hover:bg-gray-100">›</button>
      </div>

      {/* Chart + budget summary */}
      <div className="bg-white rounded-xl border p-3 mb-3">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-gray-600 mb-2">月次累計チャート</p>
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={chartData} margin={{top:4,right:8,left:0,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                <XAxis dataKey="day" tick={{fontSize:9}} tickFormatter={v=>`${v}日`}/>
                <YAxis tick={{fontSize:9}} tickFormatter={v=>`${(v/10000).toFixed(0)}万`} width={38}/>
                <Tooltip formatter={(v)=>`¥${fmt(v)}`} labelFormatter={v=>`${v}日`}/>
                <Legend wrapperStyle={{fontSize:10}}/>
                {config?.target && <ReferenceLine y={config.target} stroke="#f59e0b" strokeDasharray="4 4" label={{value:"目標",fontSize:9,fill:"#f59e0b"}}/>}
                <Line type="monotone" dataKey="累計売上" stroke="#2563eb" strokeWidth={2} dot={false}/>
                <Line type="monotone" dataKey="累計予算" stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 4" dot={false}/>
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="sm:w-44 shrink-0 flex sm:flex-col gap-3 sm:gap-3 sm:border-l sm:pl-4 sm:justify-center">
            <div>
              <p className="text-[11px] text-gray-400">目標売上</p>
              <p className="text-lg font-bold text-blue-700">¥{fmt(config?.target) || "—"}</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">平日予算</p>
              <p className="text-lg font-bold text-gray-700">¥{fmt(config?.weekday_budget) || "—"}</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">休日予算</p>
              <p className="text-lg font-bold text-red-500">¥{fmt(config?.holiday_budget) || "—"}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border overflow-x-auto mb-3">
        <table className="w-full" style={{fontSize:12}}>
          <thead>
            <tr className="border-b-2 border-b-gray-300 bg-gray-50">
              {HEADERS.map(({main, sub}, i) => (
                <th key={i} className={`px-1.5 py-1.5 text-center font-medium text-gray-400 whitespace-nowrap ${divider(i)}`}>
                  <div>{main}</div>
                  {sub && <div className="text-[9px] font-normal text-gray-300">{sub}</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const isToday = row.dateStr === todayStr;
              const rowCls = `border-b ${row.isFuture ? "opacity-30" : ""} ${isToday ? "bg-blue-50" : ""}`;
              const dowStr = DAYS_JA[row.dow];
              const isWknd = row.isHol;
              return (
                <tr key={row.dateStr} className={rowCls}>
                  <td className="px-1.5 py-1 text-center whitespace-nowrap">
                    <span className={isWknd ? "text-red-500 font-medium" : ""}>
                      {String(row.d).padStart(2,"0")}/{dowStr}
                    </span>
                  </td>
                  <td className="px-1.5 py-1 text-center">
                    <span className={`px-1 py-0.5 rounded text-[10px] font-medium ${isWknd ? "bg-red-100 text-red-600" : "bg-gray-100 text-gray-600"}`}>
                      {isWknd ? "休" : "平"}
                    </span>
                  </td>
                  <td className="px-1.5 py-1 text-right">
                    <div>{row.sales > 0 ? `¥${fmt(row.sales)}` : "—"}</div>
                    {row.dayRate != null && <div className={`text-[10px] ${row.dayRate >= 100 ? "text-blue-500" : "text-red-400"}`}>{row.dayRate}%</div>}
                  </td>
                  <td className={`px-1.5 py-1 text-right bg-lime-50 ${divider(3)}`}>
                    <span className="font-bold text-sm">{row.cumSales != null ? `¥${fmt(row.cumSales)}` : ""}</span>
                  </td>
                  <td className="px-1.5 py-1 text-center">
                    {row.cumRate != null && <span className={`text-sm font-bold ${row.cumRate >= 100 ? "text-blue-600" : "text-red-500"}`}>{row.cumRate}%</span>}
                  </td>
                  <td className={`px-1.5 py-1 text-right bg-blue-50 ${divider(5)}`}>
                    <span className="font-bold text-sm">{row.cumBudget != null ? `¥${fmt(row.cumBudget)}` : ""}</span>
                  </td>
                  <td className="px-1.5 py-1 text-right font-medium">
                    {row.diff != null && <span className={row.diff >= 0 ? "text-blue-600" : "text-red-500"}>{row.diff >= 0 ? "+" : ""}¥{fmt(row.diff)}</span>}
                  </td>
                  <td className={`px-1.5 py-1 text-center ${divider(7)}`}>{row.rep.bean_qty ? `${row.rep.bean_qty}個` : ""}</td>
                  <td className={`px-1.5 py-1 text-right ${divider(8)}`}>{row.rep.bean_amount ? `¥${fmt(row.rep.bean_amount)}` : ""}</td>
                  <td className={`px-1.5 py-1 text-center text-[10px] whitespace-nowrap ${divider(9)}`}>{row.rep.drink_count ? `${row.rep.drink_count}杯` : ""}</td>
                  <td className={`px-1.5 py-1 ${divider(10)}`}>
                    <div className="flex gap-0.5">
                      {staffKeys.map(({k,l}) => (
                        <button key={k} onClick={() => !row.isFuture && toggleCheck(row.dateStr, k)}
                          className={`px-1 py-0.5 rounded text-[10px] font-medium transition ${row.rep[k] ? "bg-green-500 text-white" : "bg-gray-100 text-gray-500"}`}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-1.5 py-1 text-center">
                    <button onClick={() => navigate(`daily?date=${row.dateStr}`)}
                      className="px-2 py-0.5 bg-blue-600 text-white rounded text-[10px] hover:bg-blue-700 whitespace-nowrap">
                      {row.rep.sales ? "編集" : "入力"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-3 gap-2 mb-2">
        {[
          {l:"累計売上",v:`¥${fmt(kpi.totalSales)}`,c:"text-blue-700"},
          {l:"累計予算",v:`¥${fmt(kpi.totalBudget)}`,c:"text-gray-700"},
          {l:"目標達成率",v:kpi.rate!=null?`${kpi.rate}%`:"—",c:kpi.rate>=100?"text-blue-600":"text-red-500"},
          {l:"豆販売(個)",v:fmt(kpi.totalBean)||"—",c:"text-gray-700"},
          {l:"豆販売金額",v:kpi.totalBeanAmt?`¥${fmt(kpi.totalBeanAmt)}`:"—",c:"text-gray-700"},
          {l:"ドリンク杯数",v:fmt(kpi.totalDrink)||"—",c:"text-gray-700"},
        ].map(({l,v,c},i)=>(
          <div key={i} className="bg-white rounded-xl border p-2 text-center">
            <p className="text-gray-400 text-[10px]">{l}</p>
            <p className={`font-bold text-sm ${c}`}>{v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Daily Report (edit form) ───────────────────────────────────────
function DailyPage({ navigate, searchParams }) {
  const dateParam = searchParams.get("date") || toDateStr(new Date().getFullYear(), new Date().getMonth()+1, new Date().getDate());
  const [date, setDate] = useState(dateParam);
  const [form, setForm] = useState({ sales:"", drink_count:"", diary:"", good_points:"", handover:"", comment:"" });
  const [products, setProductsList] = useState([]);
  const [beanQty, setBeanQty] = useState({}); // { productId: qtyString }
  const [expanded, setExpanded] = useState({}); // { groupName: bool }
  const [legacy, setLegacy] = useState(null); // { qty, amount } when old-style data exists without breakdown
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  const dateObj = new Date(date);
  const y = dateObj.getFullYear(), m = dateObj.getMonth() + 1;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reps, prods] = await Promise.all([getMonthReports(y, m), getProducts()]);
      setProductsList(prods);
      const r = reps[date];
      if (r) {
        setForm({ sales:r.sales||"", drink_count:r.drink_count||"",
          diary:r.diary||"", good_points:r.good_points||"", handover:r.handover||"", comment:r.comment||"" });
        if (r.bean_sales && r.bean_sales.length > 0) {
          const map = {};
          r.bean_sales.forEach(b => { map[b.product_id] = String(b.qty); });
          setBeanQty(map);
          setLegacy(null);
        } else {
          setBeanQty({});
          setLegacy(r.bean_qty ? { qty: r.bean_qty, amount: r.bean_amount } : null);
        }
      } else {
        setForm({ sales:"", drink_count:"", diary:"", good_points:"", handover:"", comment:"" });
        setBeanQty({});
        setLegacy(null);
      }
    } finally {
      setSaved(false);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const moveDate = (delta) => {
    const d = new Date(date);
    d.setDate(d.getDate() + delta);
    setDate(toDateStr(d.getFullYear(), d.getMonth()+1, d.getDate()));
  };

  const grouped = useMemo(() => {
    const map = {};
    for (const p of products) {
      if (!map[p.name]) map[p.name] = [];
      map[p.name].push(p);
    }
    Object.values(map).forEach(arr => arr.sort((a,b) => (a.grams||0) - (b.grams||0)));
    return map;
  }, [products]);
  const toggleExpand = (name) => setExpanded(e => ({...e, [name]: !e[name]}));

  const beanEntries = useMemo(() => products
    .map(p => ({ p, qty: Number(beanQty[p.id]) || 0 }))
    .filter(x => x.qty > 0)
    .map(x => ({ product_id: x.p.id, name: `${x.p.name} ${x.p.grams}g`, price: x.p.price, qty: x.qty, amount: x.p.price * x.qty })),
    [products, beanQty]);
  const beanTotalQty = beanEntries.reduce((s,b)=>s+b.qty, 0);
  const beanTotalAmount = beanEntries.reduce((s,b)=>s+b.amount, 0);

  const save = async () => {
    const reps = await getMonthReports(y, m);
    const existing = reps[date] || {};
    const updatedEntry = { ...existing,
      ...Object.fromEntries(Object.entries(form).map(([k,v]) => [k, ["sales","drink_count"].includes(k) ? (v===""?null:Number(v)) : v])),
      bean_sales: beanEntries,
      bean_qty: beanTotalQty,
      bean_amount: beanTotalAmount,
    };
    const next = { ...reps, [date]: updatedEntry };
    await setMonthReports(y, m, next);
    setLegacy(null);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const set = (k, v) => setForm(f => ({...f, [k]: v}));
  const dow = DAYS_JA[dateObj.getDay()];
  const isHol = dateObj.getDay()===0||dateObj.getDay()===6;

  return (
    <div className="flex-1 overflow-auto p-3">
      {/* Date nav */}
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => moveDate(-1)} className="p-1.5 rounded-lg border hover:bg-gray-50">‹</button>
        <div className="flex-1 text-center">
          <span className="font-bold text-base">{date}</span>
          <span className={`ml-2 text-sm ${isHol ? "text-red-500" : "text-gray-500"}`}>({dow})</span>
          <span className={`ml-2 text-xs px-2 py-0.5 rounded ${isHol ? "bg-red-100 text-red-600" : "bg-gray-100 text-gray-600"}`}>{isHol?"休日":"平日"}</span>
        </div>
        <button onClick={() => moveDate(1)} className="p-1.5 rounded-lg border hover:bg-gray-50">›</button>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 text-sm py-10">読み込み中...</div>
      ) : (
        <>
          {/* Numeric inputs */}
          <div className="bg-white rounded-xl border p-3 mb-3">
            <p className="text-xs font-semibold text-gray-600 mb-2">売上データ</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                {k:"sales",l:"売上 (¥)"},{k:"drink_count",l:"ドリンク杯数"},
              ].map(({k,l}) => (
                <div key={k}>
                  <label className="text-xs text-gray-500 block mb-0.5">{l}</label>
                  <input type="number" value={form[k]} onChange={e=>set(k,e.target.value)}
                    className="w-full border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"/>
                </div>
              ))}
            </div>
          </div>

          {/* Bean sales (grouped by product type, accordion) */}
          <div className="bg-white rounded-xl border p-3 mb-3">
            <p className="text-xs font-semibold text-gray-600 mb-2">豆販売(種類ごとに開いて個数を入力)</p>
            {products.length === 0 ? (
              <p className="text-xs text-gray-400">商品が登録されていません。管理画面の「豆商品登録」から登録してください。</p>
            ) : (
              <div className="space-y-2">
                {Object.entries(grouped).map(([name, variants]) => {
                  const groupQty = variants.reduce((s,p) => s + (Number(beanQty[p.id]) || 0), 0);
                  const groupAmount = variants.reduce((s,p) => s + (Number(beanQty[p.id]) || 0) * p.price, 0);
                  const isOpen = !!expanded[name];
                  return (
                    <div key={name} className="border rounded-lg overflow-hidden">
                      <button type="button" onClick={() => toggleExpand(name)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 hover:bg-gray-100 text-sm">
                        <span className="font-medium flex items-center gap-1.5">
                          <span className={`inline-block transition-transform text-gray-400 ${isOpen ? "rotate-90" : ""}`}>▶</span>
                          {name}
                        </span>
                        <span className={`text-xs font-semibold ${groupAmount > 0 ? "text-blue-600" : "text-gray-400"}`}>
                          {groupQty}個 / ¥{fmt(groupAmount)}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="px-3 py-2 space-y-1.5 bg-white">
                          {variants.map(p => (
                            <div key={p.id} className="flex items-center gap-2">
                              <span className="flex-1 text-xs text-gray-600">{p.grams}g <span className="text-gray-400">(¥{fmt(p.price)})</span></span>
                              <input type="number" min="0" value={beanQty[p.id] || ""} placeholder="0"
                                onChange={e => setBeanQty(b => ({...b, [p.id]: e.target.value}))}
                                className="w-16 border rounded px-1.5 py-1 text-xs text-right focus:outline-none focus:ring-2 focus:ring-blue-300"/>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="text-right text-sm font-bold pt-2 border-t">
                  合計: {beanTotalQty}個 / ¥{fmt(beanTotalAmount)}
                </div>
              </div>
            )}
            {legacy && (
              <p className="text-[10px] text-amber-600 mt-2">
                ※ 以前の入力データ: {legacy.qty}個 / ¥{fmt(legacy.amount)}(商品登録前のデータ。保存すると上記の選択内容で上書きされます)
              </p>
            )}
          </div>

          {/* Text inputs */}
          <div className="bg-white rounded-xl border p-3 mb-3 space-y-3">
            <p className="text-xs font-semibold text-gray-600">日報</p>
            {[
              {k:"diary",l:"☀️ 一日の様子",rows:4},
              {k:"good_points",l:"🔄 振り返り",rows:3},
              {k:"handover",l:"📋 引き継ぎ",rows:3},
              {k:"comment",l:"💬 備考",rows:2},
            ].map(({k,l,rows}) => (
              <div key={k}>
                <label className="text-xs text-gray-500 block mb-0.5">{l}</label>
                <textarea rows={rows} value={form[k]} onChange={e=>set(k,e.target.value)}
                  className="w-full border rounded px-2 py-1.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-300"/>
              </div>
            ))}
          </div>

          {/* Save */}
          <div className="flex gap-2">
            <button onClick={() => navigate("")} className="flex-1 border rounded-xl py-2.5 text-sm hover:bg-gray-50">← 戻る</button>
            <button onClick={save} className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700">
              {saved ? "✓ 保存しました" : "保存する"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Daily Report (read-only view) ──────────────────────────────────
function DailyViewPage({ navigate, searchParams }) {
  const dateParam = searchParams.get("date") || toDateStr(new Date().getFullYear(), new Date().getMonth()+1, new Date().getDate());
  const [date, setDate] = useState(dateParam);
  const [rep, setRep] = useState(null);
  const [loading, setLoading] = useState(true);

  const dateObj = new Date(date);
  const y = dateObj.getFullYear(), m = dateObj.getMonth() + 1;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const reps = await getMonthReports(y, m);
      setRep(reps[date] || null);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const moveDate = (delta) => {
    const d = new Date(date);
    d.setDate(d.getDate() + delta);
    setDate(toDateStr(d.getFullYear(), d.getMonth()+1, d.getDate()));
  };

  const dow = DAYS_JA[dateObj.getDay()];
  const isHol = dateObj.getDay()===0||dateObj.getDay()===6;

  const diaryFields = [
    {k:"diary",l:"☀️ 一日の様子"},
    {k:"good_points",l:"🔄 振り返り"},
    {k:"handover",l:"📋 引き継ぎ"},
    {k:"comment",l:"💬 備考"},
  ];

  return (
    <div className="flex-1 overflow-auto p-3">
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => moveDate(-1)} className="p-1.5 rounded-lg border hover:bg-gray-50">‹</button>
        <div className="flex-1 text-center">
          <span className="font-bold text-base">{date}</span>
          <span className={`ml-2 text-sm ${isHol ? "text-red-500" : "text-gray-500"}`}>({dow})</span>
        </div>
        <button onClick={() => moveDate(1)} className="p-1.5 rounded-lg border hover:bg-gray-50">›</button>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 text-sm py-10">読み込み中...</div>
      ) : !rep ? (
        <div className="bg-white rounded-xl border p-6 text-center text-gray-400 text-sm">
          この日の日報はまだ入力されていません。
          <div className="mt-3">
            <button onClick={() => navigate(`daily?date=${date}`)} className="bg-blue-600 text-white rounded-lg px-4 py-2 text-sm hover:bg-blue-700">日報を入力する</button>
          </div>
        </div>
      ) : (
        <>
          {/* sales summary */}
          <div className="grid grid-cols-3 gap-2 mb-3">
            <div className="bg-white rounded-xl border p-2 text-center">
              <p className="text-gray-400 text-[10px]">売上</p>
              <p className="font-bold text-sm text-blue-700">{rep.sales ? `¥${fmt(rep.sales)}` : "—"}</p>
            </div>
            <div className="bg-white rounded-xl border p-2 text-center">
              <p className="text-gray-400 text-[10px]">豆販売</p>
              <p className="font-bold text-sm text-gray-700">{rep.bean_qty ? `${rep.bean_qty}個 / ¥${fmt(rep.bean_amount)}` : "—"}</p>
            </div>
            <div className="bg-white rounded-xl border p-2 text-center">
              <p className="text-gray-400 text-[10px]">ドリンク</p>
              <p className="font-bold text-sm text-gray-700">{rep.drink_count ? `${rep.drink_count}杯` : "—"}</p>
            </div>
          </div>

          {/* bean breakdown */}
          {rep.bean_sales && rep.bean_sales.length > 0 && (
            <div className="bg-white rounded-xl border p-3 mb-3">
              <p className="text-xs font-semibold text-gray-600 mb-2">売れた豆の内訳</p>
              <div className="divide-y">
                {rep.bean_sales.map((b, i) => (
                  <div key={i} className="flex justify-between py-1.5 text-sm">
                    <span>{b.name} × {b.qty}個</span>
                    <span className="text-gray-600">¥{fmt(b.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* diary fields */}
          {diaryFields.map(({k,l}) => rep[k] ? (
            <div key={k} className="bg-white rounded-xl border p-3 mb-3">
              <p className="text-xs font-semibold text-gray-600 mb-1.5">{l}</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{rep[k]}</p>
            </div>
          ) : null)}

          {diaryFields.every(({k}) => !rep[k]) && (
            <div className="bg-white rounded-xl border p-4 mb-3 text-center text-gray-400 text-sm">
              日報のテキストはまだ入力されていません。
            </div>
          )}

          <div className="flex gap-2">
            <button onClick={() => navigate("")} className="flex-1 border rounded-xl py-2.5 text-sm hover:bg-gray-50">← ダッシュボードへ戻る</button>
            <button onClick={() => navigate(`daily?date=${date}`)} className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700">編集する</button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Admin: budget settings tab ─────────────────────────────────────
function BudgetSettings() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()+1);
  const [form, setForm] = useState({ target:"", weekday_budget:"", holiday_budget:"" });
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await STORE.get(`config-${year}-${month}`);
      if (r) setForm({ target:r.target||"", weekday_budget:r.weekday_budget||"", holiday_budget:r.holiday_budget||"" });
      else setForm({ target:"", weekday_budget:"", holiday_budget:"" });
    } finally {
      setSaved(false);
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    await STORE.set(`config-${year}-${month}`, { year, month,
      target: Number(form.target), weekday_budget: Number(form.weekday_budget), holiday_budget: Number(form.holiday_budget) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  return (
    <div className="bg-white rounded-xl border p-4 space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-gray-500 block mb-0.5">年</label>
          <input type="number" value={year} onChange={e=>setYear(Number(e.target.value))}
            className="w-full border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"/>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-0.5">月</label>
          <select value={month} onChange={e=>setMonth(Number(e.target.value))}
            className="w-full border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
            {Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{i+1}月</option>)}
          </select>
        </div>
      </div>
      {loading ? (
        <div className="text-center text-gray-400 text-sm py-4">読み込み中...</div>
      ) : [
        {k:"target",l:"月次目標 (¥)"},
        {k:"weekday_budget",l:"平日予算 (¥)"},
        {k:"holiday_budget",l:"休日予算 (¥)"},
      ].map(({k,l})=>(
        <div key={k}>
          <label className="text-xs text-gray-500 block mb-0.5">{l}</label>
          <input type="number" value={form[k]} onChange={e=>set(k,e.target.value)}
            className="w-full border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"/>
        </div>
      ))}
      <button onClick={save} className="w-full bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700">
        {saved ? "✓ 保存しました" : "保存する"}
      </button>
    </div>
  );
}

// ─── Admin: bean product registration tab ───────────────────────────
function BeanRegistration() {
  const [products, setProductsState] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [grams, setGrams] = useState("");
  const [price, setPrice] = useState("");
  const [saved, setSaved] = useState(false);
  const [expanded, setExpanded] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    const list = await getProducts();
    setProductsState(list);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const grouped = useMemo(() => {
    const map = {};
    for (const p of products) {
      if (!map[p.name]) map[p.name] = [];
      map[p.name].push(p);
    }
    Object.values(map).forEach(arr => arr.sort((a,b) => (a.grams||0) - (b.grams||0)));
    return map;
  }, [products]);
  const toggleExpand = (n) => setExpanded(e => ({...e, [n]: !e[n]}));

  const addProduct = async () => {
    if (!name.trim() || grams === "" || price === "") return;
    const next = [...products, { id: `p${Date.now()}${Math.floor(Math.random()*1000)}`, name: name.trim(), grams: Number(grams), price: Number(price) }];
    setProductsState(next);
    await setProducts(next);
    setExpanded(e => ({...e, [name.trim()]: true}));
    setName(""); setGrams(""); setPrice("");
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const removeProduct = async (id) => {
    const next = products.filter(p => p.id !== id);
    setProductsState(next);
    await setProducts(next);
  };

  return (
    <div className="bg-white rounded-xl border p-4">
      <p className="text-xs font-semibold text-gray-600 mb-3">豆商品の登録(種類名 + グラム数 + 単価)</p>
      <div className="flex flex-wrap gap-2 mb-4">
        <input placeholder="種類名(例: エチオピア)" value={name} onChange={e=>setName(e.target.value)}
          className="flex-1 min-w-[120px] border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"/>
        <input type="number" placeholder="g数" value={grams} onChange={e=>setGrams(e.target.value)}
          className="w-20 border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"/>
        <input type="number" placeholder="単価(¥)" value={price} onChange={e=>setPrice(e.target.value)}
          className="w-28 border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"/>
        <button onClick={addProduct} className="bg-blue-600 text-white rounded px-3 py-1.5 text-sm hover:bg-blue-700 whitespace-nowrap">追加</button>
      </div>
      {saved && <p className="text-green-600 text-xs mb-2">✓ 登録しました</p>}
      {loading ? (
        <p className="text-gray-400 text-sm">読み込み中...</p>
      ) : products.length === 0 ? (
        <p className="text-gray-400 text-sm">登録されている商品はありません</p>
      ) : (
        <div className="space-y-2">
          {Object.entries(grouped).map(([gName, variants]) => {
            const isOpen = !!expanded[gName];
            return (
              <div key={gName} className="border rounded-lg overflow-hidden">
                <button type="button" onClick={() => toggleExpand(gName)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 hover:bg-gray-100 text-sm">
                  <span className="font-medium flex items-center gap-1.5">
                    <span className={`inline-block transition-transform text-gray-400 ${isOpen ? "rotate-90" : ""}`}>▶</span>
                    {gName}
                  </span>
                  <span className="text-xs text-gray-400">{variants.length}種類</span>
                </button>
                {isOpen && (
                  <div className="divide-y">
                    {variants.map(p => (
                      <div key={p.id} className="flex items-center justify-between px-3 py-2 text-sm">
                        <span>{p.grams}g</span>
                        <div className="flex items-center gap-3">
                          <span className="text-gray-500">¥{fmt(p.price)}</span>
                          <button onClick={() => removeProduct(p.id)} className="text-red-500 text-xs hover:underline">削除</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Admin page (management) ────────────────────────────────────────
function AdminPage({ navigate }) {
  const [tab, setTab] = useState("budget");
  return (
    <div className="flex-1 overflow-auto p-3">
      <h2 className="font-bold text-base mb-4">管理画面</h2>
      <div className="flex gap-2 mb-4">
        <button onClick={() => setTab("budget")}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab==="budget" ? "bg-blue-600 text-white" : "bg-white border text-gray-600"}`}>
          月次予算設定
        </button>
        <button onClick={() => setTab("beans")}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab==="beans" ? "bg-blue-600 text-white" : "bg-white border text-gray-600"}`}>
          豆商品登録
        </button>
      </div>

      {tab === "budget" ? <BudgetSettings/> : <BeanRegistration/>}

      <div className="mt-4">
        <button onClick={() => navigate("")} className="border rounded-xl py-2.5 px-4 text-sm hover:bg-gray-50">← ダッシュボードへ戻る</button>
      </div>
    </div>
  );
}

// ─── App Shell ─────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState("");  // "" | "daily" | "daily-view" | "admin"
  const [searchParams, setSearchParams] = useState(new URLSearchParams());

  const navigate = useCallback((path) => {
    const [p, q] = path.split("?");
    setPage(p || "");
    setSearchParams(new URLSearchParams(q || ""));
  }, []);

  const navItems = [
    {p:"",l:"📊",t:"ダッシュボード"},
    {p:"daily-view",l:"📝",t:"日報"},
    {p:"admin",l:"⚙️",t:"管理画面"},
  ];

  return (
    <div className="flex flex-col h-screen bg-gray-50 font-sans">
      {/* Top bar */}
      <header className="bg-blue-700 text-white px-4 py-2 flex items-center justify-between shrink-0">
        <span className="font-bold text-sm">☕ 売上管理</span>
        <div className="flex gap-3">
          {navItems.map(({p,l,t}) => (
            <button key={p} onClick={() => navigate(p)}
              className={`text-xs px-2 py-1 rounded ${page===p ? "bg-white/20" : "hover:bg-white/10"}`}>
              {l} {t}
            </button>
          ))}
        </div>
      </header>

      {/* Page */}
      {page === "" && <Dashboard navigate={navigate}/>}
      {page === "daily" && <DailyPage navigate={navigate} searchParams={searchParams}/>}
      {page === "daily-view" && <DailyViewPage navigate={navigate} searchParams={searchParams}/>}
      {page === "admin" && <AdminPage navigate={navigate}/>}
    </div>
  );
}
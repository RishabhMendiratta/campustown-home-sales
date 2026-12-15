/* Campustown Home Sales: every figure on the page is computed here from data/site_sales.csv. */
(function () {
  "use strict";

  // ---------- constants and formatting ----------
  const P_MIN = 10000, P_MAX = 5000000;
  const SQ_MAX = 10000;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const SHORT_UNI = {
    "Purdue University": "Purdue",
    "The Pennsylvania State University": "Penn State",
    "The University of Iowa": "Iowa",
    "The University of North Carolina at Chapel Hill": "UNC Chapel Hill",
    "University of California, Davis": "UC Davis",
    "University of Florida": "Florida",
    "University of Georgia": "Georgia",
    "University of Illinois Urbana-Champaign": "Illinois",
    "University of Michigan": "Michigan",
    "University of Virginia": "Virginia",
    "University of Wisconsin-Madison": "Wisconsin-Madison"
  };
  const short = u => SHORT_UNI[u] || u;

  const fmtUSD = v => v == null || !isFinite(v) ? "–" : "$" + Math.round(v).toLocaleString("en-US");
  const fmtUSDk = v => {
    if (Math.abs(v) >= 1e6) return "$" + (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "M";
    if (Math.abs(v) >= 1e3) return "$" + Math.round(v / 1e3) + "K";
    return "$" + v;
  };
  const fmtInt = v => v == null || !isFinite(v) ? "–" : Math.round(v).toLocaleString("en-US");
  const fmt1 = v => v == null || !isFinite(v) ? "–" : v.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtPct = (v, d = 1) => v == null || !isFinite(v) ? "–" : v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";
  const fmtSigned = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";
  const days = v => v == null ? "–" : fmt1(v) + (v === 1 ? " day" : " days");
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const listJoin = a => a.length <= 1 ? a.join("") : a.length === 2 ? a.join(" and ") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const hl = s => `<span class="hl">${esc(s)}</span>`;
  const hl2 = s => `<span class="hl2">${esc(s)}</span>`;
  const ordinal = n => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

  function median(arr) {
    const a = [];
    for (const v of arr) if (v != null && isFinite(v)) a.push(v);
    if (!a.length) return null;
    a.sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  const mean = arr => arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null;
  function groupBy(rows, keyFn) {
    const m = new Map();
    for (const r of rows) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return m;
  }
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  function argExtreme(items, val, max = true) {
    let best = null;
    for (const it of items) { const v = val(it); if (v == null) continue; if (best == null || (max ? v > best : v < best)) best = v; }
    return { value: best, items: items.filter(it => val(it) != null && near(val(it), best)) };
  }
  function rankMin(items, val) {   // rank 1 = highest; ties share the lowest rank
    const sorted = [...items].sort((a, b) => val(b) - val(a));
    const rank = new Map();
    sorted.forEach((it, i) => { const prev = sorted[i - 1]; rank.set(it, prev && near(val(prev), val(it)) ? rank.get(prev) : i + 1); });
    return rank;
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const $ = id => document.getElementById(id);

  // ---------- theme ----------
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  let T = {};
  function readTheme() {
    T = {
      ink: css("--ink"), muted: css("--muted"), line: css("--line"), grid: css("--grid"), card: css("--card"),
      accent: css("--accent"), accent2: css("--accent2"), quiet: css("--quiet"), base: css("--base"), base2: css("--base2"),
      tipBg: css("--tip-bg"), tipInk: css("--tip-ink")
    };
    Chart.defaults.color = T.muted;
    Chart.defaults.borderColor = T.grid;
    Chart.defaults.font.family = "Inter, system-ui, sans-serif";
    Chart.defaults.font.size = 12;
    Object.assign(Chart.defaults.plugins.tooltip, {
      backgroundColor: T.tipBg, titleColor: T.tipInk, bodyColor: T.tipInk, borderColor: T.line, borderWidth: 1,
      padding: 10, cornerRadius: 8, displayColors: false, titleFont: { weight: "600" }, boxPadding: 4
    });
  }

  // ---------- chart helpers ----------
  const charts = {};
  function drawChart(id, cfg) {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart($(id), cfg);
    return charts[id];
  }
  const titleOpts = text => ({ display: !!text, text, align: "start", color: T.ink, font: { size: 14, weight: "600", family: "Inter, system-ui, sans-serif" }, padding: { bottom: 12 } });
  const axisTitle = text => ({ display: true, text, color: T.muted, font: { size: 12, weight: "500" } });

  // Writes a label at the end of each bar (and an optional dot, for lollipops).
  const valueLabels = {
    id: "valueLabels",
    afterDatasetsDraw(chart, args, opts) {
      if (!opts || !opts.format) return;
      const { ctx } = chart, horiz = chart.options.indexAxis === "y";
      ctx.save();
      ctx.font = `${opts.weight || 500} ${opts.size || 11.5}px Inter, system-ui, sans-serif`;
      chart.data.datasets.forEach((ds, di) => {
        if (opts.datasets && !opts.datasets.includes(di)) return;
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        meta.data.forEach((el, i) => {
          const v = ds.data[i];
          if (v == null) return;
          const narrow = chart.width < 520 && opts.formatNarrow;
          const txt = narrow ? opts.formatNarrow(v, i, di) : opts.format(v, i, di);
          if (!txt) return;
          const neg = v < 0;
          if (opts.dot) {
            ctx.fillStyle = Array.isArray(ds.backgroundColor) ? ds.backgroundColor[i] : ds.backgroundColor;
            ctx.beginPath(); ctx.arc(el.x, el.y, opts.dot, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = opts.color ? opts.color(i, di) : T.ink;
          const pad = (opts.dot || 0) + 6;
          if (horiz) {
            ctx.textBaseline = "middle";
            const w = ctx.measureText(txt).width;
            const outside = neg ? el.x - pad - w >= chart.chartArea.left - 2 : el.x + pad + w <= chart.width - 2;
            if (outside || opts.dot) {
              ctx.textAlign = neg ? "right" : "left";
              ctx.fillText(txt, el.x + (neg ? -pad : pad), el.y);
            } else {
              ctx.fillStyle = T.card; ctx.textAlign = neg ? "left" : "right";
              ctx.fillText(txt, el.x + (neg ? 6 : -6), el.y);
            }
          } else {
            ctx.textBaseline = "bottom"; ctx.textAlign = "center";
            ctx.fillText(txt, el.x, el.y - 4);
          }
        });
      });
      ctx.restore();
    }
  };
  Chart.register(valueLabels);

  function boxOf(canvasId) { return $(canvasId).parentElement; }
  function sizeFor(canvasId, n, per = 28, extra = 96) { boxOf(canvasId).style.height = Math.max(240, n * per + extra) + "px"; }

  function hbar(canvasId, { labels, values, colors, title, xTitle, fmt, fmtNarrow, tip, xFmt = fmtUSDk, dot = 0, thickness, min, max, grace = "18%" }) {
    sizeFor(canvasId, labels.length);
    return drawChart(canvasId, {
      type: "bar",
      data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: dot ? 2 : 4, barPercentage: .78, categoryPercentage: .9, maxBarThickness: thickness || 22, barThickness: dot ? 3 : undefined }] },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        layout: { padding: { right: 8 } },
        plugins: {
          legend: { display: false }, title: titleOpts(title),
          tooltip: { callbacks: { title: c => tip && tip.title ? tip.title(c[0].dataIndex) : c[0].label, label: c => tip ? tip.label(c.dataIndex) : fmt(c.raw) } },
          valueLabels: { format: v => fmt(v), formatNarrow: fmtNarrow || (xFmt === fmtUSDk ? v => fmtUSDk(v) : null), dot }
        },
        scales: {
          x: { beginAtZero: true, min, max, grace, title: axisTitle(xTitle), ticks: { callback: v => xFmt(v), maxTicksLimit: 6 }, grid: { color: T.grid } },
          y: { grid: { display: false }, ticks: { color: T.ink, autoSkip: false, font: { size: 12 } } }
        }
      }
    });
  }

  // ---------- state & URL ----------
  const DEF = {
    uni: "", city: "", year: "", beds: "", pmin: "", pmax: "", smin: 0, smax: SQ_MAX, feat: "has_garage", fv: "any",
    ca: "u:University of Illinois Urbana-Champaign", cb: "u:Purdue University", sk: "price", sd: "desc",
    q7b: 3, q8a: 200000, q8b: 400000, q9c: "Champaign, IL", q9y: "2025", q10u: "University of Illinois Urbana-Champaign", q10m: 400000, q10b: 3
  };
  const NUMERIC = ["smin", "smax", "q7b", "q8a", "q8b", "q10m", "q10b"];
  const S = Object.assign({}, DEF);
  function readURL() {
    const p = new URLSearchParams(location.search);
    for (const k of Object.keys(DEF)) {
      if (!p.has(k)) continue;
      const v = p.get(k);
      S[k] = NUMERIC.includes(k) ? (v === "" || isNaN(+v) ? DEF[k] : +v) : v;
    }
  }
  const writeURL = debounce(() => {
    const p = new URLSearchParams();
    for (const k of Object.keys(DEF)) if (String(S[k]) !== String(DEF[k])) p.set(k, S[k]);
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  }, 150);

  // ---------- data ----------
  let ALL = [], VALID = [], CITIES = [], UNIS = [], YEARS = [], CITY_UNI = new Map(), CITY_POS = new Map();

  function parse(r) {
    const price = +r.sale_price;
    const sqft = r.living_area_sqft === "" ? null : +r.living_area_sqft;
    const tax = r.tax_annual_amount === "" ? null : +r.tax_annual_amount;
    return {
      city: r.city + ", " + r.state, uni: r.university,
      lat: +r.latitude, lon: +r.longitude, miles: r.miles_to_campus === "" ? null : +r.miles_to_campus,
      sd: r.sale_date || "", year: r.sale_date ? r.sale_date.slice(0, 4) : "", month: r.sale_date ? +r.sale_date.slice(5, 7) : null,
      price, beds: +r.beds, sqft, tax,
      has_garage: r.has_garage, has_basement: r.has_basement, has_fireplace: r.has_fireplace,
      dom: r.days_on_market === "" ? null : +r.days_on_market,
      valid: price >= P_MIN && price <= P_MAX
    };
  }

  // ---------- static questions (Q1–Q6) ----------
  const Q = {};
  function computeStatic() {
    const byCityV = groupBy(VALID, r => r.city), byCityA = groupBy(ALL, r => r.city);
    Q.q1 = CITIES.map(c => ({ city: c, med: median(byCityV.get(c).map(r => r.price)), n: byCityV.get(c).length })).sort((a, b) => b.med - a.med);
    Q.q2 = CITIES.map(c => {
      const ps = byCityA.get(c).map(r => r.price); const m = mean(ps), md = median(ps);
      return { city: c, mean: m, med: md, gap: (m - md) / md * 100, n: ps.length, max: Math.max(...ps) };
    }).sort((a, b) => b.gap - a.gap);
    const q3 = CITIES.map(c => ({ city: c, all: mean(byCityA.get(c).map(r => r.price)), val: mean(byCityV.get(c).map(r => r.price)) }));
    const ra = rankMin(q3, d => d.all), rv = rankMin(q3, d => d.val);
    q3.forEach(d => { d.rAll = ra.get(d); d.rVal = rv.get(d); d.move = d.rAll - d.rVal; });
    Q.q3 = q3.sort((a, b) => a.rVal - b.rVal);
    const byUni = groupBy(VALID, r => r.uni);
    Q.q4 = UNIS.map(u => {
      const rs = byUni.get(u);
      const a = median(rs.filter(r => r.year === "2024").map(r => r.price)), b = median(rs.filter(r => r.year === "2025").map(r => r.price));
      return { uni: u, m24: a, m25: b, pct: (b - a) / a * 100 };
    }).sort((x, y) => y.pct - x.pct);
    Q.q5 = UNIS.map(u => { const d = byUni.get(u).filter(r => r.dom != null).map(r => r.dom); return { uni: u, med: median(d), n: d.length }; })
      .sort((a, b) => b.med - a.med || a.uni.localeCompare(b.uni));
    Q.q6 = UNIS.map(u => {
      const rs = byUni.get(u).filter(r => r.tax != null && r.tax > 0 && r.tax < 0.1 * r.price);
      const t = rs.reduce((s, r) => s + r.tax, 0), p = rs.reduce((s, r) => s + r.price, 0);
      return { uni: u, pct: t / p * 100, tax: t, price: p, n: rs.length };
    }).sort((a, b) => b.pct - a.pct);
  }

  function renderStatic() {
    // Q1
    const top1 = argExtreme(Q.q1, d => d.med);
    const low1 = argExtreme(Q.q1, d => d.med, false);
    $("a1").innerHTML = `${listJoin(top1.items.map(d => hl(d.city)))} ${top1.items.length > 1 ? "have" : "has"} the highest median sale price, <strong>${fmtUSD(top1.value)}</strong>, across ${fmtInt(top1.items[0].n)} sales. ${esc(Q.q1[1].city)} is next at ${fmtUSD(Q.q1[1].med)}, and ${listJoin(low1.items.map(d => esc(d.city)))} is the least expensive at ${fmtUSD(low1.value)}. The chart shows every city's median.`;
    hbar("c1", {
      labels: Q.q1.map(d => d.city), values: Q.q1.map(d => d.med),
      colors: Q.q1.map(d => near(d.med, top1.value) ? T.accent : T.quiet),
      title: "Median sale price by city", xTitle: "Median sale price ($10K to $5M sales)", fmt: fmtUSD,
      tip: { label: i => [`Median: ${fmtUSD(Q.q1[i].med)}`, `Sales: ${fmtInt(Q.q1[i].n)}`] }
    });

    // Q2
    const top2 = Q.q2[0];
    const city2 = ALL.filter(r => r.city === top2.city).map(r => r.price);
    const without = city2.slice().sort((a, b) => b - a).slice(1);
    const meanWithout = mean(without);
    const over5 = city2.filter(p => p > P_MAX).length;
    $("a2").innerHTML = `Using all rows, ${hl(top2.city)} has the largest gap: its mean of <strong>${fmtUSD(top2.mean)}</strong> is <strong>${fmtPct(top2.gap)}</strong> above its median of <strong>${fmtUSD(top2.med)}</strong>. ${esc(Q.q2[1].city)} is second at ${fmtPct(Q.q2[1].gap)}. The cause is a single extreme sale: one ${esc(top2.city)} home is recorded at ${fmtUSD(top2.max)}, more than ${Math.floor(top2.max / top2.med)} times the city's median. A mean adds that sale in at full size while a median ignores it; without that one sale the mean would be ${fmtUSD(meanWithout)}, ${fmtPct((meanWithout - top2.med) / top2.med * 100)} above the median. ${esc(top2.city)} has ${over5} sales over $5,000,000 in total.`;
    sizeFor("c2", Q.q2.length, 40);
    drawChart("c2", {
      type: "bar",
      data: {
        labels: Q.q2.map(d => d.city),
        datasets: [
          { label: "Mean", data: Q.q2.map(d => d.mean), backgroundColor: Q.q2.map((d, i) => i === 0 ? T.accent : T.base), borderRadius: 3, barPercentage: .9, categoryPercentage: .8 },
          { label: "Median", data: Q.q2.map(d => d.med), backgroundColor: T.quiet, borderRadius: 3, barPercentage: .9, categoryPercentage: .8 }
        ]
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        plugins: {
          title: titleOpts("Mean and median sale price by city, all rows"),
          legend: { position: "top", align: "start", labels: { color: T.ink, boxWidth: 12, boxHeight: 12, useBorderRadius: true, borderRadius: 3, generateLabels: ch => [
            { text: "Mean", fillStyle: T.base, strokeStyle: T.base, fontColor: T.ink, datasetIndex: 0 },
            { text: "Median", fillStyle: T.quiet, strokeStyle: T.quiet, fontColor: T.ink, datasetIndex: 1 }] } },
          tooltip: { callbacks: { title: c => Q.q2[c[0].dataIndex].city, label: c => c.datasetIndex === 0 ? `Mean: ${fmtUSD(c.raw)}` : `Median: ${fmtUSD(c.raw)}`, afterBody: c => `Mean is ${fmtPct(Q.q2[c[0].dataIndex].gap)} above median` } },
          valueLabels: { datasets: [0], format: (v, i) => "+" + fmtPct(Q.q2[i].gap), color: i => i === 0 ? T.accent : T.muted, weight: 600 }
        },
        scales: {
          x: { beginAtZero: true, grace: "14%", title: axisTitle("Sale price (all rows, no price rule)"), ticks: { callback: fmtUSDk, maxTicksLimit: 6 }, grid: { color: T.grid } },
          y: { grid: { display: false }, ticks: { color: T.ink, autoSkip: false } }
        }
      }
    });
    $("a2").insertAdjacentHTML("beforeend", ` <span class="note">Labels show the gap: (mean − median) ÷ median.</span>`);

    // Q3
    const movers = Q.q3.filter(d => d.move !== 0).sort((a, b) => b.move - a.move);
    const moveTxt = movers.map(d => `${d.move > 0 ? hl2(d.city) : hl(d.city)} ${d.move > 0 ? "rises" : "falls"} ${Math.abs(d.move)} ${Math.abs(d.move) === 1 ? "place" : "places"}, from ${ordinal(d.rAll)} to ${ordinal(d.rVal)}`);
    $("a3").innerHTML = movers.length
      ? `${movers.length} cities change rank: ${moveTxt.slice(0, -1).join("; ")}${moveTxt.length > 1 ? "; and " : ""}${moveTxt[moveTxt.length - 1]}. Rising cities are shown in green and the city that falls in orange. The other ${Q.q3.length - movers.length} cities keep the same rank. ${movers.filter(d => d.move < 0).map(d => esc(d.city)).join(", ")} falls because its mean drops from ${fmtUSD(movers.find(d => d.move < 0).all)} to ${fmtUSD(movers.find(d => d.move < 0).val)} once the sales over $5,000,000 are removed, which lets the cities just below it pass.`
      : "No city changes rank.";
    const n3 = Q.q3.length;
    sizeFor("c3", n3, 30, 80);
    const slopeLabels = {
      id: "slopeLabels",
      afterDatasetsDraw(ch) {
        const { ctx } = ch; ctx.save();
        const narrow = ch.width < 520;
        ctx.font = `500 ${narrow ? 10.5 : 12}px Inter, system-ui, sans-serif`; ctx.textBaseline = "middle";
        ch.data.datasets.forEach((ds, i) => {
          const d = Q.q3[i], m = ch.getDatasetMeta(i), moved = d.move !== 0;
          ctx.fillStyle = moved ? (d.move > 0 ? T.accent2 : T.accent) : T.muted;
          ctx.font = `${moved ? 650 : 500} ${narrow ? 10.5 : 12}px Inter, system-ui, sans-serif`;
          const name = narrow ? d.city.replace(/, [A-Z]{2}$/, "") : d.city;
          ctx.textAlign = "right"; ctx.fillText(`${name}  ${d.rAll}`, m.data[0].x - 10, m.data[0].y);
          ctx.textAlign = "left"; ctx.fillText(`${d.rVal}  ${name}`, m.data[1].x + 10, m.data[1].y);
        });
        ctx.restore();
      }
    };
    drawChart("c3", {
      type: "line",
      data: {
        labels: ["All rows", "$10K to $5M only"],
        datasets: Q.q3.map(d => {
          const c = d.move === 0 ? T.quiet : d.move > 0 ? T.accent2 : T.accent;
          return { label: d.city, data: [d.rAll, d.rVal], borderColor: c, backgroundColor: c, borderWidth: d.move ? 3 : 1.5, pointRadius: d.move ? 5 : 3, pointHoverRadius: 7, order: d.move ? 0 : 1 };
        })
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        layout: { padding: { left: 0, right: 0, top: 4 } },
        interaction: { mode: "nearest", intersect: true },
        plugins: {
          legend: { display: false }, title: titleOpts("Rank by mean sale price (1 = highest)"),
          tooltip: { callbacks: { title: c => Q.q3[c[0].datasetIndex].city, label: c => {
            const d = Q.q3[c.datasetIndex];
            return c.dataIndex === 0 ? `All rows: rank ${d.rAll}, mean ${fmtUSD(d.all)}` : `$10K to $5M: rank ${d.rVal}, mean ${fmtUSD(d.val)}`;
          } } }
        },
        scales: {
          x: { offset: false, grid: { display: false }, ticks: { color: T.ink, font: { weight: "600" } }, afterFit: s => { s.paddingLeft = 0; } },
          y: { reverse: true, min: 0.5, max: n3 + 0.5, display: false }
        }
      },
      plugins: [slopeLabels, { id: "slopePad", beforeLayout(ch) { const w = ch.width < 520 ? 118 : 178; ch.options.layout.padding.left = w; ch.options.layout.padding.right = w; } }]
    });

    // Q4
    const up = argExtreme(Q.q4, d => d.pct), down = Q.q4.filter(d => d.pct < 0).sort((a, b) => a.pct - b.pct);
    $("a4").innerHTML = `${listJoin(up.items.map(d => hl(d.uni)))} had the largest increase: its median rose <strong>${fmtSigned(up.value)}</strong>, from ${fmtUSD(up.items[0].m24)} in 2024 to ${fmtUSD(up.items[0].m25)} in 2025. ` +
      (down.length ? `${down.length === 1 ? "One campus area" : down.length + " campus areas"} had a decrease: ${listJoin(down.map(d => `${hl2(d.uni)} (<strong>${fmtSigned(d.pct)}</strong>, ${fmtUSD(d.m24)} to ${fmtUSD(d.m25)})`))}. ` : "No campus area had a decrease. ") +
      `Every other campus area rose by between ${fmtSigned(Math.min(...Q.q4.filter(d => d.pct > 0 && !up.items.includes(d)).map(d => d.pct)))} and ${fmtSigned(Math.max(...Q.q4.filter(d => d.pct > 0 && !up.items.includes(d)).map(d => d.pct)))}.`;
    hbar("c4", {
      labels: Q.q4.map(d => short(d.uni)), values: Q.q4.map(d => d.pct),
      colors: Q.q4.map(d => up.items.includes(d) ? T.accent : d.pct < 0 ? T.accent2 : T.quiet),
      title: "Change in median sale price, 2024 to 2025", xTitle: "Percent change in median sale price", fmt: v => fmtSigned(v), xFmt: v => fmtSigned(v, 0), grace: "22%",
      tip: { title: i => Q.q4[i].uni, label: i => [`2024 median: ${fmtUSD(Q.q4[i].m24)}`, `2025 median: ${fmtUSD(Q.q4[i].m25)}`, `Change: ${fmtSigned(Q.q4[i].pct)}`] }
    });
    charts.c4.options.scales.x.beginAtZero = false;
    charts.c4.options.scales.x.min = Math.floor(Math.min(...Q.q4.map(d => d.pct)) - 2.5);
    charts.c4.update("none");

    // Q5
    const slow = argExtreme(Q.q5, d => d.med), fast = argExtreme(Q.q5, d => d.med, false);
    $("a5").innerHTML = `${listJoin(slow.items.map(d => hl(d.uni)))} ${slow.items.length > 1 ? "are" : "is"} the slowest, with a median of <strong>${days(slow.value)}</strong> from listing to contract. ` +
      `The fastest ${fast.items.length > 1 ? `is a ${fast.items.length}-way tie between ${listJoin(fast.items.map(d => hl2(d.uni)))}, all` : `is ${hl2(fast.items[0].uni)},`} at <strong>${days(fast.value)}</strong>. ` +
      `Days on market is contract date minus list date, using only the ${fmtInt(Q.q5.reduce((s, d) => s + d.n, 0))} valid-price sales that have both dates.`;
    hbar("c5", {
      labels: Q.q5.map(d => short(d.uni)), values: Q.q5.map(d => d.med), dot: 7,
      colors: Q.q5.map(d => near(d.med, slow.value) ? T.accent : near(d.med, fast.value) ? T.accent2 : T.quiet),
      title: "Median days on market by campus area", xTitle: "Median days from listing to contract", fmt: v => fmt1(v), xFmt: v => v,
      tip: { title: i => Q.q5[i].uni, label: i => [`Median: ${days(Q.q5[i].med)}`, `Sales with both dates: ${fmtInt(Q.q5[i].n)}`] }
    });

    // Q6
    const hi6 = argExtreme(Q.q6, d => d.pct), lo6 = argExtreme(Q.q6, d => d.pct, false);
    $("a6").innerHTML = `${listJoin(hi6.items.map(d => hl(d.uni)))} has the highest tax burden: annual property tax adds up to <strong>${fmtPct(hi6.value, 2)}</strong> of total sale price. ${listJoin(lo6.items.map(d => hl2(d.uni)))} has the lowest at <strong>${fmtPct(lo6.value, 2)}</strong>, so a home at the same price carries about ${(hi6.value / lo6.value).toFixed(1)} times the yearly tax bill near ${esc(short(hi6.items[0].uni))} as near ${esc(short(lo6.items[0].uni))}. Uses valid-price sales whose tax is above $0 and below 10% of the sale price (${fmtInt(Q.q6.reduce((s, d) => s + d.n, 0))} sales).`;
    hbar("c6", {
      labels: Q.q6.map(d => short(d.uni)), values: Q.q6.map(d => d.pct),
      colors: Q.q6.map(d => near(d.pct, hi6.value) ? T.accent : near(d.pct, lo6.value) ? T.accent2 : T.quiet),
      title: "Total annual property tax as a percent of total sale price", xTitle: "Total tax ÷ total sale price", fmt: v => fmtPct(v, 2), xFmt: v => fmtPct(v, 1),
      tip: { title: i => Q.q6[i].uni, label: i => [`Tax burden: ${fmtPct(Q.q6[i].pct, 2)}`, `Total tax: ${fmtUSD(Q.q6[i].tax)}`, `Total sale price: ${fmtUSD(Q.q6[i].price)}`, `Sales used: ${fmtInt(Q.q6[i].n)}`] }
    });
  }

  // ---------- Q7–Q10 ----------
  function showEmpty(id, canvasId, msg) {
    const e = $(id); e.textContent = msg; e.hidden = !msg; boxOf(canvasId).hidden = !!msg;
  }

  function renderQ7() {
    const b = Math.round(S.q7b);
    const rows = VALID.filter(r => r.beds === b);
    const g = groupBy(rows, r => r.city);
    const data = [...g].map(([c, rs]) => ({ city: c, med: median(rs.map(r => r.price)), n: rs.length })).sort((a, b2) => a.med - b2.med);
    const none = CITIES.filter(c => !g.has(c));
    if (!data.length) {
      $("a7").innerHTML = `No valid-price sales have exactly ${fmtInt(b)} bedrooms. Try a number from 1 to 6.`;
      showEmpty("e7", "c7", "No sales match this bedroom count."); return;
    }
    showEmpty("e7", "c7", "");
    const low = argExtreme(data, d => d.med, false);
    const thin = data.filter(d => d.n < 5);
    $("a7").innerHTML = `For homes with exactly <strong>${fmtInt(b)}</strong> ${b === 1 ? "bedroom" : "bedrooms"}, ${listJoin(low.items.map(d => hl(d.city)))} ${low.items.length > 1 ? "tie for" : "has"} the lowest median sale price, <strong>${fmtUSD(low.value)}</strong> (${listJoin(low.items.map(d => fmtInt(d.n) + " sales"))}). ` +
      `${data.length} of 18 cities have sales at this size.` + (none.length ? ` No sales: ${esc(listJoin(none))}.` : "") +
      (thin.length ? ` <span class="note">Cities with fewer than 5 sales are marked with an asterisk, as their medians are less reliable.</span>` : "");
    hbar("c7", {
      labels: data.map(d => d.city + (d.n < 5 ? " *" : "")), values: data.map(d => d.med),
      colors: data.map(d => near(d.med, low.value) ? T.accent : T.quiet),
      title: `Median sale price by city, ${b}-bedroom homes`, xTitle: "Median sale price", fmt: (v, i) => fmtUSD(v), grace: "40%",
      tip: { title: i => data[i].city, label: i => [`Median: ${fmtUSD(data[i].med)}`, `Sales: ${fmtInt(data[i].n)}`] }
    });
    charts.c7.options.plugins.valueLabels.format = (v, i) => `${fmtUSD(v)}  ·  ${fmtInt(data[i].n)} sales`;
    charts.c7.options.plugins.valueLabels.formatNarrow = (v, i) => `${fmtUSDk(v)} · ${fmtInt(data[i].n)}`;
    charts.c7.update("none");
  }

  function renderQ8() {
    const lo = Math.max(P_MIN, isFinite(S.q8a) ? S.q8a : P_MIN), hi = Math.min(P_MAX, isFinite(S.q8b) ? S.q8b : P_MAX);
    const scopeNote = (S.q8a < P_MIN || S.q8b > P_MAX) ? ` <span class="note">The price rule still applies, so the range used is ${fmtUSD(lo)} to ${fmtUSD(hi)}.</span>` : "";
    if (lo > hi) {
      $("a8").innerHTML = "The minimum price is above the maximum. Swap them or widen the range.";
      showEmpty("e8", "c8", "No sales fall in this price range."); return;
    }
    const rows = VALID.filter(r => r.price >= lo && r.price <= hi && r.dom != null);
    const g = groupBy(rows, r => r.city);
    const data = [...g].map(([c, rs]) => ({ city: c, med: median(rs.map(r => r.dom)), n: rs.length })).sort((a, b) => a.med - b.med || b.n - a.n);
    if (!data.length) {
      $("a8").innerHTML = `No sales from ${fmtUSD(lo)} to ${fmtUSD(hi)} have both a list date and a contract date.` + scopeNote;
      showEmpty("e8", "c8", "No sales fall in this price range."); return;
    }
    showEmpty("e8", "c8", "");
    const fast = argExtreme(data, d => d.med, false);
    const none = CITIES.filter(c => !g.has(c));
    $("a8").innerHTML = `For sales from <strong>${fmtUSD(lo)}</strong> to <strong>${fmtUSD(hi)}</strong>, ${listJoin(fast.items.map(d => hl(d.city)))} ${fast.items.length > 1 ? "tie for" : "has"} the shortest median time on market: <strong>${days(fast.value)}</strong> (${listJoin(fast.items.map(d => fmtInt(d.n) + " sales"))}). ` +
      `Uses ${fmtInt(rows.length)} sales with both a list and a contract date.` + (none.length ? ` No sales in range: ${esc(listJoin(none))}.` : "") + scopeNote +
      (data.some(d => d.n < 5) ? ` <span class="note">Cities with fewer than 5 sales are marked with an asterisk, as their medians are less reliable.</span>` : "");
    hbar("c8", {
      labels: data.map(d => d.city + (d.n < 5 ? " *" : "")), values: data.map(d => d.med),
      colors: data.map(d => near(d.med, fast.value) ? T.accent : T.quiet),
      title: `Median days on market by city, ${fmtUSD(lo)} to ${fmtUSD(hi)}`, xTitle: "Median days from listing to contract", fmt: v => fmt1(v), xFmt: v => v, grace: "45%",
      tip: { title: i => data[i].city, label: i => [`Median: ${days(data[i].med)}`, `Sales used: ${fmtInt(data[i].n)}`] }
    });
    charts.c8.options.plugins.valueLabels.format = (v, i) => `${fmt1(v)} days  ·  ${fmtInt(data[i].n)} sales`;
    charts.c8.options.plugins.valueLabels.formatNarrow = (v, i) => `${fmt1(v)} d · ${fmtInt(data[i].n)}`;
    charts.c8.update("none");
  }

  function renderQ9() {
    const rows = ALL.filter(r => r.city === S.q9c && r.year === S.q9y && r.month);
    const counts = Array(12).fill(0); rows.forEach(r => counts[r.month - 1]++);
    const mx = Math.max(...counts);
    const top = counts.map((c, i) => c === mx ? i : -1).filter(i => i >= 0);
    $("a9").innerHTML = rows.length
      ? `${esc(S.q9c)} recorded <strong>${fmtInt(rows.length)}</strong> sales in ${esc(S.q9y)}. ${listJoin(top.map(i => hl(MONTHS_LONG[i])))} had the most, with <strong>${fmtInt(mx)}</strong> sales${top.length > 1 ? " each" : ""}.` +
        (S.q9y === "2026" ? ` <span class="note">The data was collected in March 2026, so 2026 covers only the first months of the year.</span>` : "") +
        ` <span class="note">Uses every row with a sale date, with no price rule.</span>`
      : `${esc(S.q9c)} has no recorded sales in ${esc(S.q9y)}.`;
    boxOf("c9").style.height = "340px";
    drawChart("c9", {
      type: "bar",
      data: { labels: MONTHS, datasets: [{ data: counts, backgroundColor: counts.map(c => c === mx && mx > 0 ? T.accent : T.quiet), borderRadius: 4, maxBarThickness: 44 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        plugins: {
          legend: { display: false }, title: titleOpts(`Sales per month, ${S.q9c}, ${S.q9y}`),
          tooltip: { callbacks: { title: c => `${MONTHS_LONG[c[0].dataIndex]} ${S.q9y}`, label: c => `${fmtInt(c.raw)} sales` } },
          valueLabels: { format: v => fmtInt(v) }
        },
        scales: {
          x: { title: axisTitle("Month of sale"), grid: { display: false }, ticks: { color: T.ink } },
          y: { beginAtZero: true, grace: "12%", title: axisTitle("Number of sales"), ticks: { precision: 0 }, grid: { color: T.grid } }
        }
      }
    });
  }

  function renderQ10() {
    const budget = Math.min(P_MAX, isFinite(S.q10m) ? S.q10m : P_MAX), mb = isFinite(S.q10b) ? S.q10b : 0;
    const rows = VALID.filter(r => r.uni === S.q10u && r.price <= budget && r.beds >= mb && r.miles != null);
    const scope = S.q10m > P_MAX ? ` <span class="note">The price rule caps the budget at $5,000,000.</span>` : "";
    if (!rows.length) {
      $("a10").innerHTML = `No valid-price sales near ${esc(S.q10u)} cost ${fmtUSD(budget)} or less with at least ${fmtInt(mb)} bedrooms.` + scope;
      showEmpty("e10", "c10", "No sales match. Raise the budget or lower the bedroom count."); return;
    }
    showEmpty("e10", "c10", "");
    const med = median(rows.map(r => r.miles));
    $("a10").innerHTML = `Near ${hl(S.q10u)}, <strong>${fmtInt(rows.length)}</strong> sales cost ${fmtUSD(budget)} or less and have at least ${fmtInt(mb)} ${mb === 1 ? "bedroom" : "bedrooms"}. Their median distance to campus is <strong>${fmt1(med)} miles</strong>.` + scope;
    const maxMi = Math.ceil(Math.max(...rows.map(r => r.miles)));
    const counts = Array(Math.max(1, maxMi)).fill(0);
    rows.forEach(r => { counts[Math.min(counts.length - 1, Math.floor(r.miles))]++; });
    const labels = counts.map((_, i) => `${i}–${i + 1}`);
    boxOf("c10").style.height = "340px";
    const medLine = {
      id: "medLine",
      afterDatasetsDraw(ch) {
        const x0 = ch.scales.x, { top, bottom } = ch.chartArea, ctx = ch.ctx;
        const bw = (x0.getPixelForValue(1) - x0.getPixelForValue(0));
        const x = x0.getPixelForValue(0) - bw / 2 + med * bw;
        ctx.save(); ctx.strokeStyle = T.accent; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(x, top + 18); ctx.lineTo(x, bottom); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = T.accent; ctx.font = "600 12px Inter, system-ui, sans-serif"; ctx.textBaseline = "top";
        const lbl = `Median ${fmt1(med)} mi`; const w = ctx.measureText(lbl).width;
        ctx.textAlign = x + w + 8 > ch.chartArea.right ? "right" : "left";
        ctx.fillText(lbl, x + (ctx.textAlign === "left" ? 6 : -6), top);
        ctx.restore();
      }
    };
    drawChart("c10", {
      type: "bar",
      data: { labels, datasets: [{ data: counts, backgroundColor: T.quiet, borderRadius: 2, barPercentage: 1, categoryPercentage: .96 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        plugins: {
          legend: { display: false }, title: titleOpts(`Distance to campus of matching sales (${fmtInt(rows.length)} sales)`),
          tooltip: { callbacks: { title: c => `${labels[c[0].dataIndex]} miles`, label: c => `${fmtInt(c.raw)} sales` } }
        },
        scales: {
          x: { title: axisTitle("Miles to campus (straight line), 1-mile bins"), grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } },
          y: { beginAtZero: true, grace: "14%", title: axisTitle("Number of sales"), ticks: { precision: 0 }, grid: { color: T.grid } }
        }
      },
      plugins: [medLine]
    });
  }

  // ---------- explore ----------
  function filtered({ skipPlace = false } = {}) {
    const pmin = S.pmin === "" ? P_MIN : Math.max(P_MIN, +S.pmin), pmax = S.pmax === "" ? P_MAX : Math.min(P_MAX, +S.pmax);
    const sqOn = S.smin > 0 || S.smax < SQ_MAX;
    const bedsN = S.beds === "" ? null : S.beds === "7+" ? 7 : +S.beds;
    return VALID.filter(r => {
      if (!skipPlace) {
        if (S.uni && r.uni !== S.uni) return false;
        if (S.city && r.city !== S.city) return false;
      }
      if (S.year && r.year !== S.year) return false;
      if (bedsN != null && (S.beds === "7+" ? r.beds < 7 : r.beds !== bedsN)) return false;
      if (r.price < pmin || r.price > pmax) return false;
      if (sqOn) {
        if (r.sqft == null || r.sqft <= 0 || r.sqft < S.smin) return false;
        if (S.smax < SQ_MAX && r.sqft > S.smax) return false;
      }
      if (S.fv !== "any") {
        const v = r[S.feat];
        if (S.fv === "u" ? v !== "" : v !== S.fv) return false;
      }
      return true;
    });
  }
  function summarize(rs) {
    return {
      n: rs.length, price: median(rs.map(r => r.price)), dom: median(rs.map(r => r.dom)),
      ppsf: median(rs.filter(r => r.sqft > 0).map(r => r.price / r.sqft)), miles: median(rs.map(r => r.miles))
    };
  }

  let map = null, tiles = null, markers = new Map();
  function initMap() {
    map = L.map("map", { scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: true, worldCopyJump: false });
    setTiles();
    for (const c of CITIES) {
      const pos = CITY_POS.get(c);
      const m = L.circleMarker(pos, { radius: 8, weight: 1.5 }).addTo(map);
      m.on("click", () => {
        S.city = S.city === c ? "" : c;
        if (S.city && S.uni && CITY_UNI.get(S.city) !== S.uni) S.uni = "";
        syncControls(); renderExplore(); writeURL();
      });
      m.on("keypress", e => { if (e.originalEvent.key === "Enter") m.fire("click"); });
      markers.set(c, m);
    }
    const b = L.latLngBounds(CITIES.map(c => CITY_POS.get(c)));
    map.fitBounds(b.pad(0.08));
  }
  function setTiles() {
    const dark = document.documentElement.dataset.theme === "dark";
    if (tiles) map.removeLayer(tiles);
    tiles = L.tileLayer(`https://{s}.basemaps.cartocdn.com/${dark ? "dark_all" : "light_all"}/{z}/{x}/{y}{r}.png`, {
      subdomains: "abcd", maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
    }).addTo(map);
  }
  function renderMap(rsNoPlace) {
    const g = groupBy(rsNoPlace, r => r.city);
    const maxN = Math.max(1, ...[...g.values()].map(v => v.length));
    for (const [c, m] of markers) {
      const rs = g.get(c) || [];
      const inUni = !S.uni || CITY_UNI.get(c) === S.uni;
      const sel = S.city === c;
      const active = sel || (!S.city && inUni);
      m.setRadius(rs.length ? 5 + 17 * Math.sqrt(rs.length / maxN) : 4);
      m.setStyle({
        color: sel ? T.ink : T.card, weight: sel ? 2.5 : 1.5,
        fillColor: sel ? T.accent : active ? T.base : T.quiet, fillOpacity: active ? .85 : .45
      });
      const s = summarize(rs);
      m.unbindTooltip().bindTooltip(`<strong>${esc(c)}</strong><br>${esc(short(CITY_UNI.get(c)))}<br>${fmtInt(s.n)} sales · median ${fmtUSD(s.price)}<br><em>${sel ? "Click to clear" : "Click to filter"}</em>`, { direction: "top", offset: [0, -6], className: "map-tip" });
      if (sel) m.bringToFront();
    }
  }

  function activeFilters() {
    const a = [];
    if (S.uni) a.push(["uni", short(S.uni) + " area"]);
    if (S.city) a.push(["city", S.city]);
    if (S.year) a.push(["year", "Sold in " + S.year]);
    if (S.beds) a.push(["beds", (S.beds === "7+" ? "7+" : S.beds) + (S.beds === "1" ? " bedroom" : " bedrooms")]);
    if (S.pmin !== "" || S.pmax !== "") a.push(["price", `${S.pmin !== "" ? fmtUSDk(+S.pmin) : "$10K"} to ${S.pmax !== "" ? fmtUSDk(+S.pmax) : "$5M"}`]);
    if (S.smin > 0 || S.smax < SQ_MAX) a.push(["sqft", `${fmtInt(S.smin)} to ${S.smax < SQ_MAX ? fmtInt(S.smax) : "any"} sq ft`]);
    if (S.fv !== "any") a.push(["feat", `${{ has_garage: "Garage", has_basement: "Basement", has_fireplace: "Fireplace" }[S.feat]}: ${{ "1": "Yes", "0": "No", u: "Unknown" }[S.fv]}`]);
    return a;
  }
  function clearFilter(k) {
    if (k === "price") { S.pmin = ""; S.pmax = ""; }
    else if (k === "sqft") { S.smin = 0; S.smax = SQ_MAX; }
    else if (k === "feat") { S.fv = "any"; }
    else S[k] = DEF[k];
    syncControls(); renderExplore(); writeURL();
  }
  function renderChips() {
    const a = activeFilters();
    $("f-count").hidden = !a.length; $("f-count").textContent = a.length;
    $("chips").innerHTML = a.length
      ? a.map(([k, t]) => `<button type="button" class="chip" data-k="${k}" aria-label="Remove filter: ${esc(t)}">${esc(t)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg></button>`).join("") + `<button type="button" class="chip chip-clear" data-k="all">Clear all</button>`
      : `<span class="chips-none">No filters on: showing all ${fmtInt(VALID.length)} sales from $10,000 to $5,000,000.</span>`;
  }

  let tableData = [];
  function renderExplore() {
    renderChips();
    const rs = filtered(), rsNo = filtered({ skipPlace: true });
    const s = summarize(rs);
    $("k-n").textContent = fmtInt(s.n);
    $("k-price").textContent = fmtUSD(s.price);
    $("k-dom").textContent = s.dom == null ? "–" : days(s.dom);
    $("k-ppsf").textContent = fmtUSD(s.ppsf);
    renderMap(rsNo);

    const g = groupBy(rs, r => r.city);
    tableData = [...g].map(([c, list]) => Object.assign({ city: c, uni: CITY_UNI.get(c) }, summarize(list)));
    const empty = !rs.length;
    $("ex-empty").hidden = !empty; $("ex-box").hidden = empty;
    $("tbl-empty").hidden = !empty; document.querySelector("#city-table").hidden = empty;
    if (!empty) {
      const d = [...tableData].sort((a, b) => b.price - a.price);
      const parts = [];
      if (S.city) parts.push(S.city); else if (S.uni) parts.push(short(S.uni) + " campus area");
      if (S.year) parts.push(S.year);
      $("ex-sub").textContent = `${fmtInt(rs.length)} sales${parts.length ? " · " + parts.join(" · ") : ""}. Hover a bar for the number of sales.`;
      hbar("ex-chart", {
        labels: d.map(x => x.city), values: d.map(x => x.price),
        colors: d.map(x => x.city === S.city ? T.accent : T.base),
        title: "", xTitle: "Median sale price", fmt: fmtUSD,
        tip: { label: i => [`Median: ${fmtUSD(d[i].price)}`, `Sales: ${fmtInt(d[i].n)}`, `Median days on market: ${d[i].dom == null ? "–" : fmt1(d[i].dom)}`] }
      });
    }
    renderTable();
    renderCompare(rsNo);
  }

  function renderTable() {
    const k = S.sk, asc = S.sd === "asc";
    const d = [...tableData].sort((a, b) => {
      const x = a[k], y = b[k];
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      const c = typeof x === "string" ? x.localeCompare(y) : x - y;
      return asc ? c : -c;
    });
    $("m-sort").value = k;
    $("m-dir").setAttribute("aria-label", asc ? "Sorted ascending. Switch to descending" : "Sorted descending. Switch to ascending");
    $("m-dir").dataset.dir = asc ? "asc" : "desc";
    document.querySelectorAll("#city-table th").forEach(th => {
      const on = th.dataset.k === k;
      th.setAttribute("aria-sort", on ? (asc ? "ascending" : "descending") : "none");
      th.classList.toggle("is-sorted", on);
    });
    const heads = [...document.querySelectorAll("#city-table th")].map(th => th.textContent.trim());
    document.querySelector("#city-table tbody").innerHTML = d.map(r => `<tr${r.city === S.city ? ' class="is-sel"' : ""}>
      <td data-label="${heads[0]}">${esc(r.city)}</td><td data-label="${heads[1]}">${esc(short(r.uni))}</td>
      <td data-label="${heads[2]}">${fmtInt(r.n)}</td><td data-label="${heads[3]}">${fmtUSD(r.price)}</td>
      <td data-label="${heads[4]}">${fmtUSD(r.ppsf)}</td><td data-label="${heads[5]}">${r.dom == null ? "–" : fmt1(r.dom)}</td>
      <td data-label="${heads[6]}">${fmt1(r.miles)}</td></tr>`).join("");
  }

  function placeLabel(v) { return v.startsWith("u:") ? v.slice(2) : v.slice(2); }
  function renderCompare(rsNo) {
    const pick = v => v.startsWith("u:") ? rsNo.filter(r => r.uni === v.slice(2)) : rsNo.filter(r => r.city === v.slice(2));
    const A = summarize(pick(S.ca)), B = summarize(pick(S.cb));
    const metrics = [
      ["Median sale price", "price", fmtUSD], ["Number of sales", "n", fmtInt], ["Median price per sq ft", "ppsf", fmtUSD],
      ["Median days on market", "dom", v => v == null ? "–" : fmt1(v)], ["Median miles to campus", "miles", fmt1]
    ];
    const head = `<div class="cmp-row cmp-head"><span></span><span class="cmp-a">${esc(placeLabel(S.ca))}</span><span class="cmp-b">${esc(placeLabel(S.cb))}</span></div>`;
    $("compare-out").innerHTML = head + metrics.map(([label, k, f]) => {
      const a = A[k], b = B[k], mx = Math.max(a || 0, b || 0) || 1;
      const bar = (v, cls) => `<span class="cmp-bar ${cls}" style="width:${v == null ? 0 : Math.max(2, v / mx * 100)}%"></span>`;
      return `<div class="cmp-row"><span class="cmp-label">${label}</span>
        <span class="cmp-val"><strong>${f(a)}</strong>${bar(a, "a")}</span>
        <span class="cmp-val"><strong>${f(b)}</strong>${bar(b, "b")}</span></div>`;
    }).join("") + (A.n && B.n ? `<p class="cmp-foot">${esc(placeLabel(S.ca))}'s median sale price is ${A.price >= B.price ? fmtPct((A.price - B.price) / B.price * 100) + " higher" : fmtPct((B.price - A.price) / B.price * 100) + " lower"} than ${esc(placeLabel(S.cb))}'s.</p>` : `<p class="cmp-foot">One of the places has no sales that match the filters.</p>`);
  }

  // ---------- P1 ----------
  function renderP1() {
    const lowN = ALL.filter(r => r.price < P_MIN).length, hiN = ALL.filter(r => r.price > P_MAX).length;
    const minP = Math.min(...ALL.map(r => r.price)), maxP = Math.max(...ALL.map(r => r.price));
    const mAll = mean(ALL.map(r => r.price)), mVal = mean(VALID.map(r => r.price));
    const mdAll = median(ALL.map(r => r.price)), mdVal = median(VALID.map(r => r.price));
    const g = groupBy(ALL.filter(r => r.price > P_MAX), r => r.city);
    const rows = [...g.keys()].map(c => {
      const a = ALL.filter(r => r.city === c).map(r => r.price), v = VALID.filter(r => r.city === c).map(r => r.price);
      return { city: c, over: g.get(c).length, mAll: mean(a), mVal: mean(v), mdAll: median(a), mdVal: median(v) };
    }).sort((x, y) => (y.mAll - y.mVal) / y.mVal - (x.mAll - x.mVal) / x.mVal);
    // do median ranks change?
    const medAll = CITIES.map(c => ({ c, v: median(ALL.filter(r => r.city === c).map(r => r.price)) })), medVal = CITIES.map(c => ({ c, v: median(VALID.filter(r => r.city === c).map(r => r.price)) }));
    const ra = rankMin(medAll, d => d.v), rv = rankMin(medVal, d => d.v);
    const medMoves = CITIES.filter((c, i) => ra.get(medAll[i]) !== rv.get(medVal[i]));
    const ath = Q.q3.find(d => d.move < 0), risers = Q.q3.filter(d => d.move > 0);
    const big = rows[0], cv = rows.find(r => r.over === Math.max(...rows.map(x => x.over)));

    $("p1-text").innerHTML = `
      <p>The problem I chose is number 3 in the data sheet: some prices are impossible. The lowest sale is ${fmtUSD(minP)} and the highest is ${fmtUSD(maxP)}, against a typical sale around ${fmtUSD(mdAll)}. I handled it with one rule, applied everywhere on this site unless a question says otherwise: a sale counts only if its price is from $10,000 to $5,000,000. That removes ${lowN} sales below $10,000 and ${hiN} above $5,000,000, ${lowN + hiN} of ${fmtInt(ALL.length)} rows (${fmtPct((lowN + hiN) / ALL.length * 100)}).</p>
      <p>Medians barely notice the rule. The overall median is ${fmtUSD(mdAll)} with every row and ${fmtUSD(mdVal)} with the rule, and ${medMoves.length ? `only ${listJoin(medMoves)} change${medMoves.length === 1 ? "s" : ""} rank by median price` : "no city changes rank by median price"}. Means are another story, because one extreme sale is added in at full size. The overall mean falls from ${fmtUSD(mAll)} to ${fmtUSD(mVal)}. In ${esc(big.city)}, ${big.over} sales over $5 million, including the ${fmtUSD(maxP)} sale, lift the mean from ${fmtUSD(big.mVal)} to ${fmtUSD(big.mAll)}, which is why it has the biggest mean-to-median gap in Q2. ${esc(cv.city)} has the most sales over $5 million (${cv.over}), and its mean drops from ${fmtUSD(cv.mAll)} to ${fmtUSD(cv.mVal)}.</p>
      <p>Those shifts change the ranking in Q3: ${esc(ath.city)} falls from ${ordinal(ath.rAll)} to ${ordinal(ath.rVal)} by mean price, and ${listJoin(risers.map(d => esc(d.city)))} each move up one place. Some of the sales over $5 million may be real luxury homes, but there are too few of them to describe a typical market and they are large enough to dominate an average. This is also why the site uses medians for nearly every answer.</p>`;

    sizeFor("cp1", rows.length, 52, 110);
    drawChart("cp1", {
      type: "bar",
      data: {
        labels: rows.map(r => r.city),
        datasets: [
          { label: "Mean, all rows", data: rows.map(r => r.mAll), backgroundColor: T.accent, borderRadius: 3, barPercentage: .9, categoryPercentage: .78 },
          { label: "Mean, $10K to $5M only", data: rows.map(r => r.mVal), backgroundColor: T.base, borderRadius: 3, barPercentage: .9, categoryPercentage: .78 }
        ]
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        plugins: {
          title: titleOpts("Mean sale price before and after the price rule"),
          legend: { position: "top", align: "start", labels: { color: T.ink, boxWidth: 12, boxHeight: 12 } },
          tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmtUSD(c.raw)}` } },
          valueLabels: { format: v => fmtUSD(v), size: 11 }
        },
        scales: {
          x: { beginAtZero: true, grace: "28%", title: axisTitle("Mean sale price"), ticks: { callback: fmtUSDk, maxTicksLimit: 6 }, grid: { color: T.grid } },
          y: { grid: { display: false }, ticks: { color: T.ink } }
        }
      }
    });
    $("p1-table").innerHTML = `<caption>The five cities with sales over $5,000,000</caption>
      <thead><tr><th scope="col">City</th><th scope="col">Sales over $5M</th><th scope="col">Mean, all rows</th><th scope="col">Mean, with rule</th><th scope="col">Median, all rows</th><th scope="col">Median, with rule</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td data-label="City">${esc(r.city)}</td><td data-label="Sales over $5M">${r.over}</td><td data-label="Mean, all rows">${fmtUSD(r.mAll)}</td><td data-label="Mean, with rule">${fmtUSD(r.mVal)}</td><td data-label="Median, all rows">${fmtUSD(r.mdAll)}</td><td data-label="Median, with rule">${fmtUSD(r.mdVal)}</td></tr>`).join("")}
      <tr class="total"><td data-label="City">All 18 cities</td><td data-label="Sales over $5M">${hiN}</td><td data-label="Mean, all rows">${fmtUSD(mAll)}</td><td data-label="Mean, with rule">${fmtUSD(mVal)}</td><td data-label="Median, all rows">${fmtUSD(mdAll)}</td><td data-label="Median, with rule">${fmtUSD(mdVal)}</td></tr></tbody>`;
  }

  // ---------- controls ----------
  let slider = null;
  function fillSelect(el, items, keepFirst = true) {
    const first = keepFirst ? el.options[0] : null;
    el.innerHTML = ""; if (first) el.add(first);
    items.forEach(([v, t]) => el.add(new Option(t, v)));
  }
  function syncControls() {
    const cityOpts = (S.uni ? CITIES.filter(c => CITY_UNI.get(c) === S.uni) : CITIES).map(c => [c, c]);
    fillSelect($("f-city"), cityOpts);
    $("f-uni").value = S.uni; $("f-city").value = S.city; $("f-year").value = S.year; $("f-beds").value = S.beds;
    $("f-pmin").value = S.pmin; $("f-pmax").value = S.pmax;
    $("f-smin").value = S.smin; $("f-smax").value = S.smax;
    if (slider && (+slider.get()[0] !== S.smin || +slider.get()[1] !== S.smax)) slider.set([S.smin, S.smax], false);
    $("f-feat").value = S.feat;
    document.querySelectorAll("#f-featval button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === S.fv)));
    $("c-a").value = S.ca; $("c-b").value = S.cb;
    $("q7-beds").value = S.q7b; $("q8-min").value = S.q8a; $("q8-max").value = S.q8b;
    $("q9-city").value = S.q9c; $("q9-year").value = S.q9y; $("q10-uni").value = S.q10u; $("q10-max").value = S.q10m; $("q10-beds").value = S.q10b;
  }

  function bind() {
    fillSelect($("f-uni"), UNIS.map(u => [u, u]));
    fillSelect($("f-year"), YEARS.map(y => [y, y]));
    fillSelect($("f-beds"), [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["7+", "7 or more"]]);
    const placeOpts = el => {
      el.innerHTML = "";
      const g1 = document.createElement("optgroup"); g1.label = "Campus areas";
      UNIS.forEach(u => g1.appendChild(new Option(u, "u:" + u)));
      const g2 = document.createElement("optgroup"); g2.label = "Cities";
      CITIES.forEach(c => g2.appendChild(new Option(c, "c:" + c)));
      el.append(g1, g2);
    };
    placeOpts($("c-a")); placeOpts($("c-b"));
    fillSelect($("q9-city"), CITIES.map(c => [c, c]), false);
    fillSelect($("q9-year"), YEARS.map(y => [y, y]), false);
    fillSelect($("q10-uni"), UNIS.map(u => [u, u]), false);

    slider = noUiSlider.create($("sqft-slider"), {
      start: [S.smin, S.smax], connect: true, step: 50, range: { min: 0, max: SQ_MAX },
      handleAttributes: [{ "aria-label": "Minimum living area" }, { "aria-label": "Maximum living area" }]
    });
    slider.on("slide", v => { $("f-smin").value = Math.round(v[0]); $("f-smax").value = Math.round(v[1]); });
    slider.on("change", v => { S.smin = Math.round(v[0]); S.smax = Math.round(v[1]); syncControls(); renderExplore(); writeURL(); });

    const ex = () => { renderExplore(); writeURL(); };
    $("f-uni").addEventListener("change", e => { S.uni = e.target.value; if (S.city && S.uni && CITY_UNI.get(S.city) !== S.uni) S.city = ""; syncControls(); ex(); });
    $("f-city").addEventListener("change", e => { S.city = e.target.value; ex(); });
    $("f-year").addEventListener("change", e => { S.year = e.target.value; ex(); });
    $("f-beds").addEventListener("change", e => { S.beds = e.target.value; ex(); });
    const priceIn = debounce(() => { S.pmin = $("f-pmin").value; S.pmax = $("f-pmax").value; ex(); }, 350);
    ["f-pmin", "f-pmax"].forEach(id => $(id).addEventListener("input", priceIn));
    const sqIn = debounce(() => {
      let a = +$("f-smin").value || 0, b = $("f-smax").value === "" ? SQ_MAX : +$("f-smax").value;
      a = Math.max(0, Math.min(SQ_MAX, a)); b = Math.max(0, Math.min(SQ_MAX, b));
      if (a > b) [a, b] = [b, a];
      S.smin = a; S.smax = b; slider.set([a, b], false); ex();
    }, 400);
    ["f-smin", "f-smax"].forEach(id => { $(id).addEventListener("input", sqIn); $(id).addEventListener("change", () => { sqIn(); setTimeout(syncControls, 450); }); });
    $("f-feat").addEventListener("change", e => { S.feat = e.target.value; ex(); });
    document.querySelectorAll("#f-featval button").forEach(b => b.addEventListener("click", () => { S.fv = b.dataset.v; syncControls(); ex(); }));
    $("f-featval").addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const bs = [...document.querySelectorAll("#f-featval button")], i = bs.findIndex(b => b.dataset.v === S.fv);
      const n = bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length]; n.click(); n.focus(); e.preventDefault();
    });
    $("reset-filters").addEventListener("click", () => {
      ["uni", "city", "year", "beds", "pmin", "pmax", "smin", "smax", "feat", "fv"].forEach(k => S[k] = DEF[k]);
      syncControls(); ex(); toast("Filters reset");
    });
    $("copy-link").addEventListener("click", async () => {
            const p = new URLSearchParams();
      for (const k of Object.keys(DEF)) if (String(S[k]) !== String(DEF[k])) p.set(k, S[k]);
      const url = location.origin + location.pathname + (p.toString() ? "?" + p : "") + "#explore";
      try { await navigator.clipboard.writeText(url); toast("Link copied. It opens this exact view."); }
      catch (e) { toast("Copy the address bar to share this view."); }
    });
    $("c-a").addEventListener("change", e => { S.ca = e.target.value; ex(); });
    $("c-b").addEventListener("change", e => { S.cb = e.target.value; ex(); });

    document.querySelectorAll("#city-table th button").forEach(b => b.addEventListener("click", () => {
      const th = b.closest("th"), k = th.dataset.k;
      if (S.sk === k) S.sd = S.sd === "asc" ? "desc" : "asc";
      else { S.sk = k; S.sd = th.dataset.t === "s" ? "asc" : "desc"; }
      renderTable(); writeURL();
    }));

    $("m-sort").addEventListener("change", e => { S.sk = e.target.value; S.sd = ["city", "uni"].includes(S.sk) ? "asc" : "desc"; renderTable(); writeURL(); });
    $("m-dir").addEventListener("click", () => { S.sd = S.sd === "asc" ? "desc" : "asc"; renderTable(); writeURL(); });
    $("chips").addEventListener("click", e => {
      const b = e.target.closest(".chip"); if (!b) return;
      if (b.dataset.k === "all") $("reset-filters").click(); else clearFilter(b.dataset.k);
    });
    $("filters-toggle").addEventListener("click", () => {
      const f = document.querySelector(".filters"), open = !f.classList.contains("open");
      f.classList.toggle("open", open);
      $("filters-toggle").setAttribute("aria-expanded", String(open));
      $("filters-toggle").querySelector("span").textContent = open ? "Hide filters" : "Show filters";
    });

    const numIn = (id, key, fn) => $(id).addEventListener("input", debounce(() => {
      const v = $(id).value; if (v === "" || isNaN(+v)) return; S[key] = +v; fn(); writeURL();
    }, 300));
    numIn("q7-beds", "q7b", renderQ7);
    numIn("q8-min", "q8a", renderQ8); numIn("q8-max", "q8b", renderQ8);
    numIn("q10-max", "q10m", renderQ10); numIn("q10-beds", "q10b", renderQ10);
    $("q9-city").addEventListener("change", e => { S.q9c = e.target.value; renderQ9(); writeURL(); });
    $("q9-year").addEventListener("change", e => { S.q9y = e.target.value; renderQ9(); writeURL(); });
    $("q10-uni").addEventListener("change", e => { S.q10u = e.target.value; renderQ10(); writeURL(); });

    $("theme-toggle").addEventListener("click", () => {
      const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem("theme", t); } catch (e) {}
      updateThemeBtn(); readTheme(); setTiles(); renderAll();
    });
    updateThemeBtn();
  }
  function updateThemeBtn() {
    const dark = document.documentElement.dataset.theme === "dark";
    $("theme-toggle").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    $("theme-toggle").title = dark ? "Switch to light mode" : "Switch to dark mode";
  }
  let toastT;
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.hidden = true, 250); }, 2400); }

  function renderAll() {
    renderStatic(); renderQ7(); renderQ8(); renderQ9(); renderQ10(); renderExplore(); renderP1();
  }

  // ---------- boot ----------
  function validateState() {
    if (S.uni && !UNIS.includes(S.uni)) S.uni = "";
    if (S.city && !CITIES.includes(S.city)) S.city = "";
    if (S.year && !YEARS.includes(S.year)) S.year = "";
    if (!["has_garage", "has_basement", "has_fireplace"].includes(S.feat)) S.feat = DEF.feat;
    if (!["any", "1", "0", "u"].includes(S.fv)) S.fv = "any";
    const okPlace = v => (v.startsWith("u:") && UNIS.includes(v.slice(2))) || (v.startsWith("c:") && CITIES.includes(v.slice(2)));
    if (!okPlace(S.ca)) S.ca = DEF.ca; if (!okPlace(S.cb)) S.cb = DEF.cb;
    if (!CITIES.includes(S.q9c)) S.q9c = DEF.q9c; if (!YEARS.includes(S.q9y)) S.q9y = DEF.q9y;
    if (!UNIS.includes(S.q10u)) S.q10u = DEF.q10u;
    if (!["city", "uni", "n", "price", "ppsf", "dom", "miles"].includes(S.sk)) S.sk = DEF.sk;
  }

  readURL();
  Papa.parse("data/site_sales.csv", {
    download: true, header: true, skipEmptyLines: true, dynamicTyping: false,
    complete(res) {
      ALL = res.data.map(parse);
      VALID = ALL.filter(r => r.valid);
      CITIES = [...new Set(ALL.map(r => r.city))].sort();
      UNIS = [...new Set(ALL.map(r => r.uni))].sort();
      YEARS = [...new Set(ALL.map(r => r.year).filter(Boolean))].sort();
      ALL.forEach(r => CITY_UNI.set(r.city, r.uni));
      for (const [c, rs] of groupBy(ALL, r => r.city)) CITY_POS.set(c, [median(rs.map(r => r.lat)), median(rs.map(r => r.lon))]);
      validateState();
      readTheme();
      computeStatic();
      bind();
      syncControls();
      initMap();
      renderAll();
      $("h-n").textContent = fmtInt(ALL.length); $("h-c").textContent = CITIES.length; $("h-u").textContent = UNIS.length;
      $("h-y").textContent = `${YEARS[0]}–${YEARS[YEARS.length - 1]}`;
      if ("IntersectionObserver" in window) {
        const links = [...document.querySelectorAll(".nav a")];
        const io = new IntersectionObserver(es => es.forEach(e => {
          if (e.isIntersecting) links.forEach(a => a.classList.toggle("is-active", a.getAttribute("href") === "#" + e.target.id));
        }), { rootMargin: "-45% 0px -50% 0px" });
        ["explore", "questions", "insights", "methods"].forEach(id => io.observe($(id)));
      }
      document.body.classList.add("ready");
      $("loading").classList.add("done");
      setTimeout(() => { $("loading").hidden = true; }, 400);
      if (location.hash) { const el = document.querySelector(location.hash); if (el) el.scrollIntoView(); }
      window.__APP__ = { S, Q, ALL, VALID, renderAll };
    },
    error(err) {
      $("loading").innerHTML = `<p>Sorry, the data could not be loaded (${esc(err && err.message || err)}). Please reload the page.</p>`;
    }
  });
})();

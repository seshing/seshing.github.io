(() => {
  const KEY = "visits-key"; // read-only GoatCounter key, kept in this browser only
  const SINCE = "2026-11-30"; // first day the website was counted
  const NAMES = {
    "/": "Homepage",
    "/HeteroGNN-demo": "HeteroGNN",
    "/OpenFACADES-demo": "OpenFACADES",
    "/environmental-exposure-15-min-demo": "Environmental Exposure",
    "/elements": "Publications",
    "/projects": "Projects",
    "/blog": "Blog",
    "/gallery": "Gallery",
  };
  const $ = (id) => document.getElementById(id);
  const root = $("visits"), api = root.dataset.api;
  let key = localStorage.getItem(KEY), days = 30, daily = [], run = 0;

  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const show = (name) => root.querySelectorAll("[data-show]").forEach((e) => (e.hidden = e.dataset.show !== name));
  const say = (text) => ($("visits-message").textContent = text || "");
  const num = (n) => n.toLocaleString("en-US");
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const sum = (list) => list.reduce((n, d) => n + d.n, 0);

  /* dates are plain YYYY-MM-DD strings, stepped in UTC so daylight saving cannot skip a day */
  const step = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const label = (day) => new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const midnight = (day) => new Date(day + "T00:00:00").toISOString().replace(".000", "");

  /* GoatCounter allows four requests a second */
  let slot = 0;
  async function get(path, from, more = {}, again = 2) {
    const wait = Math.max(0, slot - Date.now());
    slot = Date.now() + wait + 280;
    await pause(wait);
    let r;
    try {
      r = await fetch(`${api}/stats/${path}?${new URLSearchParams({ start: midnight(from), ...more })}`, { headers: { Authorization: "Bearer " + key } });
    } catch {
      throw Error("Could not reach GoatCounter. An ad blocker may be stopping it on this page.");
    }
    if (r.status === 429 && again) { await pause(1100); return get(path, from, more, again - 1); }
    if (r.status === 401) throw Object.assign(Error("GoatCounter did not accept this key."), { badKey: true });
    if (r.status === 403) throw Object.assign(Error("This key needs the “Read statistics” permission."), { badKey: true });
    if (!r.ok) throw Error(`GoatCounter returned an error (${r.status}). Try again later.`);
    return r.json();
  }

  function setDaily(stats) {
    const seen = new Map((stats || []).map((d) => [d.day.slice(0, 10), d.daily]));
    const last = [today(), ...seen.keys()].sort().pop();
    daily = [];
    for (let d = SINCE; d <= last; d = step(d, 1)) daily.push({ day: d, n: seen.get(d) || 0 });
  }

  function tiles() {
    const now = daily.at(-1).n, before = daily.at(-2)?.n;
    const week = sum(daily.slice(-7)), prior = daily.length >= 14 ? sum(daily.slice(-14, -7)) : null;
    $("visits-tiles").replaceChildren(...[
      ["Today", now, before == null ? "" : `${num(before)} yesterday`],
      ["Last 7 days", week, prior == null ? "" : `${num(prior)} prior week`],
      ["Total", sum(daily), `since ${label(SINCE)}`],
    ].map(([name, value, hint]) => {
      const box = el("div");
      box.append(el("dt", name), el("dd", num(value), "value"), el("dd", hint, "hint"));
      return box;
    }));
  }

  function chart() {
    const box = $("visits-chart"), W = box.clientWidth, H = box.clientHeight;
    if (!W) return;
    let data = (days ? daily.slice(-days) : daily).map((d) => ({ ...d, name: label(d.day) }));
    if (data.length > 92) { // long ranges read better by week
      const weeks = [];
      for (let i = data.length; i > 0; i -= 7) {
        const w = data.slice(Math.max(0, i - 7), i);
        weeks.unshift({ n: sum(w), name: `${w[0].name} – ${w.at(-1).name}`, tick: w[0].name });
      }
      data = weeks;
    }
    const max = Math.max(...data.map((d) => d.n), 1);
    const unit = [1, 2, 5].flatMap((m) => [0, 1, 2, 3, 4, 5].map((p) => m * 10 ** p)).sort((a, b) => a - b).find((u) => max / u <= 4) || max;
    const top = Math.ceil(max / unit) * unit;
    const left = num(top).length * 7 + 12, base = H - 26, plot = base - 10, band = (W - left) / data.length;
    const y = (n) => base - (n / top) * plot;
    const svg = (tag, at, text) => {
      const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const k in at) e.setAttribute(k, at[k]);
      if (text != null) e.textContent = text;
      return e;
    };
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": "Visits over time" });
    for (let n = 0; n <= top; n += unit)
      s.append(svg("line", { class: "grid", x1: left, x2: W, y1: y(n), y2: y(n) }), svg("text", { x: left - 10, y: y(n) + 4, "text-anchor": "end" }, num(n)));

    const tip = el("div", null, "visits-tip");
    tip.hidden = true;
    const width = Math.min(24, Math.max(2, band - (band > 8 ? band * 0.3 : 2)));
    const every = Math.ceil(data.length / Math.max(2, Math.floor((W - left) / 76)));
    data.forEach((d, i) => {
      const mid = left + band * (i + 0.5), x = mid - width / 2, r = Math.min(4, width / 2, base - y(d.n));
      const hit = svg("rect", { class: "hit", x: left + band * i, y: 0, width: band, height: base, tabindex: 0, role: "img", "aria-label": `${d.name}: ${num(d.n)} visits` });
      const on = () => {
        tip.replaceChildren(el("b", num(d.n)), document.createTextNode(d.name));
        tip.hidden = false;
        tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, mid - tip.offsetWidth / 2)) + "px";
        tip.style.top = Math.max(0, y(d.n) - tip.offsetHeight - 8) + "px";
      };
      const off = () => (tip.hidden = true);
      hit.addEventListener("pointerenter", on);
      hit.addEventListener("pointerleave", off);
      hit.addEventListener("focus", on);
      hit.addEventListener("blur", off);
      s.append(hit);
      if (d.n) s.append(svg("path", { class: "bar", "pointer-events": "none", d: `M${x} ${base}V${y(d.n) + r}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}V${base}z` }));
      if ((data.length - 1 - i) % every === 0) {
        const edge = mid > W - 24;
        s.append(svg("text", { x: edge ? W : mid, y: H - 6, "text-anchor": edge ? "end" : "middle" }, d.tick || d.name));
      }
    });
    box.replaceChildren(s, tip);
  }

  function list(title, rows) {
    const box = el("section"), all = new Map();
    for (const [name, n] of rows) all.set(name, (all.get(name) || 0) + n);
    let items = [...all].filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
    if (items.length > 7) items = [...items.slice(0, 6), ["Other", items.slice(6).reduce((n, r) => n + r[1], 0)]];
    box.append(el("h2", title));
    if (!items.length) { box.append(el("p", "Nothing yet")); return box; }
    const max = Math.max(...items.map((r) => r[1])), ol = el("ol");
    for (const [name, n] of items) {
      const li = el("li"), text = el("span", name), bar = el("i");
      text.title = name;
      bar.style.width = (n / max) * 100 + "%";
      li.append(text, el("b", num(n)), bar);
      ol.append(li);
    }
    box.append(ol);
    return box;
  }

  const pageName = (h) => {
    const path = h.path.split(/[?#]/)[0].replace(/index\.html$/, "").replace(/(.)\/+$/, "$1");
    return NAMES[path] || h.title || path;
  };
  const sourceName = (r) => (!r.name ? "Direct or unknown" : r.name.startsWith(location.host) || r.name.startsWith("seshing.github.io") ? "My website" : r.name);

  async function load(first) {
    const mine = ++run;
    root.querySelectorAll("[data-days]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.days === days));
    $("visits-body").classList.add("loading");
    try {
      if (first) setDaily((await get("total", SINCE)).stats);
      const start = days ? daily.at(-days)?.day || SINCE : SINCE, top = { limit: 100 };
      const [hits, places, refs] = await Promise.all([get("hits", start, top), get("locations", start, top), get("toprefs", start, top)]);
      if (mine !== run) return true;
      say();
      show("data");
      tiles();
      chart();
      $("visits-lists").replaceChildren(
        list("Pages", (hits.hits || []).map((h) => [pageName(h), h.count])),
        list("Countries", (places.stats || []).map((p) => [p.name || "Unknown", p.count])),
        list("Came from", (refs.stats || []).map((r) => [sourceName(r), r.count])),
      );
      return true;
    } catch (e) {
      if (mine !== run) return false;
      say(e.message);
      if (e.badKey) { localStorage.removeItem(KEY); key = null; show("connect"); }
      return false;
    } finally {
      if (mine === run) $("visits-body").classList.remove("loading");
    }
  }

  $("visits-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = e.target.querySelector("button");
    key = $("visits-key").value.trim();
    button.disabled = true;
    say("Connecting…");
    if (await load(true)) {
      localStorage.setItem(KEY, key);
      localStorage.setItem("skipgc", "t"); // GoatCounter's own switch: do not count this browser
      $("visits-key").value = "";
    }
    button.disabled = false;
  });
  $("visits-out").addEventListener("click", () => {
    localStorage.removeItem(KEY);
    localStorage.removeItem("skipgc");
    location.reload();
  });
  root.querySelector(".visits-range").addEventListener("click", (e) => {
    const b = e.target.closest("[data-days]");
    if (b && +b.dataset.days !== days) { days = +b.dataset.days; load(); }
  });
  let timer;
  addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(() => daily.length && chart(), 120); });

  if (key) { say("Loading…"); load(true); } else show("connect");
})();

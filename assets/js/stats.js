(() => {
  const KEY = "visits-key"; // read-only GoatCounter key, kept in this browser only
  const SINCE = "2026-11-30"; // first day the website was counted

  const PAGES = {
    "/": "Homepage",
    "/HeteroGNN-demo": "HeteroGNN",
    "/OpenFACADES-demo": "OpenFACADES",
    "/environmental-exposure-15-min-demo": "Environmental Exposure",
    "/elements": "Publications",
    "/projects": "Projects",
    "/blog": "Blog",
    "/gallery": "Gallery",
  };
  const SOURCES = [
    [/^$/, "Direct"],
    [/^seshing\.github\.io/, "My website"],
    [/scholar\.google/, "Google Scholar"],
    [/^google|\.google\./, "Google"],
    [/bing/, "Bing"],
    [/baidu/, "Baidu"],
    [/linkedin|lnkd\.in/, "LinkedIn"],
    [/github/, "GitHub"],
    [/^(t\.co|x\.com|twitter)/, "X"],
    [/researchgate/, "ResearchGate"],
    [/arxiv/, "arXiv"],
    [/youtube/, "YouTube"],
    [/ual\.sg/, "Urban Analytics Lab"],
  ];
  const $ = (id) => document.getElementById(id);
  const root = $("visits"), api = root.dataset.api;
  let key = localStorage.getItem(KEY), days = 30, run = 0;
  let daily = [], total = 0, paths = [], world = null, view = null;

  /* ---------- small helpers ---------- */
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const svg = (tag, at, text) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (text != null) e.textContent = text;
    return e;
  };
  const show = (name) => root.querySelectorAll("[data-show]").forEach((e) => (e.hidden = e.dataset.show !== name));
  const say = (text) => ($("visits-message").textContent = text || "");
  const busy = (on) => ["visits-refs", "visits-places", "part-map"].forEach((id) => $(id).classList.toggle("loading", on));
  const num = (n) => n.toLocaleString("en-US");
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const sum = (list, f = (d) => d.n) => list.reduce((n, d) => n + f(d), 0);
  const byCount = (a, b) => b.n - a.n;

  /* dates are plain YYYY-MM-DD strings, stepped in UTC so daylight saving cannot skip a day */
  const step = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const label = (day) => new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const midnight = (day) => new Date(day + "T00:00:00").toISOString().replace(".000", "");

  function tooltip(box) {
    const tip = el("div", null, "visits-tip");
    tip.hidden = true;
    box.append(tip);
    return (node, x, y, value, name) => {
      const on = () => {
        tip.replaceChildren(el("b", value), document.createTextNode(name));
        tip.hidden = false;
        tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, x - tip.offsetWidth / 2)) + "px";
        tip.style.top = Math.max(0, y - tip.offsetHeight - 8) + "px";
      };
      const off = () => (tip.hidden = true);
      for (const t of ["pointerenter", "focus", "click"]) node.addEventListener(t, on);
      for (const t of ["pointerleave", "blur"]) node.addEventListener(t, off);
    };
  }

  /* rows: { name, note, n, full, pick } */
  function rows(items, limit = 7, top = 0) {
    items = items.filter((r) => r.n > 0).sort(byCount);
    if (!items.length) return el("p", "Nothing yet", "visits-empty");
    if (items.length > limit) items = [...items.slice(0, limit - 1), { name: "Other", n: sum(items.slice(limit - 1)) }];
    const max = top || Math.max(...items.map((r) => r.n)), ol = el("ol");
    for (const r of items) {
      const li = el("li"), name = el(r.pick ? "button" : "span", r.name, "name"), bar = el("i");
      if (r.note) name.append(" ", el("em", r.note));
      if (r.pick) { name.type = "button"; name.addEventListener("click", r.pick); }
      name.title = r.full || r.name;
      bar.style.width = (r.n / max) * 100 + "%";
      li.append(name, el("b", num(r.n)), bar);
      ol.append(li);
    }
    return ol;
  }
  function panel(box, title, items, back) {
    const h = el("h2", title);
    if (back) { const b = el("button", "Show all"); b.type = "button"; b.addEventListener("click", back); h.append(b); }
    box.replaceChildren(h, rows(items));
  }

  /* ---------- GoatCounter ---------- */
  /* It allows four requests a second, and a browser sends two for each question: four at once, then two a second. */
  let ready = 0;
  async function get(path, query, again = 2) {
    const now = Date.now();
    ready = Math.max(ready, now - 500);
    const wait = Math.max(0, ready - now);
    ready += 500;
    await pause(wait);
    let r;
    try {
      r = await fetch(`${api}/stats/${path}?${new URLSearchParams(query)}`, { headers: { Authorization: "Bearer " + key } });
    } catch {
      if (again) { await pause(1100); return get(path, query, again - 1); } // going over the limit can look like this too
      throw Error("Could not reach GoatCounter. An ad blocker may be stopping it on this page.");
    }
    if (r.status === 429 && again) { await pause(1100); return get(path, query, again - 1); }
    if (r.status === 401) throw Object.assign(Error("GoatCounter did not accept this key."), { badKey: true });
    if (r.status === 403) throw Object.assign(Error("This key needs the “Read statistics” permission."), { badKey: true });
    if (!r.ok) throw Error(`GoatCounter returned an error (${r.status}). Try again later.`);
    return r.json();
  }

  const pageName = (path, title) => {
    path = path.split(/[?#]/)[0].replace(/index\.html$/, "").replace(/(.)\/+$/, "$1");
    return PAGES[path] || title || path;
  };
  const sourceName = (ref) => {
    const hit = SOURCES.find(([re]) => re.test(ref.toLowerCase()));
    return hit ? hit[1] : ref.split("/")[0].replace(/^www\./, "");
  };

  /* Everything that does not depend on the range: the day totals, and each page and link by day. */
  async function boot() {
    const yearAgo = step(today(), -364), from = midnight(yearAgo > SINCE ? yearAgo : SINCE);
    const pages = async () => {
      const hits = [];
      for (let i = 0, more = true; more && i < 5; i++) {
        const query = { start: from, limit: 100 };
        if (hits.length) query.exclude_paths = hits.map((h) => h.path_id).join();
        const part = await get("hits", query);
        hits.push(...(part.hits || []));
        more = part.more && part.hits?.length;
      }
      return hits;
    };
    const [all, hits, shape] = await Promise.all([get("total", { start: midnight(SINCE) }), pages(), world || fetch(root.dataset.map).then((r) => r.json())]);
    world = shape;
    paths = hits.map((h) => {
      const click = h.event && /^click (\S+) (.+)$/.exec(h.path);
      const [kind, about] = (h.title || "").split(/ · (.*)/s);
      return {
        id: h.path_id, event: h.event, days: new Map((h.stats || []).map((d) => [d.day.slice(0, 10), d.daily || 0])),
        page: click ? pageName(click[1]) : pageName(h.path, h.title), click: click && { url: click[2], kind: /^[\w-]+(\.[\w-]+)+$/.test(kind) ? sourceName(kind) : kind || click[2], about },
      };
    });
    const seen = new Map((all.stats || []).map((d) => [d.day.slice(0, 10), d.daily || 0]));
    for (const p of paths) if (p.event) for (const [d, n] of p.days) seen.set(d, Math.max(0, (seen.get(d) || 0) - n)); // link clicks are not visits
    const last = [today(), ...seen.keys()].sort().pop();
    daily = [];
    for (let d = SINCE; d <= last; d = step(d, 1)) daily.push({ day: d, n: seen.get(d) || 0 });
    total = Math.max(0, (all.total || 0) - (all.total_events || 0));
  }

  /* ---------- drawing ---------- */
  function tiles() {
    const now = daily.at(-1).n, before = daily.at(-2)?.n;
    const week = sum(daily.slice(-7)), prior = daily.length >= 14 ? sum(daily.slice(-14, -7)) : null;
    $("visits-tiles").replaceChildren(...[
      ["Today", now, before == null ? "" : `${num(before)} yesterday`],
      ["Last 7 days", week, prior == null ? "" : `${num(prior)} prior week`],
      ["Total", total, `since ${label(SINCE)}`],
    ].map(([name, value, hint]) => {
      const box = el("div");
      box.append(el("dt", name), el("dd", num(value), "value"), el("dd", hint, "hint"));
      return box;
    }));
  }

  function map() {
    const box = $("visits-map"), W = box.clientWidth, k = W / world.w;
    if (!W) return;
    const s = svg("svg", { viewBox: `0 0 ${world.w} ${world.h}`, role: "group", "aria-label": "World map of visits" });
    s.append(svg("path", { class: "land", d: world.dots }));
    box.replaceChildren(s);
    const tip = tooltip(box), max = Math.max(...view.places.map((p) => p.n), 1), big = 8 + W * 0.02;
    for (const p of [...view.places].sort(byCount)) {
      const at = world.c[p.id];
      if (!at || !p.n) continue;
      const r = Math.max(4, Math.sqrt(p.n / max) * big);
      const c = svg("circle", { cx: at[0], cy: at[1], r: r / k, tabindex: 0, role: "img", "aria-label": `${p.name}: ${num(p.n)} visits`, "data-id": p.id, "vector-effect": "non-scaling-stroke" });
      tip(c, at[0] * k, at[1] * k - r, num(p.n), p.name);
      s.append(c);
    }
  }

  function pages() {
    const m = new Map();
    for (const p of paths) if (!p.event) m.set(p.page, (m.get(p.page) || 0) + between(p));
    panel($("visits-pages"), "Pages", [...m].map(([name, n]) => ({ name, n })));
  }
  /* sources open to their exact addresses, countries to their regions */
  function refs(name) {
    const box = $("visits-refs"), m = new Map();
    for (const r of view.refs) m.set(r.source, [...(m.get(r.source) || []), r]);
    if (name) return panel(box, name, m.get(name).map((r) => ({ name: r.ref, n: r.n })), () => refs());
    panel(box, "Came from", [...m].map(([name, list]) => ({ name, n: sum(list), pick: list.some((r) => r.ref.includes("/")) && name !== "My website" && (() => refs(name)) })));
  }
  async function place(p) {
    const box = $("visits-places"), mine = view;
    mine.place = p;
    if (!p) return panel(box, "Countries", view.places.map((q) => ({ ...q, pick: q.id && (() => place(q)) })));
    try {
      p.regions ||= (await get("locations/" + encodeURIComponent(p.id), { ...mine.query, limit: 100 })).stats || [];
    } catch (e) { return say(e.message); }
    if (mine !== view || mine.place !== p) return;
    const known = p.regions.some((r) => r.name && r.name !== "(unknown)");
    panel(box, p.name, known ? p.regions.map((r) => ({ name: r.name && r.name !== "(unknown)" ? r.name : "Unknown region", n: r.count })) : [{ name: "Region not recorded", n: p.n }], () => place(null));
  }

  function clicks() {
    const box = $("visits-clicks"), m = new Map();
    for (const p of paths) {
      if (!p.click) continue;
      const n = between(p);
      if (!n) continue;
      if (!m.has(p.page)) m.set(p.page, []);
      m.get(p.page).push({ name: p.click.kind, note: p.click.about, n, full: `${p.click.about || p.click.kind}\n${p.click.url}` });
    }
    const groups = [...m].map(([page, items]) => ({ page, items, n: sum(items) })).sort(byCount);
    const most = Math.max(...groups.flatMap((g) => g.items.map((r) => r.n)));
    if (!groups.length) return box.replaceChildren(el("p", "Nothing yet", "visits-empty"));
    box.replaceChildren(...groups.map((g) => {
      const part = el("section"), h = el("h3", g.page);
      part.append(h, rows(g.items, 8, most));
      return part;
    }));
  }

  function chart() {
    const box = $("visits-chart"), W = box.clientWidth, H = box.clientHeight;
    if (!W) return;
    let data = daily.slice(-days).map((d) => ({ ...d, name: label(d.day) }));
    if (data.length > 92) { // long ranges read better by week
      const weeks = [];
      for (let i = data.length; i > 0; i -= 7) {
        const w = data.slice(Math.max(0, i - 7), i);
        weeks.unshift({ n: sum(w), name: `${w[0].name} – ${w.at(-1).name}`, tick: w[0].name });
      }
      data = weeks;
    }
    const max = Math.max(...data.map((d) => d.n), 1);
    const unit = [0, 1, 2, 3, 4, 5].flatMap((p) => [1, 2, 5].map((m) => m * 10 ** p)).find((u) => max / u <= 4) || max;
    const top = Math.ceil(max / unit) * unit;
    const left = num(top).length * 7 + 12, base = H - 26, plot = base - 10, band = (W - left) / data.length;
    const y = (n) => base - (n / top) * plot;
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": "Visits over time" });
    for (let n = 0; n <= top; n += unit)
      s.append(svg("line", { class: "grid", x1: left, x2: W, y1: y(n), y2: y(n) }), svg("text", { x: left - 10, y: y(n) + 4, "text-anchor": "end" }, num(n)));
    box.replaceChildren(s);
    const tip = tooltip(box);
    const width = Math.min(24, Math.max(2, band - (band > 8 ? band * 0.3 : 2)));
    const every = Math.ceil(data.length / Math.max(2, Math.floor((W - left) / 76)));
    data.forEach((d, i) => {
      const mid = left + band * (i + 0.5), x = mid - width / 2, r = Math.min(4, width / 2, base - y(d.n));
      const hit = svg("rect", { class: "hit", x: left + band * i, y: 0, width: band, height: base, tabindex: 0, role: "img", "aria-label": `${d.name}: ${num(d.n)} visits` });
      tip(hit, mid, y(d.n), num(d.n), d.name);
      s.append(hit);
      if (d.n) s.append(svg("path", { class: "bar", "pointer-events": "none", d: `M${x} ${base}V${y(d.n) + r}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}V${base}z` }));
      if ((data.length - 1 - i) % every === 0) {
        const edge = mid > W - 24;
        s.append(svg("text", { x: edge ? W : mid, y: H - 6, "text-anchor": edge ? "end" : "middle" }, d.tick || d.name));
      }
    });
  }

  /* ---------- loading ---------- */
  const startDay = () => daily.at(-days)?.day || daily[0].day;
  const between = (p) => { const from = startDay(); let n = 0; for (const [d, v] of p.days) if (d >= from) n += v; return n; };

  async function load(first) {
    const mine = ++run;
    root.querySelectorAll("[data-days]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.days === days));
    busy(true);
    try {
      if (first) await boot();
      if (mine !== run) return true;
      say();
      show("data");
      tiles(); pages(); clicks(); chart(); // these need no further question
      if (!view) for (const [id, title] of [["visits-refs", "Came from"], ["visits-places", "Countries"]]) $(id).replaceChildren(el("h2", title), el("p", "Loading…", "visits-empty"));
      const query = { start: midnight(startDay()) }, ids = paths.filter((p) => !p.event).map((p) => p.id);
      if (ids.length && ids.length < 200 && paths.some((p) => p.event)) query.include_paths = ids.join();
      const [places, refs_] = await Promise.all([get("locations", { ...query, limit: 100 }), get("toprefs", { ...query, limit: 100 })]);
      if (mine !== run) return true;
      view = {
        query,
        places: (places.stats || []).map((p) => ({ id: p.name && p.id, name: p.name || "Unknown", n: p.count })),
        refs: (refs_.stats || []).map((r) => ({ ref: r.name || "", source: sourceName(r.name || ""), n: r.count })),
      };
      refs(); place(null); map();
      return true;
    } catch (e) {
      if (mine !== run) return false;
      say(e.message);
      if (e.badKey) { localStorage.removeItem(KEY); key = null; show("connect"); }
      return false;
    } finally {
      if (mine === run) busy(false);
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
  let timer, wide = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === wide) return; // phones resize when the address bar hides
    wide = innerWidth;
    clearTimeout(timer);
    timer = setTimeout(() => { if (daily.length) chart(); if (view) map(); }, 120);
  });

  if (key) { say("Loading…"); load(true); } else show("connect");
})();

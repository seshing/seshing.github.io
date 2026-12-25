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
  const SHORT = { "Environmental Exposure": "Environment", "Urban Analytics Lab": "UAL" };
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
  const busy = (ids, on) => ids.forEach((id) => $("part-" + id).classList.toggle("loading", on));
  const num = (n) => n.toLocaleString("en-US");
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const sum = (list, f = (d) => d.n) => list.reduce((n, d) => n + f(d), 0);
  const byCount = (a, b) => b.n - a.n;
  const press = (node, fn) => {
    node.addEventListener("click", fn);
    node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
  };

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
      for (const t of ["pointerenter", "focus"]) node.addEventListener(t, on);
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
    const h = el("h3", title);
    if (back) { const b = el("button", "Show all"); b.type = "button"; b.addEventListener("click", back); h.append(b); }
    box.replaceChildren(h, rows(items));
  }

  /* ---------- GoatCounter ---------- */
  let slot = 0; // it allows four requests a second
  async function get(path, query, again = 2) {
    const wait = Math.max(0, slot - Date.now());
    slot = Date.now() + wait + 280;
    await pause(wait);
    let r;
    try {
      r = await fetch(`${api}/stats/${path}?${new URLSearchParams(query)}`, { headers: { Authorization: "Bearer " + key } });
    } catch {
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
    const all = await get("total", { start: midnight(SINCE) });
    const hits = [];
    for (let i = 0, more = true; more && i < 5; i++) {
      const query = { start: from, limit: 100 };
      if (hits.length) query.exclude_paths = hits.map((h) => h.path_id).join();
      const part = await get("hits", query);
      hits.push(...(part.hits || []));
      more = part.more && part.hits?.length;
    }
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
    world ||= await fetch(root.dataset.map).then((r) => r.json());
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
    const tip = tooltip(box), max = Math.max(...view.places.map((p) => p.n), 1), big = 9 + W * 0.024;
    for (const p of [...view.places].sort(byCount)) {
      const at = world.c[p.id];
      if (!at || !p.n) continue;
      const r = Math.max(4, Math.sqrt(p.n / max) * big);
      const c = svg("circle", { cx: at[0], cy: at[1], r: r / k, tabindex: 0, role: "button", "aria-label": `${p.name}: ${num(p.n)} visits`, "data-id": p.id, "vector-effect": "non-scaling-stroke" });
      tip(c, at[0] * k, at[1] * k - r, num(p.n), p.name);
      press(c, () => place(p));
      s.append(c);
    }
  }
  async function place(p) {
    const box = $("visits-places"), mine = view;
    $("visits-map").querySelectorAll("circle").forEach((c) => c.classList.toggle("on", !!p && c.dataset.id === p.id));
    mine.place = p;
    if (!p) return panel(box, "Countries", view.places.map((q) => ({ ...q, pick: q.id && (() => place(q)) })));
    try {
      p.regions ||= (await get("locations/" + encodeURIComponent(p.id), { ...mine.query, limit: 100 })).stats || [];
    } catch (e) { return say(e.message); }
    if (mine !== view || mine.place !== p) return;
    const known = p.regions.some((r) => r.name && r.name !== "(unknown)");
    panel(box, `${p.name} · ${num(p.n)}`, known ? p.regions.map((r) => ({ name: r.name && r.name !== "(unknown)" ? r.name : "Unknown region", n: r.count })) : [{ name: "Region not recorded", n: p.n }], () => place(null));
  }

  function flow() {
    const box = $("visits-flow"), W = box.clientWidth, links = view.links;
    if (!W) return;
    box.classList.remove("picked");
    if (!links.length) return box.replaceChildren(el("p", "Nothing yet", "visits-empty"));
    const group = (side) => {
      const m = new Map();
      for (const l of links) m.set(l[side], (m.get(l[side]) || 0) + l.n);
      return [...m].map(([name, n]) => ({ name, n, side })).sort(byCount);
    };
    const left = group("source"), right = group("page"), all = [...left, ...right];
    const small = W < 560, room = small ? 108 : 200, bar = 10, gap = 12, least = 22, H = Math.max(small ? 300 : 360, Math.max(left.length, right.length) * (least + gap));
    const tall = (list, k) => sum(list, (d) => Math.max(least, d.n * k) + gap) - gap;
    let lo = 0, hi = H;
    for (let i = 0; i < 40; i++) { const k = (lo + hi) / 2; Math.max(tall(left, k), tall(right, k)) > H ? (hi = k) : (lo = k); }
    for (const list of [left, right]) {
      let y = (H - tall(list, lo)) / 2;
      for (const d of list) { const space = Math.max(least, d.n * lo); d.h = Math.max(2, d.n * lo); d.y = y + (space - d.h) / 2; d.out = d.y; y += space + gap; }
    }
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "group", "aria-label": "Visits from each source to each page" });
    const x0 = room + bar, x1 = W - room - bar, mid = (x0 + x1) / 2, order = (d) => all.indexOf(d);
    const ribbons = links.map((l) => ({ ...l, a: left.find((d) => d.name === l.source), b: right.find((d) => d.name === l.page) }))
      .sort((p, q) => order(p.a) - order(q.a) || order(p.b) - order(q.b));
    box.replaceChildren(s);
    const tip = tooltip(box);
    for (const r of ribbons) {
      const h = Math.max(1, r.n * lo), y0 = r.a.out, y1 = r.b.out;
      r.a.out += r.n * lo; r.b.out += r.n * lo;
      r.node = svg("path", { class: "ribbon", d: `M${x0} ${y0}C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}v${h}C${mid} ${y1 + h} ${mid} ${y0 + h} ${x0} ${y0 + h}z` });
      tip(r.node, mid, (y0 + y1 + h) / 2, num(r.n), `${r.source} → ${r.page}`);
      s.append(r.node);
    }
    const light = (d) => {
      box.classList.toggle("picked", !!d);
      for (const r of ribbons) r.node.classList.toggle("on", !!d && r[d.side] === d.name);
      for (const n of all) n.node.classList.toggle("on", !!d && n.name === d.name && n.side === d.side);
    };
    const kept = () => all.find((d) => view.pick && d.name === view.pick.name && d.side === view.pick.side);
    for (const d of all) {
      const isLeft = d.side === "source", x = isLeft ? room - 10 : W - room + 10, y = d.y + d.h / 2;
      d.node = svg("g", { class: "node", tabindex: 0, role: "button", "aria-label": `${d.name}: ${num(d.n)} visits` });
      const text = svg("text", { x, y: y + 5, "text-anchor": isLeft ? "end" : "start" }, (small && SHORT[d.name]) || d.name), count = svg("text", { class: "count" }, num(d.n));
      d.node.append(svg("rect", { class: "area", x: isLeft ? 0 : W - room - bar, y: y - Math.max(least, d.h) / 2, width: room + bar, height: Math.max(least, d.h) }),
        svg("rect", { x: isLeft ? room : W - room - bar, y: d.y, width: bar, height: d.h, rx: 2 }), text, count);
      s.append(d.node);
      const space = room - 12 - (small ? 0 : 8 + num(d.n).length * 8);
      for (let t = text.textContent; text.getComputedTextLength() > space && t.length > 3; ) { t = t.slice(0, -1); text.textContent = t.trim() + "…"; }
      if (small) count.remove(); // no room on phones; tapping shows the number
      const w = text.getComputedTextLength() + 7;
      count.setAttribute("x", isLeft ? x - w : x + w); count.setAttribute("y", y + 5); count.setAttribute("text-anchor", isLeft ? "end" : "start");
      d.node.append(svg("title", {}, d.name));
      d.node.addEventListener("pointerenter", () => light(d));
      d.node.addEventListener("pointerleave", () => light(kept()));
      press(d.node, () => { view.pick = kept() === d ? null : { name: d.name, side: d.side, n: d.n }; light(kept()); refs(); });
    }
    view.clear = () => { view.pick = null; light(null); refs(); };
    light(kept());
  }
  function refs() {
    const pick = view.pick, m = new Map();
    for (const r of view.refs) {
      if (pick ? r[pick.side] !== pick.name : r.source === "My website" || !r.ref) continue;
      const name = r.ref || "Direct", other = pick?.side === "source" ? "→ " + r.page : "", id = name + other;
      const row = m.get(id) || { name, note: other, n: 0, full: `${name} → ${r.page}` };
      row.n += r.n;
      m.set(id, row);
    }
    panel($("visits-refs"), pick ? `${pick.name} · ${num(pick.n)}` : "Exact addresses", [...m.values()], pick && view.clear);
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

  async function places(next) {
    const got = await get("locations", { ...next.query, limit: 100 });
    next.places = (got.stats || []).map((p) => ({ id: p.name && p.id, name: p.name || "Unknown", n: p.count }));
  }
  /* who sent visitors to the busiest pages, one request a page */
  async function arrivals(next) {
    const pages = new Map();
    for (const p of paths) if (!p.event) { const n = between(p); if (n) pages.set(p.page, [...(pages.get(p.page) || []), { id: p.id, n }]); }
    const top = [...pages].map(([page, ids]) => ({ page, ids: ids.sort(byCount), n: sum(ids) })).sort(byCount).slice(0, 6);
    next.refs = (await Promise.all(top.flatMap(({ page, ids }) => ids.slice(0, 2).map(async ({ id }) =>
      ((await get("hits/" + id, { start: next.query.start, limit: 100 })).refs || []).map((r) => ({ ref: r.name || "", source: sourceName(r.name || ""), page, n: r.count })))))).flat();
    const size = new Map(), m = new Map();
    for (const r of next.refs) size.set(r.source, (size.get(r.source) || 0) + r.n);
    const keep = new Set([...size].sort((a, b) => b[1] - a[1]).slice(0, size.size > 7 ? 6 : 7).map((r) => r[0]));
    for (const r of next.refs) {
      if (!keep.has(r.source)) r.source = "Other sites";
      const id = r.source + "\n" + r.page;
      if (!m.has(id)) m.set(id, { source: r.source, page: r.page, n: 0 });
      m.get(id).n += r.n;
    }
    next.links = [...m.values()].filter((l) => l.n > 0);
  }

  async function load(first) {
    const mine = ++run;
    root.querySelectorAll("[data-days]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.days === days));
    busy(["map", "flow"], true);
    try {
      if (first) await boot();
      const next = { query: { start: midnight(startDay()) }, places: [], refs: [], links: [], pick: null };
      const ids = paths.filter((p) => !p.event).map((p) => p.id);
      if (ids.length && ids.length < 200 && paths.some((p) => p.event)) next.query.include_paths = ids.join();
      await places(next);
      if (mine !== run) return true;
      say();
      show("data");
      const old = view;
      view = next;
      tiles(); map(); place(null); clicks(); chart();
      busy(["map"], false);
      if (!old) $("visits-flow").replaceChildren(el("p", "Loading…", "visits-empty"));
      await arrivals(next);
      if (mine !== run) return true;
      await Promise.race([document.fonts.ready, pause(800)]); // labels are measured, but never wait long for a font
      flow(); refs();
      return true;
    } catch (e) {
      if (mine !== run) return false;
      say(e.message);
      if (e.badKey) { localStorage.removeItem(KEY); key = null; show("connect"); }
      return false;
    } finally {
      if (mine === run) busy(["map", "flow"], false);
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
    timer = setTimeout(() => { if (view) { map(); place(view.place || null); flow(); chart(); } }, 120);
  });

  if (key) { say("Loading…"); load(true); } else show("connect");
})();

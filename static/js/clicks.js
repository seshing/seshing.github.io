/* Counts clicks on links that leave the site (papers, code, profiles) and on files such as the CV.
   Loaded by the website and the three project pages; GoatCounter does the counting. */
(() => {
  const count = (e) => {
    if (e.type === "auxclick" && e.button !== 1) return;
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || !window.goatcounter || !goatcounter.count) return;
    const url = new URL(a.href, location.href);
    const email = url.protocol === "mailto:";
    if (!email && url.origin === location.origin && !/\.(pdf|pptx?|zip)$/i.test(url.pathname)) return;
    const clean = (s) => (s || "").replace(/[↗→]/g, "").replace(/\s+/g, " ").trim();
    const host = email ? "Email" : url.hostname.replace(/^www\./, "");
    const card = a.closest("li, article, .video-card, .publication-item");
    const about = clean(card && card.querySelector("h1, h2, h3, h4")?.textContent).split(" - CGPA")[0];
    let kind = clean(a.innerText) || clean(a.getAttribute("aria-label")) || host;
    if (about && kind.includes(about)) kind = host;
    goatcounter.count({
      event: true,
      path: `click ${location.pathname} ${email ? "email" : host + (url.searchParams.get("v") ? "/" + url.searchParams.get("v") : url.pathname)}`,
      title: about ? `${kind} · ${about}` : kind,
    });
  };
  addEventListener("click", count, true);
  addEventListener("auxclick", count, true);
})();

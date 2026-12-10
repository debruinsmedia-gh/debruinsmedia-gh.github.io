/* Gemaakt door DBM Suite. Galerij met rijen van gelijke hoogte, filterknoppen en vergroten. Geen externe code. */
(() => {
  "use strict";
  const galerijen = [...document.querySelectorAll(".dbm-galerij")];
  const metselwerk = [...document.querySelectorAll(".dbm-kolommen")];
  if (!document.querySelector(".dbm-foto")) return;
  // De volgorde van de foto's onthouden (kolommen zetten ze anders in de pagina; vergroten volgt jouw volgorde)
  document.querySelectorAll(".dbm-foto").forEach((a, i) => { a.dataset.volg = i; });
  const css = (naam, standaard) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(naam)) || standaard;

  // Rijen met gelijke hoogte, zonder foto's bij te snijden
  function schik(g) {
    const breedte = g.clientWidth;
    if (!breedte) return;
    const gap = css("--dbm-tussenruimte", 6), standaard = css("--dbm-rijhoogte", 270);
    // Eén hoogte, of een hoogte per rij ('380,260,300'): rijen voorbij de lijst krijgen de laatste
    const lijst = String(g.dataset.rijhoogte || "").split(",").map(Number).filter((x) => x > 0);
    const factor = breedte < 500 ? 0.56 : breedte < 900 ? 0.78 : 1;
    let nr = 0;
    const doelVan = (n) => (lijst.length ? lijst[Math.min(n, lijst.length - 1)] : standaard) * factor;
    let doel = doelVan(0);
    const items = [...g.querySelectorAll(".dbm-foto:not(.verborgen)")];
    const zet = (rij, h, vol) => {
      let gebruikt = 0;
      rij.forEach(({ el, ar }, i) => {
        let w = Math.floor(ar * h * 100) / 100;
        if (vol && i === rij.length - 1) w = breedte - gap * (rij.length - 1) - gebruikt - 0.5;
        gebruikt += w;
        el.style.width = `${w}px`;
        el.style.height = `${h.toFixed(2)}px`;
      });
    };
    let rij = [], som = 0;
    for (const el of items) {
      const ar = (+el.dataset.w || 3) / (+el.dataset.h || 2);
      rij.push({ el, ar });
      som += ar;
      if (som * doel + gap * (rij.length - 1) >= breedte) {
        zet(rij, (breedte - gap * (rij.length - 1)) / som, true);
        rij.forEach(({ el }) => { el.dataset.rij = nr; });
        rij = []; som = 0; nr += 1; doel = doelVan(nr);
      }
    }
    if (rij.length) { zet(rij, Math.min(doel, (breedte - gap * (rij.length - 1)) / som), false); rij.forEach(({ el }) => { el.dataset.rij = nr; }); }
    g.classList.add("dbm-rijen");
  }
  // Kolommen en mozaïek: elke foto in de kortste kolom, alle foto's heel
  function metsel(g) {
    const breedte = g.clientWidth;
    if (!breedte) return;
    const mozaiek = g.classList.contains("dbm-mozaiek");
    const aantal = breedte < 560 ? 2 : breedte < (mozaiek ? 1100 : 1000) ? 3 : 4;
    if (g.dataset.kolommen === String(aantal) && g.classList.contains("geschikt")) return;
    const fotos = [...g.querySelectorAll(".dbm-foto")].sort((a, b) => a.dataset.volg - b.dataset.volg);
    const kolommen = Array.from({ length: aantal }, () => { const k = document.createElement("div"); k.className = "dbm-kolom"; return k; });
    const hoogte = new Array(aantal).fill(0);
    for (const a of fotos) {
      if (a.classList.contains("verborgen")) { kolommen[0].append(a); continue; }
      const i = hoogte.indexOf(Math.min(...hoogte));
      kolommen[i].append(a);
      hoogte[i] += (+a.dataset.h || 2) / (+a.dataset.w || 3);
    }
    g.replaceChildren(...kolommen);
    g.dataset.kolommen = String(aantal);
    g.classList.add("geschikt");
  }
  // Als jij de rijen verandert (de rijhoogte in DBM Suite, of een filterknop), schuiven de foto's vloeiend naar hun nieuwe
  // plek. Verandert alleen de ruimte (venster breder of smaller, schuifbalk, het laden van de pagina), dan staan ze meteen
  // goed, zonder beweging: anders schuiven foto's even over elkaar heen. Pas als de foto's geladen zijn, en niet bij
  // 'minder beweging'. Alleen foto's die in beeld zijn, bewegen.
  const rustig = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let geladen = document.readyState === "complete";
  if (!geladen) window.addEventListener("load", () => setTimeout(() => { geladen = true; }, 300), { once: true });
  const inBeeld = (r) => r.bottom > -100 && r.top < innerHeight + 100;
  function schikMetBeweging(g) {
    if (!geladen || rustig || !g.classList.contains("dbm-rijen") || !Element.prototype.animate) { schik(g); return; }
    const fotos = [...g.querySelectorAll(".dbm-foto:not(.verborgen)")];
    const voor = new Map(fotos.map((el) => [el, el.getBoundingClientRect()]));
    const rijVoor = new Map(fotos.map((el) => [el, el.dataset.rij]));
    fotos.forEach((el) => el.getAnimations().forEach((a) => { if (a.id === "dbm-rij") a.cancel(); }));
    schik(g);
    fotos.forEach((el) => {
      const a = voor.get(el), b = el.getBoundingClientRect();
      if (!b.width || !b.height || (!inBeeld(a) && !inBeeld(b))) return;
      // Naar een andere rij (of net weer zichtbaar door een filter): op de nieuwe plek zacht verschijnen, in plaats van
      // dwars over de andere foto's heen te schuiven
      if (!a.width || rijVoor.get(el) !== el.dataset.rij) {
        el.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { id: "dbm-rij", duration: 420, easing: "ease-out" });
        return;
      }
      const dx = a.left - b.left, dy = a.top - b.top, sx = a.width / b.width, sy = a.height / b.height;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005) return;
      el.animate([{ transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
                  { transformOrigin: "0 0", transform: "none" }], { id: "dbm-rij", duration: 420, easing: "cubic-bezier(.2, .7, .2, 1)" });
    });
  }
  let gepland = 0, metBeweging = false;
  const allesSchikken = (beweeg = false) => {
    metBeweging = metBeweging || beweeg === true;
    cancelAnimationFrame(gepland);
    gepland = requestAnimationFrame(() => {
      const b = metBeweging; metBeweging = false;
      galerijen.forEach((g) => (b ? schikMetBeweging(g) : schik(g)));
      metselwerk.forEach(metsel);
    });
  };
  window.dbmGalerijSchikken = () => allesSchikken(true);  // DBM Suite (Bewerken): na het verschuiven van de rijhoogte
  const ruimte = () => allesSchikken(false);
  if ("ResizeObserver" in window) [...galerijen, ...metselwerk].forEach((g) => new ResizeObserver(ruimte).observe(g));
  else window.addEventListener("resize", ruimte);
  allesSchikken();

  // Filterknoppen (alleen op de overzichtspagina)
  const tabs = [...document.querySelectorAll(".dbm-tab")];
  function filter(waarde) {
    tabs.forEach((t) => {
      const aan = t.dataset.filter === waarde;
      t.classList.toggle("actief", aan);
      t.setAttribute("aria-pressed", String(aan));
    });
    document.querySelectorAll(".dbm-foto").forEach((f) => f.classList.toggle("verborgen", !!waarde && f.dataset.cat !== waarde));
    metselwerk.forEach((g) => g.classList.remove("geschikt"));
    allesSchikken(true);
    try { history.replaceState(null, "", waarde ? `#${waarde}` : location.pathname); } catch (e) { /* in een frame soms niet toegestaan */ }
  }
  tabs.forEach((t) => t.addEventListener("click", () => filter(t.dataset.filter)));
  const begin = decodeURIComponent(location.hash.slice(1));
  if (begin && tabs.some((t) => t.dataset.filter === begin)) filter(begin);

  // Vergroten
  const ICOON = {
    sluit: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    vorige: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    volgende: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  };
  let lb, img, teller, titel, lijst = [], index = 0, terugFocus = null, startX = null;
  function knop(klasse, label, icoon) {
    const b = document.createElement("button");
    b.type = "button"; b.className = klasse; b.setAttribute("aria-label", label); b.innerHTML = icoon;
    return b;
  }
  function maak() {
    lb = document.createElement("div");
    lb.className = "dbm-lb"; lb.hidden = true;
    lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", "Foto vergroot");
    const fig = document.createElement("figure");
    img = document.createElement("img");
    img.addEventListener("load", () => img.classList.add("geladen"));
    fig.append(img);
    const onder = document.createElement("div");
    onder.className = "dbm-lb-onder";
    titel = document.createElement("span"); teller = document.createElement("span");
    onder.append(titel, teller);
    const sluit = knop("dbm-lb-sluit", "Sluiten", ICOON.sluit);
    const vorige = knop("dbm-lb-vorige", "Vorige foto", ICOON.vorige);
    const volgende = knop("dbm-lb-volgende", "Volgende foto", ICOON.volgende);
    sluit.addEventListener("click", dicht);
    vorige.addEventListener("click", () => toon(index - 1));
    volgende.addEventListener("click", () => toon(index + 1));
    lb.addEventListener("click", (e) => { if (e.target === lb || e.target === fig) dicht(); });
    lb.addEventListener("pointerdown", (e) => { startX = e.clientX; });
    lb.addEventListener("pointerup", (e) => {
      if (startX === null) return;
      const dx = e.clientX - startX; startX = null;
      if (Math.abs(dx) > 50) toon(index + (dx < 0 ? 1 : -1));
    });
    lb.append(fig, onder, sluit, vorige, volgende);
    document.body.append(lb);
    document.addEventListener("keydown", (e) => {
      if (lb.hidden) return;
      if (e.key === "Escape") dicht();
      else if (e.key === "ArrowLeft") toon(index - 1);
      else if (e.key === "ArrowRight") toon(index + 1);
    });
  }
  function toon(i) {
    index = (i + lijst.length) % lijst.length;
    const a = lijst[index];
    img.classList.remove("geladen");
    img.src = a.href;
    img.alt = a.querySelector("img")?.alt || "";
    titel.textContent = tabs.length ? a.dataset.titel || "" : "";
    teller.textContent = `${index + 1} / ${lijst.length}`;
    [index + 1, index - 1].forEach((n) => { const v = lijst[(n + lijst.length) % lijst.length]; if (v) new Image().src = v.href; });
  }
  function open(a) {
    if (!lb) maak();
    lijst = [...(a.closest("main") || document).querySelectorAll(".dbm-foto:not(.verborgen)")].sort((x, y) => x.dataset.volg - y.dataset.volg);
    terugFocus = a;
    lb.hidden = false;
    requestAnimationFrame(() => lb.classList.add("open"));
    document.documentElement.style.overflow = "hidden";
    toon(lijst.indexOf(a));
    lb.querySelector(".dbm-lb-sluit").focus();
  }
  function dicht() {
    lb.classList.remove("open");
    lb.hidden = true;
    img.removeAttribute("src");
    document.documentElement.style.overflow = "";
    terugFocus?.focus();
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest(".dbm-foto");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    open(a);
  });
})();

/* Gemaakt door DBM Suite. Dit bestand wordt bij elke update vervangen. */
/* (4.40) Films soepel afspelen. Hoe snel komt een film echt binnen, en hoeveel moet er klaarstaan voordat hij (verder) speelt?
   Gemeten tijdens het laden, elke seconde: hoeveel seconden film er bij kwamen × de bitrate van die versie. Twee gemiddelden
   (een snel en een rustig) en de laagste telt: na een dip meteen voorzichtiger, pas na een tijdje weer hoger. Een versie past
   als hij er met ruimte in past (× 1,3: drukke stukken in de film en het geluid). Hoeveel er klaar moet staan, volgt uit de
   rest van de film en de verhouding tussen je snelheid en de bitrate: kan de verbinding de versie ruim aan, dan een paar
   seconden; anders zoveel dat hij tot het eind kan doorspelen. */
var DBMFilm = (function () {
  var SLEUTEL = "dbm-film-meting", RUIMTE = 1.3;
  var m = { snel: 0, rustig: 0, n: 0 };
  try { var o = JSON.parse(sessionStorage.getItem(SLEUTEL) || "null"); if (o && o.n > 0 && o.snel > 0) m = o; } catch (e) { /* */ }
  function bewaar() { try { sessionStorage.setItem(SLEUTEL, JSON.stringify(m)); } catch (e) { /* */ } }
  function schat() { return m.n >= 1 ? Math.min(m.snel, m.rustig) : 0; }  // kbps; 0 = nog niet gemeten
  function erbij(kbps) {
    if (!(kbps > 0)) return;
    if (!m.n) { m.snel = kbps; m.rustig = kbps; }
    else {
      m.snel += 0.5 * (kbps - m.snel);
      m.rustig = m.n < 5 ? (m.rustig * m.n + kbps) / (m.n + 1) : m.rustig + 0.2 * (kbps - m.rustig);  // eerst het gemiddelde
    }
    m.n++; bewaar();
  }
  function verlaag(kbps) {  // het haperde echt: niet hoger dan dit
    if (!(kbps > 0)) return;
    m.snel = Math.min(m.snel || kbps, kbps); m.rustig = Math.min(m.rustig || kbps, kbps); m.n = Math.max(m.n, 3); bewaar();
  }
  function bitrate(bron, video) {  // kbps van een versie; met de bestandsgrootte erbij: wat het bestand echt gemiddeld vraagt
    var k = (bron && bron.kbps) || 0;
    if (bron && bron.bytes && video && video.duration > 1) k = Math.max(k, bron.bytes * 8 / video.duration / 1000);
    return k;
  }
  function vooruit(video) {  // seconden film die klaarstaan vanaf waar hij nu is
    var t = video.currentTime, b = video.buffered;
    for (var i = 0; i < b.length; i++) if (b.start(i) <= t + 0.3 && b.end(i) > t) return b.end(i) - t;
    return 0;
  }
  function totaal(video) { var s = 0, b = video.buffered; for (var i = 0; i < b.length; i++) s += b.end(i) - b.start(i); return s; }
  function rest(video) { return video.duration > 0 ? Math.max(0, video.duration - video.currentTime) : 30; }
  function past(bron, kbps, marge) { return !bron.kbps || bron.kbps * (marge || RUIMTE) <= kbps; }
  // Seconden film die klaar moeten staan om zonder haperen tot het eind te spelen
  function nodig(bron, video, kbps) {
    var B = bitrate(bron, video) * 1.15, R = kbps === undefined ? schat() : kbps, r = rest(video), basis = Math.min(r, 3);
    if (!R || !B) return Math.min(r, 5);  // nog niet gemeten: een paar seconden
    if (R >= B * 1.25) return basis;
    return Math.min(r, r * (1 - R / B) * 1.2 + basis);
  }
  function wachttijd(bron, video, over) {  // ongeveer hoeveel seconden het laden van 'over' seconden film nog duurt
    var R = schat(), B = bitrate(bron, video);
    return R && B ? over * B / R : 0;
  }
  // Meet zolang de film laadt, in stukken waarin er echt iets binnenkwam: elke 2 seconden, en als de browser stopt met
  // laden (genoeg vooruit, of alles binnen) tot het laatste moment dat er nog iets bijkwam. Het eerste halve seconde
  // (verbinding opzetten, het begin van het bestand) telt niet, en een stuk korter dan 0,3 seconde ook niet (uit de cache).
  // Ligt het laden 2 seconden stil terwijl er bijna niets klaarstaat, dan telt dat als traag.
  function volg(video, bron) {
    var start = performance.now(), stuk = null, stil = 0, uit = false, vorige = totaal(video);
    function meting(s0, t0, s1, t1, B) { if (t1 - t0 >= 300 && s1 > s0) erbij(Math.min((s1 - s0) * B / ((t1 - t0) / 1000), B * 25, 1000000)); }
    var klok = setInterval(function () {
      if (uit) return;
      if (!video.isConnected) { stop(); return; }
      var nu = performance.now(), s = totaal(video), B = bitrate(bron, video), groeit = s > vorige + 0.02;
      var heel = video.duration > 0 && s >= video.duration - 0.3, laadt = video.networkState === 2 && !heel;
      vorige = s;
      if (!B || video.seeking) { stuk = null; return; }
      if (laadt) {
        if (groeit) {
          stil = 0;
          if (!stuk) { if (nu - start > 500) stuk = { s: s, t: nu, ls: s, lt: nu }; }
          else { stuk.ls = s; stuk.lt = nu; }
        } else if (video.currentTime > 0.5 && vooruit(video) < 3 && ++stil >= 8) { erbij(B * 0.3); stil = 0; }
        if (stuk && nu - stuk.t >= 2000) { meting(stuk.s, stuk.t, stuk.ls, stuk.lt, B); stuk = { s: stuk.ls, t: stuk.lt, ls: stuk.ls, lt: stuk.lt }; }
      } else {
        if (stuk) { if (groeit) { stuk.ls = s; stuk.lt = nu; } meting(stuk.s, stuk.t, stuk.ls, stuk.lt, B); }
        stuk = null;
        if (heel) stop();
      }
    }, 250);
    function stop() { uit = true; clearInterval(klok); }
    return stop;
  }
  // De hele film (die versie) eerst binnenhalen, dan speelt hij vanaf je eigen apparaat: zeker zonder haperen, ook als de
  // verbinding trager is dan de film. Kan alleen als de filmopslag dat toestaat (CORS); anders mislukt het en speelt hij
  // zo goed als het gaat. voortgang(deel 0-1, seconden nog). Geeft { klaar: Promise met een adres, stop() }.
  function helemaal(bron, voortgang) {
    var ctrl = window.AbortController ? new AbortController() : null, t0 = performance.now(), gestopt = false;
    var klaar = fetch(bron.src, { mode: "cors", credentials: "omit", signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
      if (!r.ok || !r.body || !r.body.getReader) throw new Error("niet te downloaden");
      var totaalB = Number(r.headers.get("Content-Length")) || bron.bytes || 0, binnen = 0, delen = [], lezer = r.body.getReader();
      var stukT = performance.now(), stukB = 0;
      function lees() {
        return lezer.read().then(function (x) {
          if (x.done) return new Blob(delen, { type: "video/mp4" });
          delen.push(x.value); binnen += x.value.length; stukB += x.value.length;
          var nu = performance.now();
          if (nu - stukT >= 2000) { erbij(stukB * 8 / ((nu - stukT) / 1000) / 1000); stukT = nu; stukB = 0; }
          var kbps = binnen * 8 / Math.max(0.2, (nu - t0) / 1000) / 1000;
          if (voortgang && totaalB) voortgang(Math.min(1, binnen / totaalB), kbps ? (totaalB - binnen) * 8 / 1000 / kbps : 0);
          return lees();
        });
      }
      return lees();
    }).then(function (blob) { if (gestopt) throw new Error("gestopt"); return URL.createObjectURL(blob); });
    return { klaar: klaar, stop: function () { gestopt = true; if (ctrl) try { ctrl.abort(); } catch (e) { /* */ } } };
  }
  // Pas (verder) spelen als er genoeg klaarstaat. Laadt de browser niet verder vooruit (hij houdt zelf een grens aan),
  // dan na 4 seconden toch. bijVoortgang(deel 0-1, seconden wachten) voor een balkje; max: niet langer wachten dan dit
  // aantal seconden film (stille filmlussen).
  function wachtOp(video, bron, klaar, bijVoortgang, max) {
    var vorige = -1, stilSinds = performance.now(), uit = false;
    function kijk() {
      if (uit) return;
      var v = vooruit(video), n = nodig(bron, video), r = rest(video);
      if (max) n = Math.min(n, max);
      if (v > vorige + 0.05) { vorige = v; stilSinds = performance.now(); }
      if (bijVoortgang) bijVoortgang(n > 0 ? Math.min(1, v / n) : 1, wachttijd(bron, video, Math.max(0, n - v)));
      var genoeg = v >= n - 0.1 || v >= r - 0.3 || (v > 1.5 && performance.now() - stilSinds > 4000);
      if (video.readyState >= 3 && genoeg) { stop(); klaar(); }
    }
    var klok = setInterval(kijk, 250);
    video.addEventListener("progress", kijk);
    function stop() { uit = true; clearInterval(klok); video.removeEventListener("progress", kijk); }
    kijk();
    return stop;
  }
  function mbit(kbps) { return kbps >= 10000 ? Math.round(kbps / 1000) : Math.round(kbps / 100) / 10; }
  return { schat: schat, verlaag: verlaag, bitrate: bitrate, vooruit: vooruit, past: past, nodig: nodig, volg: volg,
           wachtOp: wachtOp, wachttijd: wachttijd, helemaal: helemaal, mbit: mbit, RUIMTE: RUIMTE };
})();

/* Opslag op het apparaat van de bezoeker (IndexedDB) voor Photobooth-strip ontwerpen: het ontwerp met eigen afbeeldingen,
   en de afbeelding die met de aanvraag meegaat. Er gaat niets naar een server tot iemand de aanvraag verstuurt. */
var dbmOntwerpOpslag = (function () {
  function open() {
    return new Promise(function (ok, fout) {
      if (!window.indexedDB) { fout(new Error("geen opslag")); return; }
      var r;
      try { r = indexedDB.open("dbm-stripontwerp", 1); } catch (x) { fout(x); return; }
      r.onupgradeneeded = function () { r.result.createObjectStore("ontwerp"); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { fout(r.error); };
    });
  }
  function doe(soort, werk) {
    return open().then(function (db) {
      return new Promise(function (ok, fout) {
        var t = db.transaction("ontwerp", soort), uit = werk(t.objectStore("ontwerp"));
        t.oncomplete = function () { ok(uit && uit.result); db.close(); };
        t.onerror = t.onabort = function () { fout(t.error); db.close(); };
      });
    });
  }
  return {
    zet: function (sleutel, waarde) { return doe("readwrite", function (st) { st.put(waarde, sleutel); }); },
    lees: function (sleutel) { return doe("readonly", function (st) { return st.get(sleutel); }); }
  };
})();
(function () {
  "use strict";
  var html = document.documentElement;
  var kop = document.querySelector(".kop");

  // Kopbalk wordt wit zodra je begint te scrollen
  function bijScrollen() { if (kop) kop.classList.toggle("vast", window.scrollY > 24); }
  window.addEventListener("scroll", bijScrollen, { passive: true });
  bijScrollen();

  // Menu op telefoon en tablet
  var knop = document.querySelector(".menuknop");
  function zetMenu(open) {
    html.classList.toggle("menu-open", open);
    knop.setAttribute("aria-expanded", String(open));
    var tekst = knop.querySelector(".tekst");
    if (tekst) tekst.textContent = open ? "Sluiten" : "Menu";
  }
  if (knop) {
    knop.addEventListener("click", function () { zetMenu(!html.classList.contains("menu-open")); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && html.classList.contains("menu-open")) { zetMenu(false); knop.focus(); }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".menu a"), function (a) {
      a.addEventListener("click", function () { zetMenu(false); });
    });
    // Past het menu niet op één regel (veel pagina's)? Dan ook op een groot scherm het uitklapmenu.
    // Eerst probeert het menu het met minder ruimte tussen de woorden (menu-krap), pas daarna het uitklapmenu.
    var meetMenu = function () {
      html.classList.remove("menu-smal", "menu-krap");
      if (window.innerWidth < 1180) return;
      var past = function () { return !kop || kop.scrollWidth <= kop.clientWidth + 1; };
      if (!past()) html.classList.add("menu-krap");
      if (!past()) { html.classList.remove("menu-krap"); html.classList.add("menu-smal"); }
      if (!html.classList.contains("menu-smal") && html.classList.contains("menu-open")) zetMenu(false);
    };
    window.addEventListener("resize", meetMenu);
    meetMenu();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(meetMenu);
    window.dbmMeetMenu = meetMenu;
  }

  // Subpagina's: het pijltje naast een menu-item klapt het uitklapmenu open (voor touch en toetsenbord)
  Array.prototype.forEach.call(document.querySelectorAll(".menu .sub-knop"), function (k) {
    k.addEventListener("click", function (e) {
      e.stopPropagation();
      var li = k.closest(".met-sub"), open = !li.classList.contains("open");
      Array.prototype.forEach.call(document.querySelectorAll(".menu .met-sub.open"), function (x) { x.classList.remove("open"); x.querySelector(".sub-knop").setAttribute("aria-expanded", "false"); });
      li.classList.toggle("open", open); k.setAttribute("aria-expanded", String(open));
    });
  });
  document.addEventListener("click", function () {
    Array.prototype.forEach.call(document.querySelectorAll(".menu .met-sub.open"), function (x) { x.classList.remove("open"); });
  });

  // Mededelingsbanner: wegklikken geldt voor dit bezoek
  var mededeling = document.querySelector(".mededeling");
  if (mededeling) {
    try { if (sessionStorage.getItem("dbm-mededeling") === mededeling.textContent.trim()) html.classList.add("mededeling-weg"); } catch (e) { /* geen opslag */ }
    mededeling.querySelector(".mededeling-sluit").addEventListener("click", function () {
      if (html.classList.contains("bw-aan")) return;  // in DBM Suite blijft hij staan
      html.classList.add("mededeling-weg");
      try { sessionStorage.setItem("dbm-mededeling", mededeling.textContent.trim()); } catch (e) { /* geen opslag */ }
    });
  }

  // Kaart: Google Maps pas laden als je erop klikt (geen cookies van Google zonder dat je dat wilt)
  Array.prototype.forEach.call(document.querySelectorAll(".kaart-vak"), function (vak) {
    var knop = vak.querySelector(".kaart-laden");
    if (!knop) return;
    knop.addEventListener("click", function () {
      if (html.classList.contains("bw-aan")) return;
      var f = document.createElement("iframe");
      f.title = "Kaart van " + vak.getAttribute("data-kaart");
      f.loading = "lazy"; f.referrerPolicy = "no-referrer-when-downgrade";
      f.src = "https://www.google.com/maps?q=" + encodeURIComponent(vak.getAttribute("data-kaart")) + "&output=embed";
      knop.replaceWith(f);
    });
  });

  // Fotocarrousel: vegen, pijltjes, stippen en (als je dat wilt) vanzelf doorschuiven
  Array.prototype.forEach.call(document.querySelectorAll(".carrousel"), function (c) {
    var baan = c.querySelector(".carrousel-baan"), stippen = c.querySelectorAll(".carrousel-stippen button");
    var dias = Array.prototype.filter.call(c.querySelectorAll(".carrousel-dia"), function (d) { return !d.querySelector(".foto-kies"); });
    if (!baan || dias.length < 2) { Array.prototype.forEach.call(c.querySelectorAll(".carrousel-pijl, .carrousel-stippen"), function (x) { x.hidden = true; }); return; }
    var nu = 0;
    var ga = function (i) { nu = (i + dias.length) % dias.length; baan.scrollTo({ left: dias[nu].offsetLeft - baan.offsetLeft, behavior: "smooth" }); };
    var bij = function () {
      var i = Math.round(baan.scrollLeft / Math.max(1, baan.clientWidth));
      nu = Math.max(0, Math.min(dias.length - 1, i));
      Array.prototype.forEach.call(stippen, function (s, j) { if (j === nu) s.setAttribute("aria-current", "true"); else s.removeAttribute("aria-current"); });
    };
    baan.addEventListener("scroll", function () { window.requestAnimationFrame(bij); }, { passive: true });
    c.querySelector(".vorige").addEventListener("click", function () { ga(nu - 1); });
    c.querySelector(".volgende").addEventListener("click", function () { ga(nu + 1); });
    Array.prototype.forEach.call(stippen, function (s, j) { s.addEventListener("click", function () { ga(j); }); });
    baan.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { e.preventDefault(); ga(nu - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); ga(nu + 1); }
    });
    // Met de muis slepen (op een telefoon of touchpad veeg je al vanzelf): een stukje slepen = de volgende of vorige foto
    var sleep = null;
    baan.classList.add("sleepbaar");
    baan.addEventListener("dragstart", function (e) { e.preventDefault(); });
    baan.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0 || html.classList.contains("bw-aan")) return;
      sleep = { x: e.clientX, links: baan.scrollLeft, van: nu, bewogen: false };
    });
    window.addEventListener("pointermove", function (e) {
      if (!sleep) return;
      var dx = e.clientX - sleep.x;
      if (!sleep.bewogen && Math.abs(dx) < 6) return;
      if (!sleep.bewogen) { sleep.bewogen = true; baan.classList.add("sleept"); }
      baan.scrollLeft = sleep.links - dx;
    });
    function laatLos(e) {
      if (!sleep) return;
      var s = sleep, dx = (e && typeof e.clientX === "number" ? e.clientX : s.x) - s.x; sleep = null;
      if (!s.bewogen) return;
      baan.classList.remove("sleept");
      var drempel = Math.min(80, baan.clientWidth * .12);
      ga(Math.max(0, Math.min(dias.length - 1, dx < -drempel ? s.van + 1 : dx > drempel ? s.van - 1 : s.van)));
      gesleept = Date.now();
    }
    var gesleept = 0;  // na slepen geen klik op de foto (bijvoorbeeld het vergrootvenster)
    baan.addEventListener("click", function (k) { if (Date.now() - gesleept < 350) { k.preventDefault(); k.stopPropagation(); } }, true);
    window.addEventListener("pointerup", laatLos);
    window.addEventListener("pointercancel", laatLos);
    bij();
    var tempo = { langzaam: 7000, normaal: 5000, snel: 3000 }[c.getAttribute("data-snelheid")];
    if (!tempo || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var pauze = false;
    ["mouseenter", "focusin", "touchstart"].forEach(function (t) { c.addEventListener(t, function () { pauze = true; }, { passive: true }); });
    ["mouseleave", "focusout"].forEach(function (t) { c.addEventListener(t, function () { pauze = false; }); });
    setInterval(function () {
      if (pauze || document.hidden || html.classList.contains("bw-aan")) return;
      var r = c.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      ga(nu + 1);
    }, tempo);
  });

  // Bijgesneden foto's (DBM Suite › Foto bewerken): in elk formaat het deel van je kader dat erin past, zo dicht mogelijk
  // rond het middelpunt. Wat je hebt weggesneden komt nooit in beeld. De klasse uc-l-t-b-h-mx-my-v bevat de getallen.
  var UC = /(?:^|\s)uc-(\d+)-(\d+)-(\d+)-(\d+)-(\d+)-(\d+)-(\d+)(?:\s|$)/;
  function plaatsUitsnede(img) {
    var m = UC.exec(img.className); if (!m) return;
    var bw = img.clientWidth, bh = img.clientHeight; if (!bw || !bh) return;
    var W = Number(img.getAttribute("width")) || img.naturalWidth, H = Number(img.getAttribute("height")) || img.naturalHeight;
    if (!W || !H) { W = Number(m[7]) / 100; H = 1; }
    var l = m[1] / 1000, t = m[2] / 1000, b = m[3] / 1000, h = m[4] / 1000, mx = m[5] / 1000, my = m[6] / 1000;
    var a = bw / bh, ai = W / H, ra = b * ai / h, ww, wh;
    if (a < ra) { wh = h; ww = wh * a / ai; } else { ww = b; wh = ww * ai / a; }   // past altijd binnen je kader
    var wl = Math.min(Math.max(mx - ww / 2, l), l + b - ww), wt = Math.min(Math.max(my - wh / 2, t), t + h - wh);
    var s0 = Math.max(bw / W, bh / H), s = bw / (ww * W), z = Math.max(1, s / s0);
    var links = -wl * W * s, boven = -wt * H * s;              // waar de linkerbovenhoek van de foto moet komen
    img.style.objectFit = "cover";
    img.style.transformOrigin = "50% 50%";
    img.style.objectPosition = (bw / 2 + (links - bw / 2) / z).toFixed(2) + "px " + (bh / 2 + (boven - bh / 2) / z).toFixed(2) + "px";
    img.style.scale = z.toFixed(4);
  }
  var uitsneden = document.querySelectorAll("img[class*='uc-'], video[class*='uc-']");
  if (uitsneden.length) {
    var hermeet = function () { Array.prototype.forEach.call(uitsneden, plaatsUitsnede); };
    if ("ResizeObserver" in window) {
      var ro = new ResizeObserver(function (items) { items.forEach(function (it) { plaatsUitsnede(it.target); }); });
      Array.prototype.forEach.call(uitsneden, function (img) { ro.observe(img); });
    } else window.addEventListener("resize", hermeet);
    hermeet();
    window.dbmUitsnede = plaatsUitsnede;
  }

  // De grote foto: flits en ontwikkelen zodra hij geladen is
  var held = document.querySelector(".held-groot, .held-midden");
  if (held) {
    var img = held.querySelector(".held-foto img");
    var klaar = function () { held.classList.add("ontwikkeld"); klaar = function () {}; };
    if (!img || (img.complete && img.naturalWidth)) klaar();
    else {
      img.addEventListener("load", function () { klaar(); });
      img.addEventListener("error", function () { klaar(); });
      setTimeout(function () { klaar(); }, 3000);
    }
  }

  // ?beweging=1: toch alle beweging tonen (het voorbeeld in DBM Suite, als je computer op 'minder beweging' staat)
  var forceer = /[?&]beweging=1(&|$)/.test(location.search);
  var weinigBeweging = !forceer && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var spaarstand = !!(navigator.connection && navigator.connection.saveData);
  // In DBM Suite (het voorbeeld en de bewerkstand) spelen films altijd, ook als je computer op 'minder beweging' staat:
  // zo zie je wat bezoekers zien. Bezoekers met 'minder beweging' of databesparen zien alleen de voorbeeldfoto.
  var inDBMSuite = /[?&]bw=/.test(location.search);
  var filmsStil = (weinigBeweging || spaarstand) && !inDBMSuite;
  // Laadt een versie van een film niet (bijvoorbeeld 720p), dan eerst een andere versie proberen: eerst kleiner, dan groter.
  function volgendeBron(v) {
    var bronnen = null;
    try { bronnen = JSON.parse(v.getAttribute("data-bronnen") || "null"); } catch (x) { bronnen = null; }
    if (!bronnen || !bronnen.length) return false;
    var geprobeerd = v.dbmGeprobeerd = v.dbmGeprobeerd || [];
    var nu = v.currentSrc || v.getAttribute("src") || "";
    if (nu && geprobeerd.indexOf(nu) < 0) geprobeerd.push(nu);
    var hNu = (bronnen.filter(function (b) { return b.src === nu; })[0] || {}).h || 100000;
    var rest = bronnen.filter(function (b) { return geprobeerd.indexOf(b.src) < 0; });
    if (!rest.length) return false;
    rest.sort(function (a, b) {
      var ka = a.h <= hNu ? 0 : 1, kb = b.h <= hNu ? 0 : 1;
      return ka - kb || (ka ? a.h - b.h : b.h - a.h);
    });
    geprobeerd.push(rest[0].src);
    speelVanaf(v, rest[0].src);
    return true;
  }
  // Laadt geen enkele versie, dan zegt het voorbeeld in DBM Suite waarom (op je echte site blijft gewoon de voorbeeldfoto staan)
  function filmFout(v) {
    if (volgendeBron(v)) return;
    if (!inDBMSuite || !v.parentNode) return;
    var e = v.error, code = e ? e.code : 0, oud = v.parentNode.querySelector(".film-fout");
    if (oud) return;
    if (window.getComputedStyle(v.parentNode).position === "static") v.parentNode.style.position = "relative";
    var adressen = (v.dbmGeprobeerd && v.dbmGeprobeerd.length ? v.dbmGeprobeerd : [v.currentSrc || v.getAttribute("src") || ""]);
    var host = (adressen[0].match(/^https?:\/\/([^\/]+)/) || [])[1] || "je filmopslag";
    var namen = adressen.map(function (a) { var m = a.match(/(\d{3,4})p\.mp4/); return m ? m[1] + "p" : a; });
    var m = document.createElement("p"); m.className = "film-fout";
    m.textContent = "De film laadt niet" + (code === 4 ? ": " + namen.join(", ") + " niet gevonden op " + host +
      ". Werkt je filmadres al? Kijk bij Website › Films › Controleren." :
      code === 2 ? " (geen verbinding met " + host + ")" : code === 3 ? " (het bestand is kapot): " + namen.join(", ") : ": " + adressen[0]);
    v.parentNode.appendChild(m);
  }

  // Een film op de plek van een foto: welke versie (1080p, 720p of 480p) past bij de plek, het scherm en de verbinding?
  // Een stille filmlus hoeft niet scherper dan wat er op het scherm past; op een trage verbinding een stap lager.
  function filmNodig(el) {  // hoeveel beeldlijnen de plek nodig heeft (object-fit: cover, met scherpe schermen)
    var fb = Number(el.getAttribute("width")) || 16, fh = Number(el.getAttribute("height")) || 9;
    var w = el.clientWidth || (el.parentNode && el.parentNode.clientWidth) || window.innerWidth;
    var h = el.clientHeight || (el.parentNode && el.parentNode.clientHeight) || w * fh / fb;
    return Math.min(fb, fh) * Math.max(w / fb, h / fh) * Math.min(window.devicePixelRatio || 1, 2);
  }
  function filmBron(el, bronnen) { return filmKeuze(el, bronnen).src; }
  function filmKeuze(el, bronnen) {
    var nodig = filmNodig(el);
    // (4.11.3) niet meer de schatting van de browser (navigator.connection.downlink: vaak te laag, en nooit boven 10 Mbps),
    // maar wat de site zelf mat; zonder meting tot 1080p. Hapert het, dan gaat hij vanzelf een stap omlaag.
    var c = navigator.connection || {}, max = 1080, gem = DBMFilm.schat();  // (4.40) de gemeten snelheid (zie DBMFilm)
    if (c.saveData || /(^|-)2g$|^3g$/.test(c.effectiveType || "")) max = 480;
    if (window.innerWidth <= 700) max = Math.min(max, 720);
    var lijst = bronnen.filter(function (b) { return b.h <= max && (!gem || DBMFilm.past(b, gem)); });
    if (!lijst.length) lijst = [bronnen[bronnen.length - 1]];
    var gekozen = lijst[0];                                       // de grootste die mag …
    for (var i = 0; i < lijst.length; i++) if (lijst[i].h >= nodig * 0.8) gekozen = lijst[i];  // … of de kleinste die scherp genoeg is
    return gekozen;
  }
  function stapOmlaag(v, bronnen, huidig) {  // (4.40) echt haperen: meteen een versie lager die past, op dezelfde seconde
    var naWissel = true, stopMeten = DBMFilm.volg(v, huidig);  // (4.23.9) het laden na het begin of na een wissel telt niet
    v.addEventListener("playing", function () { naWissel = false; });
    v.addEventListener("waiting", function () {
      if (naWissel || v.seeking || !v.parentNode || v.paused) return;
      DBMFilm.verlaag(DBMFilm.bitrate(huidig, v) * 0.9);
      var kbps = DBMFilm.schat();
      var lager = bronnen.filter(function (b) { return b.h < huidig.h && DBMFilm.past(b, kbps); })[0]
        || bronnen.filter(function (b) { return b.h < huidig.h; }).slice(-1)[0];
      if (!lager) return;
      huidig = lager; naWissel = true;
      if (stopMeten) stopMeten();
      stopMeten = DBMFilm.volg(v, huidig);
      var t = v.currentTime;
      v.setAttribute("data-kwaliteit", lager.h + "p"); v.src = lager.src;
      v.addEventListener("loadedmetadata", function () {
        try { v.currentTime = t; } catch (x) { /* */ }
        DBMFilm.wachtOp(v, lager, function () { var p = v.play(); if (p && p.catch) p.catch(function () {}); }, null, 8);
      }, { once: true });
    });
  }
  // (4.11.3) De film bovenaan in 4K als dat kan: hij begint in de snelste goede versie (hooguit 1080p), meet hoe snel die
  // binnenkomt, en is de verbinding snel genoeg (anderhalf keer de 4K-bitrate) op een groot scherm, dan laadt de 4K-versie
  // op de achtergrond en vloeit hij er op dezelfde seconde zacht overheen. Alleen bij films met een 4K-versie.
  // (4.40) Alleen als de gemeten snelheid de 4K-versie ruim aankan (1,6 × zijn bitrate), en hij neemt het pas over als de
  // 4K-versie genoeg vooruit heeft geladen om zonder haperen verder te spelen.
  function heldNaar4K(v, bronnen, huidig, klaar) {
    var k4 = (bronnen || []).filter(function (b) { return b.h >= 2160 && b.kbps; })[0], c = navigator.connection || {};
    if (!k4 || !huidig || huidig.h >= 2160 || !huidig.kbps || c.saveData || window.innerWidth <= 700 || filmNodig(v) < 900) return;
    var pogingen = 0;
    function stop() { clearInterval(klok); }
    var klok = setInterval(function () {
      if (++pogingen > 20) { stop(); return; }
      var snel = DBMFilm.past(k4, DBMFilm.schat(), 1.6);
      if (v.paused || !snel) return;
      stop();
      var n = v.cloneNode(false);
      var opgeven = setTimeout(function () { if (!n.classList.contains("speelt")) { n.removeAttribute("src"); try { n.load(); } catch (x) { /* */ } n.remove(); } }, 30000);
      n.addEventListener("playing", function () { clearTimeout(opgeven); }, { once: true });
      n.removeAttribute("src"); n.classList.remove("speelt"); n.setAttribute("data-kwaliteit", "4K");
      n.muted = true; n.defaultMuted = true; n.loop = true; n.preload = "auto";
      v.parentNode.insertBefore(n, v.nextSibling);
      n.addEventListener("error", function () { n.remove(); }, { once: true });
      var pogingenNaar = 0;
      var probeer = function () {  // 4K klaarzetten een paar seconden verderop; was de film daar al voorbij, dan verderop
        var doel = v.currentTime + 3;
        if (!v.duration || doel > v.duration - 1) doel = 0.3;
        n.addEventListener("seeked", function () {
          DBMFilm.wachtOp(n, k4, function () {
            if (!n.parentNode) return;
            if (v.currentTime > doel + 0.2 && v.currentTime < doel + 30 && ++pogingenNaar < 4) { probeer(); return; }
            var wacht = function () {  // de 4K-versie start als de andere bij dezelfde seconde is
              if (!n.parentNode) return;
              var t = v.currentTime;
              if (!(t >= doel - 0.04 || t < doel - 4)) { requestAnimationFrame(wacht); return; }
              n.addEventListener("playing", function () {
                n.classList.add("speelt");
                setTimeout(function () { v.pause(); v.removeAttribute("src"); try { v.load(); } catch (x) { /* */ } v.remove(); if (klaar) klaar(n); }, 1300);
              }, { once: true });
              var p = n.play(); if (p && p.catch) p.catch(function () { n.remove(); });
            };
            wacht();
          });
        }, { once: true });
        try { n.currentTime = doel; } catch (x) { n.remove(); }
      };
      n.addEventListener("loadedmetadata", probeer, { once: true });
      n.src = k4.src;
    }, 1500);
  }
  // Begint bij het beeld van de voorbeeldfoto (data-start), zodat je de overgang van foto naar film niet ziet
  function speelVanaf(v, bron, versie) {
    var start = Number(v.getAttribute("data-start")) || 0;
    var speelNu = function () { var b = v.play(); if (b && b.catch) b.catch(function () { /* niet toegestaan: de foto blijft staan */ }); };
    // (4.40) eerst genoeg klaar (de voorbeeldfoto blijft zolang staan), dan soepel; hooguit 8 seconden film vooruit
    var speel = function () { if (versie) DBMFilm.wachtOp(v, versie, function () { if (v.dbmInBeeld !== false && !v.zelfGepauzeerd) speelNu(); }, null, 8); else speelNu(); };
    v.muted = true; v.defaultMuted = true; v.preload = "auto"; v.src = bron;
    if (start > 0.05) {
      v.addEventListener("loadedmetadata", function () {
        if (start < (v.duration || 0) - 0.3) {
          v.addEventListener("seeked", speel, { once: true });
          try { v.currentTime = start; } catch (x) { speel(); }
        } else speel();
      }, { once: true });
    } else speel();
  }
  window.dbmFilmBron = filmBron;

  // Video of film bovenaan: pas laden als de pagina er staat, en niet als je bewegend beeld of dataverbruik beperkt
  var video = document.querySelector(".held-video");
  var pauze = document.querySelector(".video-pauze");
  if (video && !filmsStil) {
    video.addEventListener("error", function () { filmFout(video); });
    var bronnenHeld = null;
    try { bronnenHeld = JSON.parse(video.getAttribute("data-bronnen") || "null"); } catch (x) { bronnenHeld = null; }
    var start = function () {
      var keuzeHeld = bronnenHeld && bronnenHeld.length ? filmKeuze(video, bronnenHeld) : null;
      var bron = keuzeHeld ? keuzeHeld.src
        : (window.innerWidth <= 700 && video.getAttribute("data-src-mobiel")) || video.getAttribute("data-src");
      video.addEventListener("playing", function () { video.classList.add("speelt"); }, { once: true });
      speelVanaf(video, bron, keuzeHeld);
      if (keuzeHeld) {
        video.setAttribute("data-kwaliteit", keuzeHeld.h + "p"); stapOmlaag(video, bronnenHeld, keuzeHeld);
        heldNaar4K(video, bronnenHeld, keuzeHeld, function (n) { video = n; });
      }
      if (pauze) {
        var woord = (pauze.getAttribute("aria-label") || "Video").split(" ")[0];  // 'Video' of 'Film'
        pauze.hidden = false;
        pauze.addEventListener("click", function () {
          if (video.paused) { video.play(); pauze.setAttribute("aria-label", woord + " pauzeren"); pauze.classList.remove("gepauzeerd"); }
          else { video.pause(); pauze.setAttribute("aria-label", woord + " afspelen"); pauze.classList.add("gepauzeerd"); }
        });
      }
    };
    if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
  }

  // Films op de plek van een foto (fotoblok, carrousel, fotovenster, kaart, pakket …): eerst de voorbeeldfoto; de film laadt
  // pas als hij bijna in beeld is en pauzeert buiten beeld. Een scherpere voorbeeldfoto op een grote plek.
  var filmFotos = document.querySelectorAll("video.foto-film[data-bronnen]");
  var inBewerkstand = /[?&]bw=/.test(location.search);
  var verb = navigator.connection || {};
  var snel = !spaarstand && !/(^|-)2g$|^3g$/.test(verb.effectiveType || "") && (!verb.downlink || verb.downlink >= 5);
  Array.prototype.forEach.call(filmFotos, function (v) {
    // voorbeeldfoto naar de plek: 800 px (zo staat hij in de pagina), 1600 px op een grotere plek, en de extra scherpe
    // (tot 2560 px) alleen op een grote, scherpe plek met snel internet
    var nodig = (v.clientWidth || 0) * (window.devicePixelRatio || 1);
    var groot = v.getAttribute("data-poster"), scherp = v.getAttribute("data-poster-scherp");
    if (scherp && snel && nodig > 1700) v.setAttribute("poster", scherp);
    else if (groot && nodig > 900) v.setAttribute("poster", groot);
  });
  if (filmFotos.length && !filmsStil && "IntersectionObserver" in window) {
    Array.prototype.forEach.call(filmFotos, function (v) { v.addEventListener("error", function () { filmFout(v); }); });
    var zetKnop = function (v) {  // pauzeknop (niet in een link, en niet in de bewerkstand van DBM Suite)
      var plek = v.parentNode;
      if (inBewerkstand || !plek || v.closest("a")) return;
      if (window.getComputedStyle(plek).position === "static") plek.style.position = "relative";
      var k = document.createElement("button");
      k.type = "button"; k.className = "film-pauze"; k.setAttribute("aria-label", "Film pauzeren"); k.innerHTML = "<span aria-hidden=\"true\"></span>";
      k.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        if (v.paused) { v.zelfGepauzeerd = false; var b = v.play(); if (b && b.catch) b.catch(function () {}); k.classList.remove("gepauzeerd"); k.setAttribute("aria-label", "Film pauzeren"); }
        else { v.zelfGepauzeerd = true; v.pause(); k.classList.add("gepauzeerd"); k.setAttribute("aria-label", "Film afspelen"); }
      });
      plek.appendChild(k);
    };
    var kijker = new IntersectionObserver(function (items) {
      items.forEach(function (it) {
        var v = it.target.dbmFilm; if (!v) return;
        v.dbmInBeeld = it.isIntersecting;
        if (it.isIntersecting) {
          if (v.zelfGepauzeerd) return;
          if (!v.getAttribute("src")) {
            var bronnen = null;
            try { bronnen = JSON.parse(v.getAttribute("data-bronnen")); } catch (x) { bronnen = null; }
            if (bronnen && bronnen.length) {
              var kz = filmKeuze(v, bronnen);
              v.setAttribute("data-kwaliteit", kz.h + "p"); speelVanaf(v, kz.src, kz); stapOmlaag(v, bronnen, kz); zetKnop(v);
            }
          } else if (v.paused) { var b = v.play(); if (b && b.catch) b.catch(function () {}); }
        } else if (v.getAttribute("src") && !v.paused) v.pause();
      });
    }, { rootMargin: "250px 0px", threshold: 0.01 });
    Array.prototype.forEach.call(filmFotos, function (v) {
      var plek = v.parentNode || v;  // het vak van de foto (een film in een fotovenster staat zelf vast in beeld)
      plek.dbmFilm = v;
      kijker.observe(plek);
    });
  }

  // Films van YouTube: pas laden als je op afspelen klikt
  Array.prototype.forEach.call(document.querySelectorAll(".film[data-youtube]"), function (film) {
    var knop = film.querySelector(".film-start");
    var plaatje = knop.querySelector("img");
    if (plaatje) plaatje.addEventListener("error", function () { plaatje.style.visibility = "hidden"; });
    knop.addEventListener("click", function () {
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + film.getAttribute("data-youtube") + "?autoplay=1&rel=0&modestbranding=1";
      f.title = "Film"; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.allowFullscreen = true;
      film.replaceChildren(f); film.classList.add("speelt");
    });
  });

  // Diensten in zwart-wit: welke kaarten in rust in kleur zijn (Website › Vormgeving). 'midden': de middelste van elke rij
  // met een oneven aantal (drie naast elkaar: de middelste); 'omenom': 1e, 3e, 5e …; 'omdetwee': 1e en 2e, 5e en 6e …
  if (document.body.classList.contains("zwartwit")) {
    var patroon = document.body.getAttribute("data-zwartwit") || "midden";
    var zetPatroon = function () {
      Array.prototype.forEach.call(document.querySelectorAll(".kaarten"), function (rij) {
        var kaarten = Array.prototype.filter.call(rij.children, function (k) { return k.classList.contains("kaart-dienst"); });
        kaarten.forEach(function (k) { k.classList.remove("zw-kleur"); });
        if (patroon === "omenom") kaarten.forEach(function (k, n) { if (n % 2 === 0) k.classList.add("zw-kleur"); });
        if (patroon === "omdetwee") kaarten.forEach(function (k, n) { if (n % 4 < 2) k.classList.add("zw-kleur"); });
        if (patroon === "midden") {
          var rijen = [];
          kaarten.forEach(function (k) {
            var laatste = rijen[rijen.length - 1];
            if (laatste && Math.abs(laatste[0].offsetTop - k.offsetTop) < 4) laatste.push(k); else rijen.push([k]);
          });
          rijen.forEach(function (r) { if (r.length >= 3 && r.length % 2 === 1) r[(r.length - 1) / 2].classList.add("zw-kleur"); });
        }
      });
    };
    zetPatroon();
    var patroonWacht = null;
    window.addEventListener("resize", function () { clearTimeout(patroonWacht); patroonWacht = setTimeout(zetPatroon, 150); });
    window.addEventListener("load", zetPatroon);
    // Op een telefoon of tablet (geen muis om op te wijzen) krijgt een foto ook kleur zodra de kaart midden in beeld is
    if ("IntersectionObserver" in window && !(window.matchMedia && window.matchMedia("(hover: hover)").matches)) {
      var inKleur = new IntersectionObserver(function (items) {
        items.forEach(function (item) { item.target.classList.toggle("in-kleur", item.isIntersecting); });
      }, { rootMargin: "-30% 0px -30% 0px", threshold: 0 });
      Array.prototype.forEach.call(document.querySelectorAll(".kaart-dienst"), function (el) { inKleur.observe(el); });
    }
  }

  // Foto-effect 'zwart-wit, kleur als je erop wijst' (per blok): op een telefoon of tablet (geen muis) krijgt een foto
  // kleur zodra hij midden in beeld is
  if ("IntersectionObserver" in window && !(window.matchMedia && window.matchMedia("(hover: hover)").matches)) {
    var zwFotos = document.querySelectorAll('[data-scroll~="zwartwit"] img, [data-scroll~="zwartwit"] video.foto-film');
    if (zwFotos.length) {
      var zwKleur = new IntersectionObserver(function (items) {
        items.forEach(function (item) { if (item.target.parentElement) item.target.parentElement.classList.toggle("in-kleur", item.isIntersecting); });
      }, { rootMargin: "-30% 0px -30% 0px", threshold: 0 });
      Array.prototype.forEach.call(zwFotos, function (el) { zwKleur.observe(el); });
    }
  }

  // Beweging bij scrollen: blokken vliegen in beeld, foto's ontwikkelen, de grote foto schuift rustig mee
  // Minder beweging (instelling van de bezoeker): dan verschijnt alles alleen zacht, zonder schuiven of zoomen
  var beweging = document.body.classList.contains("beweging") && "IntersectionObserver" in window;
  var zacht = weinigBeweging;
  var stijl = document.body.getAttribute("data-stijl") || "invliegen";
  // Waar komt een onderdeel vandaan? Eigen keuze per blok (DBM Suite › Bewerken), anders de stijl van de site.
  function richting(el) {
    var blok = el.closest("[data-animatie]");
    var eigen = blok && blok.getAttribute("data-animatie");
    if (eigen === "geen") return "geen";
    if (zacht) return "vervagen";
    if (eigen && eigen !== "auto") return eigen;
    if (stijl === "vervagen") return "vervagen";
    if (stijl === "onder") return "onder";
    return el.getAttribute("data-richting") || "onder";
  }
  window.dbmRichting = richting;
  if (beweging) {
    html.classList.add("beweegt");
    if (zacht) html.classList.add("zacht");
    var kandidaten = document.querySelectorAll(
      ".blok > h2, .blok-kop, .welkom-tekst, .welkom-foto, .kaart-dienst, .uitgelicht-foto, .uitgelicht-tekst, .werk-film, " +
      ".blok-werk .tegel, .contact-lijst li, .prijzen > div, .stappen > li, .tegels-groot .tegel, .tekst-sectie > h2, " +
      ".tekst-sectie > .tekst, .faq details, .afsluiter > *, .pakket-foto, .pakket-tekst, .pakketten-kop, .galerij-binnen .dbm-foto, " +
      ".formulier-direct, .blok-tekst > .tekst, .fotoblok-foto, .fotoblok-tekst, .fotoblok-kop, .formulier-kaart, .venster-tekst, " +
      ".ov-dienst, .blok-overzicht > h2");
    var onthul = new IntersectionObserver(function (items) {
      var n = 0;
      items.forEach(function (item) {
        if (!item.isIntersecting) return;
        item.target.style.setProperty("--vertraging", (Math.min(n++, 6) * 90) + "ms");
        item.target.classList.add("zichtbaar");
        onthul.unobserve(item.target);
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    window.dbmOnthul = onthul;
    Array.prototype.forEach.call(kandidaten, function (el) {
      if (el.closest(".held")) return;
      var r = richting(el);
      if (r === "geen") return;
      el.setAttribute("data-onthul", r);
      onthul.observe(el);
    });

    // Parallax: alleen transform, één keer per beeldje (niet bij minder beweging)
    var heldEl = zacht ? null : document.querySelector(".held-groot, .held-midden");
    var pakketBeelden = zacht ? [] : document.querySelectorAll(".pakket-foto");
    var scrollBlokken = zacht ? [] : document.querySelectorAll("[data-scroll]");
    var gepland = false;
    var verschuif = function () {
      gepland = false;
      var vh = window.innerHeight;
      Array.prototype.forEach.call(scrollBlokken, function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom < -100 || r.top > vh + 100) return;
        var q = ((r.top + r.height / 2) - vh / 2) / vh;  // -1 (boven) .. 1 (onder)
        el.style.setProperty("--sc-p", Math.max(-1, Math.min(1, q)).toFixed(4));
      });
      if (heldEl) {
        var hoog = heldEl.offsetHeight || vh;
        var p = Math.min(1, Math.max(0, window.scrollY / hoog));
        heldEl.style.setProperty("--held-p", p.toFixed(4));
      }
      Array.prototype.forEach.call(pakketBeelden, function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) return;
        var q = ((r.top + r.height / 2) - vh / 2) / vh;  // -1 .. 1
        el.style.setProperty("--pk-p", Math.max(-1, Math.min(1, q)).toFixed(4));
      });
    };
    window.addEventListener("scroll", function () { if (!gepland) { gepland = true; requestAnimationFrame(verschuif); } }, { passive: true });
    window.addEventListener("resize", verschuif);
    verschuif();

    // Voettekst komt onder de pagina vandaan, als hij op het scherm past
    var voet = document.querySelector(".voet");
    var pastVoet = function () {
      html.classList.toggle("voet-onthullen", !!voet && window.innerWidth >= 960 && voet.offsetHeight < window.innerHeight * 0.8);
    };
    pastVoet();
    window.addEventListener("resize", pastVoet);
  }

  // Offerteformulier: versturen naar je Google Sheet (via je eigen script), zonder de pagina te verlaten
  var formulier = document.querySelector("form.aanvraag");
  // Vragen die alleen bij een bepaalde opdracht horen (bijvoorbeeld 'Welk deel van de dag?' bij een bruiloft)
  if (formulier) {
    var dienstVeld = formulier.querySelector("[data-dienst]");
    var gekozenDienst = function () {
      if (!dienstVeld) return "";
      var k = dienstVeld.querySelector("input:checked") || dienstVeld.querySelector("select");
      return k ? k.value : "";
    };
    var eerste = true;
    var toonVragen = function () {
      var keuze = gekozenDienst();
      Array.prototype.forEach.call(formulier.querySelectorAll("[data-bij]"), function (el) {
        var bij = [];
        try { bij = JSON.parse(el.getAttribute("data-bij")) || []; } catch (x) { bij = []; }
        var zien = bij.indexOf(keuze) >= 0, was = !el.hidden;
        el.hidden = !zien;
        if (zien && !was && !eerste && !weinigBeweging) { el.classList.remove("getoond"); void el.offsetWidth; el.classList.add("getoond"); }
        Array.prototype.forEach.call(el.querySelectorAll("input, select, textarea"), function (i) { i.disabled = !zien; });
      });
      eerste = false;
    };
    if (dienstVeld) dienstVeld.addEventListener("change", toonVragen);
    // Welk pakket? 'Meer informatie' opent een venster met wat erin zit (uit het sjabloon van dat pakket), met 'Dit pakket
    // kiezen'. Zonder venster-ondersteuning (heel oude browser) opent de link gewoon de dienstpagina.
    var dialoog = formulier.querySelector(".pakket-dialoog");
    if (dialoog && typeof dialoog.showModal === "function") {
      var gekozen = null, opener = null;
      Array.prototype.forEach.call(formulier.querySelectorAll("[data-pakket-info]"), function (a) {
        a.addEventListener("click", function (e) {
          var sjabloon = document.getElementById(a.getAttribute("data-pakket-info"));
          if (!sjabloon || !sjabloon.content) return;
          e.preventDefault();
          dialoog.querySelector(".pd-inhoud").replaceChildren(sjabloon.content.cloneNode(true));
          gekozen = a.closest(".pakket-keuze").querySelector('input[type="radio"]');
          var alles = dialoog.querySelector(".pd-alles");
          alles.href = a.href; alles.textContent = a.getAttribute("data-alles") || "Bekijk de hele pagina";
          dialoog.querySelector("[data-pd-kies]").textContent = gekozen && gekozen.checked ? "Dit pakket is gekozen" : "Dit pakket kiezen";
          opener = a;
          dialoog.showModal();
          dialoog.scrollTop = 0;
        });
      });
      dialoog.querySelector("[data-pd-kies]").addEventListener("click", function () {
        if (gekozen && !gekozen.disabled) {
          gekozen.checked = true;
          gekozen.dispatchEvent(new Event("change", { bubbles: true }));
        }
        dialoog.close();
        if (gekozen) gekozen.focus({ preventScroll: true });
      });
      Array.prototype.forEach.call(dialoog.querySelectorAll("[data-pd-sluit]"), function (k) {
        k.addEventListener("click", function () { dialoog.close(); });
      });
      dialoog.addEventListener("click", function (e) { if (e.target === dialoog) dialoog.close(); });  // naast het venster klikken
      dialoog.addEventListener("close", function () {
        if (opener && document.activeElement === document.body) opener.focus({ preventScroll: true });
      });
    }
    // Vanaf een dienstpagina of een pakket: alvast invullen
    var zoek = {};
    location.search.replace(/^\?/, "").split("&").forEach(function (d) {
      var kv = d.split("="); if (kv[0]) { try { zoek[kv[0]] = decodeURIComponent((kv[1] || "").replace(/\+/g, " ")); } catch (x) { /* overslaan */ } }
    });
    if (!zoek.voor && formulier.getAttribute("data-voor")) zoek.voor = formulier.getAttribute("data-voor");  // formulier op een dienstpagina
    if (zoek.voor && dienstVeld) {
      var namen = {};
      try { namen = JSON.parse(formulier.getAttribute("data-diensten") || "{}"); } catch (x) { namen = {}; }
      var begin4 = (namen[zoek.voor] || zoek.voor).toLowerCase().slice(0, 4);
      Array.prototype.some.call(dienstVeld.querySelectorAll("input, option"), function (k) {
        if (k.value && k.value.toLowerCase().slice(0, 4) === begin4) {
          if (k.tagName === "OPTION") k.selected = true; else k.checked = true;
          return true;
        }
        return false;
      });
    }
    // (4.11.2) Terug uit de strip-ontwerper: wat je al invulde staat er weer
    var CONCEPT = "dbm-aanvraag-concept", concept = null;
    try { concept = JSON.parse(sessionStorage.getItem(CONCEPT) || "null"); } catch (x) { concept = null; }
    if (concept && concept.terug === location.pathname && Date.now() - (concept.tijd || 0) < 3 * 3600e3 && Array.isArray(concept.waarden)) {
      Array.prototype.forEach.call(formulier.elements, function (el) {
        concept.waarden.forEach(function (w) {
          if (!Array.isArray(w) || el.name !== w[0]) return;
          if (el.type === "radio" || el.type === "checkbox") { if (el.value === w[1]) el.checked = true; }
          else el.value = String(w[1]).slice(0, 1500);
        });
      });
      var bd = formulier.querySelector(".formulier-bedrijf"); if (bd && concept.bedrijf) bd.open = true;
      try { sessionStorage.removeItem(CONCEPT); } catch (x) { /* */ }
    }
    toonVragen();
    if (zoek.pakket) {
      // Staat het pakket bij de vraag 'Welk pakket?' van deze dienst: aanvinken. Anders een regel boven het formulier.
      var pk = zoek.pakket.slice(0, 100), raak = null;
      Array.prototype.some.call(formulier.querySelectorAll('input[name="pakket"]'), function (i) {
        if (!i.disabled && i.value.toLowerCase() === pk.toLowerCase()) { raak = i; return true; }
        return false;
      });
      if (raak) raak.checked = true;
      else {
        formulier.setAttribute("data-pakket", pk);
        var regel = formulier.querySelector(".formulier-pakket");
        if (regel) { regel.textContent = "Je vraagt een offerte aan voor het pakket " + pk + "."; regel.hidden = false; }
      }
    }
    // (4.11.2) Photobooth-ontwerp in het formulier: meesturen, aanpassen of nog maken (en weer niet meesturen)
    var foVeld = formulier.querySelector(".formulier-ontwerp"), foLaatste = null;
    function foZet(stand, beeld, tekst) {
      if (!foVeld) return;
      ["leeg", "eerder", "gekozen"].forEach(function (n) { var d = foVeld.querySelector(".fo-" + n); if (d) d.hidden = n !== stand; });
      var img = foVeld.querySelector(".fo-" + stand + " .fo-beeld");
      if (img) { img.hidden = !beeld; if (beeld) img.src = "data:image/png;base64," + beeld; else img.removeAttribute("src"); }
      var t = foVeld.querySelector(".fo-gekozen .fo-tekst"); if (t && tekst) t.textContent = tekst;
    }
    function bewaarConcept() {  // wat je al invulde: zodat het er nog staat als je terugkomt uit de ontwerper
      var waarden = [];
      Array.prototype.forEach.call(formulier.elements, function (el) {
        if (!el.name || el.disabled || /^(_labels|website)$/.test(el.name) || /^(file|hidden|submit|button)$/.test(el.type)) return;
        if (el.type === "radio" || el.type === "checkbox") { if (el.checked) waarden.push([el.name, el.value]); return; }
        if (el.value) waarden.push([el.name, el.value]);
      });
      var bd = formulier.querySelector(".formulier-bedrijf");
      try { sessionStorage.setItem("dbm-aanvraag-concept", JSON.stringify({ tijd: Date.now(), terug: location.pathname, waarden: waarden, bedrijf: !!(bd && bd.open) })); }
      catch (x) { /* privémodus: dan niet */ }
    }
    if (foVeld) {
      Array.prototype.forEach.call(foVeld.querySelectorAll("[data-fo-ontwerp]"), function (a) { a.addEventListener("click", bewaarConcept); });
      var foMee = foVeld.querySelector("[data-fo-mee]");
      if (foMee) foMee.addEventListener("click", function () {
        if (!foLaatste) return;
        formulier.setAttribute("data-ontwerp", String(foLaatste.tekst || "photobooth-ontwerp").slice(0, 600) + (/^[A-Za-z0-9_-]{8,600}$/.test(foLaatste.code || "") ? " [ontwerp:" + foLaatste.code + "]" : ""));
        formulier._ontwerpBeeld = foLaatste.png;
        foZet("gekozen", foLaatste.png, "Je ontwerp gaat mee met je aanvraag, ook als afbeelding: " + String(foLaatste.tekst || "") + ".");
      });
      var foWeg = foVeld.querySelector("[data-fo-weg]");
      if (foWeg) foWeg.addEventListener("click", function () {
        formulier.removeAttribute("data-ontwerp"); formulier._ontwerpBeeld = null;
        var r = formulier.querySelector(".formulier-ontwerpregel"); if (r) r.remove();
        if (foLaatste) foZet("eerder", foLaatste.png); else foZet("leeg");
      });
      // een ontwerp dat je eerder op dit apparaat maakte (de ontwerper bewaart het als afbeelding)
      if (!zoek.ontwerp && window.dbmOntwerpOpslag) dbmOntwerpOpslag.lees("laatste").then(function (v) {
        if (!v || !/^iVBORw0KGgo/.test(v.png || "") || formulier.getAttribute("data-ontwerp")) return;
        foLaatste = v; foZet("eerder", v.png);
      }).catch(function () { /* geen opslag: dan alleen 'Ontwerp je strip' */ });
    }
    if (zoek.ontwerp) {  // vanaf 'Photobooth-strip ontwerpen': een korte beschrijving van het ontwerp gaat mee
      var ow = zoek.ontwerp.slice(0, 600);
      // en de code van het ontwerp: daarmee opent DBM Suite het precies zo (Aanvragen › Ontwerp openen)
      var owCode = /^[A-Za-z0-9_-]{8,600}$/.test(zoek.ontwerpcode || "") ? zoek.ontwerpcode : "";
      formulier.setAttribute("data-ontwerp", ow + (owCode ? " [ontwerp:" + owCode + "]" : ""));
      var owRegel = document.createElement("p");
      owRegel.className = "formulier-pakket formulier-ontwerpregel";
      owRegel.textContent = "Je photobooth-ontwerp gaat mee: " + ow + ".";
      formulier.insertBefore(owRegel, formulier.firstChild);
      foZet("gekozen", "", "Je ontwerp gaat mee met je aanvraag: " + ow + ".");
      // Het ontwerp zelf (als afbeelding, met eigen foto's en tekeningen) zette de ontwerper op dit apparaat klaar
      if (zoek.ontwerpbeeld === "1" && owCode && window.dbmOntwerpOpslag) {
        dbmOntwerpOpslag.lees("voor-aanvraag").then(function (v) {
          if (!v || v.code !== owCode || Date.now() - (v.tijd || 0) > 864e5 || !/^iVBORw0KGgo/.test(v.png || "")) return;
          formulier._ontwerpBeeld = v.png;
          var mb = (v.png.length * 0.75 / 1048576).toFixed(1).replace(".", ",");
          owRegel.textContent = "Je photobooth-ontwerp gaat mee, ook als afbeelding (" + mb + " MB): " + ow + ".";
          foZet("gekozen", v.png, "Je ontwerp gaat mee met je aanvraag, ook als afbeelding: " + ow + ".");
          foLaatste = foLaatste || { png: v.png, code: owCode, tekst: ow };
        }).catch(function () { /* dan alleen de beschrijving */ });
      }
    }
  }
  if (formulier && window.fetch && window.FormData) {
    var begin = Date.now();
    var melding = formulier.querySelector(".formulier-melding");
    var knopVerstuur = formulier.querySelector("button[type=submit]");
    formulier.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!formulier.reportValidity()) return;
      var fd = new FormData(formulier), labels = {};
      try { labels = JSON.parse(fd.get("_labels") || "{}"); } catch (x) { labels = {}; }
      var velden = Object.keys(labels).map(function (id) {
        return { id: id, label: labels[id].label, koppeling: labels[id].koppeling,
                 waarde: fd.getAll(id).filter(function (w) { return w !== ""; }).join(", ") };
      });
      var ontwerp = formulier.getAttribute("data-ontwerp");
      if (ontwerp) velden.push({ id: "ontwerp", label: "Photobooth-ontwerp", koppeling: "", waarde: ontwerp });
      var vast = formulier.getAttribute("data-pakket");
      if (vast) {
        var pv = velden.filter(function (v) { return v.id === "pakket"; })[0];
        if (!pv) velden.push({ id: "pakket", label: "Pakket", koppeling: "pakket", waarde: vast });
        else if (!pv.waarde) pv.waarde = vast;
      }
      velden = velden.filter(function (v) { return v.waarde !== ""; });  // lege antwoorden niet (het script laat ze toch weg)
      knopVerstuur.disabled = true; knopVerstuur.textContent = "Bezig met versturen…";
      melding.className = "formulier-melding"; melding.textContent = "";
      var inhoud = { velden: velden, website: fd.get("website") || "", _t: Date.now() - begin };
      if (formulier._ontwerpBeeld) inhoud.ontwerp = formulier._ontwerpBeeld;  // het photobooth-ontwerp als PNG (komt in de Drive van De Bruins Media)
      fetch(formulier.action, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(inhoud) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (!r.ok) throw new Error(r.fout || "fout");
          var bedankt = document.createElement("div");
          bedankt.className = "formulier-bedankt"; bedankt.setAttribute("tabindex", "-1");
          bedankt.innerHTML = "<h2>Verstuurd</h2><p></p>";
          bedankt.querySelector("p").textContent = formulier.getAttribute("data-bedankt") || "Bedankt! Je aanvraag is binnen.";
          formulier.replaceWith(bedankt); bedankt.focus();
          if (formulier._ontwerpBeeld && window.dbmOntwerpOpslag) dbmOntwerpOpslag.zet("voor-aanvraag", null).catch(function () {});
        })
        .catch(function () {
          knopVerstuur.disabled = false; knopVerstuur.textContent = "Aanvraag versturen";
          melding.className = "formulier-melding fout";
          melding.textContent = "Versturen lukte niet. Probeer het nog eens, of stuur een WhatsApp of mail (rechts op deze pagina).";
        });
    });
  }
})();

/* Je eigen films (sinds 4.11): ze spelen vanzelf, zonder geluid, zodra ze in beeld zijn (een film in een blok en een film op
   de plek van een foto). Klik erop: de film gaat groot verder, met geluid, op dezelfde seconde. Dan kiest de site de beste
   kwaliteit die het scherm nodig heeft en de verbinding aankan (gemeten tijdens het laden: lukt het snel, dan een stap omhoog,
   tot 4K als die er is), en een stap omlaag als het hapert. Wie 'minder beweging' of databesparen aan heeft, ziet eerst de
   voorbeeldfoto met een afspeelknop.
   (4.23.9) Rustiger wisselen: elke wissel van versie gooit de buffer weg. Daarom telt een hapering door een wissel of een
   sprong niet mee, en op een telefoon nooit naar 4K.
   (4.40) Soepel: eerst genoeg laden, dan spelen (zie DBMFilm bovenaan). Groot bekijken wisselt na de opstart niet meer
   vanzelf naar hoger; hapert het toch, dan een versie die past en eerst weer genoeg vooruit. Zelf hoger kiezen kan altijd. */
(function () {
  var films = document.querySelectorAll(".eigenfilm[data-bronnen]");
  var fotoFilms = document.querySelectorAll("video.foto-film[data-bronnen]");
  if (!films.length && !fotoFilms.length) return;
  var zoek = location.search;
  var inBewerkstand = /[?&]bw=/.test(zoek) && /[?&]licht=1/.test(zoek);  // daar is klikken voor het bewerken
  var inDBMSuite = /[?&]bw=/.test(zoek);
  var verbinding = navigator.connection || {};
  var weinigBeweging = !/[?&]beweging=1(&|$)/.test(zoek) && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var stil = (weinigBeweging || !!verbinding.saveData) && !inDBMSuite;  // geen bewegend beeld vanzelf
  // (4.23.9) een telefoon (aanraakscherm, smal scherm): geen 4K, ook niet liggend
  var telefoon = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches) && Math.min(screen.width || 0, screen.height || 0) < 600;
  function lees(el) { try { return JSON.parse(el.getAttribute("data-bronnen")) || []; } catch (e) { return []; } }
  // Welke versie past: hoeveel beeldlijnen het vak nodig heeft (met scherpe schermen), en wat de verbinding aankan
  function kiesVersie(bronnen, breedte, hoogte, maxH, scherpst, marge) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var fb = bronnen.fb || 16, fh = bronnen.fh || 9;
    var nodig = Math.min(fb, fh) * Math.min(breedte / fb, hoogte / fh) * dpr;  // passend (contain)
    var lijst = bronnen.filter(function (b) { return b.h <= maxH; });
    if (!lijst.length) lijst = [bronnen[bronnen.length - 1]];
    var kbps = DBMFilm.schat(), zuinig = verbinding.saveData || /(^|-)2g$/.test(verbinding.effectiveType || "");
    if (zuinig) return lijst[lijst.length - 1];
    // (4.40) wat de site zelf mat (DBMFilm); zonder meting tot 1080p
    var past = kbps ? lijst.filter(function (b) { return DBMFilm.past(b, kbps, marge); }) : lijst.filter(function (b) { return b.h <= 1080; });
    if (!past.length) past = [lijst[lijst.length - 1]];
    var gekozen = past[0];  // de beste die de verbinding aankan, maar niet scherper dan nodig
    // (4.11.3) groot bekijken op een computer of tablet: zo scherp als de verbinding aankan, ook bij een staande film op een
    // liggend scherm. 4K oogt ook op een Full HD-scherm rustiger (meer beeldinformatie, minder samengedrukt).
    if (scherpst && window.innerWidth > 700 && !telefoon) return gekozen;
    for (var i = 0; i < past.length; i++) if (past[i].h >= nodig * 0.85) gekozen = past[i];
    return gekozen;
  }
  // (4.40) Meten doet DBMFilm (bovenaan): hoe snel komt de film echt binnen, onthouden voor de rest van het bezoek
  function meet(video, bron) { return bron && bron.kbps ? DBMFilm.volg(video, bron) : null; }
  function speel(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  function wissel(video, bron, tijd, opnieuwSpelen) {  // een andere versie, op dezelfde seconde (de buffer begint opnieuw)
    video.dbmWissel = Date.now(); video.dbmNaWissel = true;
    video.src = bron.src;
    video.addEventListener("loadedmetadata", function () { try { video.currentTime = tijd; } catch (e) { /* */ } if (opnieuwSpelen) speel(video); }, { once: true });
  }

  // (4.23.9) Een echte hapering: tijdens het kijken, niet doordat de speler net van versie wisselde of jij ergens heen sprong
  function volgSpelen(video) { video.addEventListener("playing", function () { video.dbmNaWissel = false; }); }
  function echteHapering(video) {
    return !video.seeking && !video.dbmNaWissel && Date.now() - (video.dbmWissel || 0) > 4000;
  }

  /* ---------- groot bekijken, met geluid ----------
     (4.40) Bij het openen mag hij even laden: tot er genoeg klaarstaat om tot het eind soepel te spelen (zie DBMFilm). Is de
     snelheid dan ruim genoeg voor een scherpere versie, dan nog in die opstart één stap omhoog. Daarna wisselt hij niet meer
     vanzelf naar hoger (elke wissel begint de buffer opnieuw). Hapert het toch, dan een versie die past (of bij een zelf
     gekozen versie: eerst weer genoeg vooruit laden) en daarna weer soepel. Zelf een hogere versie kiezen kan altijd: hij
     laadt dan eerst genoeg vooruit, met een balkje en hoe lang het nog duurt. Kan de verbinding 4K niet aan, dan zegt hij dat. */
  var groot = null;
  function duurTekst(sec) {
    sec = Math.round(sec);
    if (sec < 60) return sec + " s";
    var min = Math.floor(sec / 60), rest = sec % 60;
    return min + " min" + (rest ? " " + rest + " s" : "");
  }
  function openGroot(bronnen, poster, titel, tijd, klein) {
    if (groot) return;
    var d = document.createElement("dialog");
    d.className = "filmgroot"; d.setAttribute("aria-label", titel || "Film");
    d.innerHTML = '<video controls playsinline></video><button class="filmgroot-sluit" type="button" aria-label="Sluiten"></button>' +
      '<div class="filmgroot-kwaliteitvak"><span class="filmgroot-kwaliteit" aria-hidden="true"></span>' +
      '<select class="filmgroot-keuze" aria-label="Kwaliteit van de film"></select></div>' +
      '<div class="filmgroot-laden" hidden><span class="filmgroot-laden-tekst">Laden…</span><span class="filmgroot-balk"><span></span></span></div>' +
      '<p class="filmgroot-melding" role="status" hidden></p>';
    document.body.appendChild(d);
    var video = d.querySelector("video"), label = d.querySelector(".filmgroot-kwaliteit"), keuze = d.querySelector(".filmgroot-keuze");
    var laden = d.querySelector(".filmgroot-laden"), ladenTekst = d.querySelector(".filmgroot-laden-tekst"), balk = d.querySelector(".filmgroot-balk span");
    var melding = d.querySelector(".filmgroot-melding"), meldKlok = null;
    var maxGroot = telefoon ? 1080 : 2160, W = window.innerWidth, H = window.innerHeight;
    var huidig = kiesVersie(bronnen, W, H, maxGroot, true), gestopt = false, handmatig = false, opgestart = false;
    var stopMeten = null, stopWachten = null, wilSpelen = true, wisselt = false, download = null, blobAdres = "";
    var k4 = bronnen.filter(function (b) { return b.h >= 2160; })[0];
    volgSpelen(video);
    if (poster) video.poster = poster;
    video.muted = false; video.preload = "auto";  // ook gepauzeerd vooruit laden (anders laadt de browser maar een paar seconden)
    function naam(b) { return b.h >= 2160 ? "4K" : b.h + "p"; }
    function teZwaar(b) { var k = DBMFilm.schat(); return !!k && !DBMFilm.past(b, k); }
    // (4.11.3) de kwaliteit zelf kiezen (staat 4K er niet bij, dan heeft deze film geen 4K-versie)
    keuze.innerHTML = '<option value="auto">Automatisch</option>' + bronnen.map(function (b) { return '<option value="' + b.h + '">' + naam(b) + "</option>"; }).join("");
    function toon() {
      label.textContent = naam(huidig);
      if (handmatig) label.removeAttribute("data-auto"); else label.setAttribute("data-auto", "");
      keuze.value = handmatig ? String(huidig.h) : "auto";
      keuze.options[0].textContent = "Automatisch (nu " + naam(huidig) + ")";
      bronnen.forEach(function (b, i) { keuze.options[i + 1].textContent = naam(b) + (teZwaar(b) ? " · te zwaar voor je verbinding" : ""); });
    }
    function meld(tekst, duur) {
      clearTimeout(meldKlok);
      melding.textContent = tekst || ""; melding.hidden = !tekst;
      if (tekst && duur) meldKlok = setTimeout(function () { melding.hidden = true; }, duur);
    }
    function toonLaden(aan, deel, sec, wat) {
      laden.hidden = !aan;
      if (!aan) return;
      balk.style.width = Math.round((deel || 0) * 100) + "%";
      ladenTekst.textContent = (wat || "Laden") + "…" + (sec > 1.5 ? " nog ongeveer " + duurTekst(sec) : "");
    }
    function snelheidTekst(b) {
      var k = DBMFilm.schat();
      return "je verbinding (± " + DBMFilm.mbit(k) + " Mbit/s) is te traag om " + naam(b) + " meteen soepel af te spelen (" +
        naam(b) + " vraagt ± " + DBMFilm.mbit(b.kbps * DBMFilm.RUIMTE) + " Mbit/s)";
    }
    function geen4K() {  // automatisch, groot scherm, de film heeft 4K, maar de verbinding kan het niet aan: even zeggen
      if (geen4KGezegd || !k4 || handmatig || huidig.h >= 2160 || telefoon || W <= 700 || !teZwaar(k4)) return;
      geen4KGezegd = true;
      var t = snelheidTekst(k4);
      meld("4K kan nu niet: " + t + ". Kies je het toch, dan laadt hij eerst vooruit.", 9000);
    }
    // Laden tot er genoeg klaarstaat, dan (verder) spelen. daarna(): mag nog iets doen (en true geven als die het overneemt)
    function bufferEnSpeel(wat, daarna) {
      if (stopWachten) stopWachten();
      video.pause();
      toonLaden(true, 0, 0, wat);
      stopWachten = DBMFilm.wachtOp(video, huidig, function () {
        stopWachten = null; toonLaden(false); toon();
        if (daarna && daarna()) return;
        if (wilSpelen && !gestopt) speel(video);
      }, function (deel, sec) { toonLaden(true, deel, sec, wat); });
    }
    function stopDownload() { if (download) { download.stop(); download = null; } }
    function naarVersie(b, wat, daarna) {  // een andere versie op dezelfde seconde: eerst genoeg laden
      var t = video.currentTime;
      stopDownload();
      if (stopWachten) { stopWachten(); stopWachten = null; }
      if (stopMeten) stopMeten();
      huidig = b; toon(); wisselt = true;
      video.dbmWissel = Date.now(); video.dbmNaWissel = true;
      toonLaden(true, 0, 0, wat);
      video.src = b.src;
      video.addEventListener("loadedmetadata", function () {
        wisselt = false;
        try { video.currentTime = t; } catch (e) { /* */ }
        stopMeten = meet(video, huidig);
        bufferEnSpeel(wat, daarna);
      }, { once: true });
    }
    // Zelf een versie gekozen die de verbinding niet bijhoudt: die eerst helemaal binnenhalen (met hoe lang nog), dan speelt
    // hij zeker soepel. Lukt dat niet (de filmopslag staat het niet toe, of hij is te groot), dan zo goed als het gaat.
    function helemaalLaden(b) {
      var t = video.currentTime, wat = "Laden in " + naam(b);
      if (!b.bytes || b.bytes > 1500 * 1000 * 1000 || !window.fetch || !window.URL || !URL.createObjectURL) { naarVersie(b, wat); return; }
      stopDownload();
      if (stopWachten) { stopWachten(); stopWachten = null; }
      wisselt = true; video.pause(); huidig = b; toon();
      toonLaden(true, 0, DBMFilm.schat() ? b.bytes * 8 / 1000 / DBMFilm.schat() : 0, wat);
      var dl = download = DBMFilm.helemaal(b, function (deel, sec) { if (download === dl) toonLaden(true, deel, sec, wat); });
      dl.klaar.then(function (adres) {
        if (download !== dl || gestopt) { URL.revokeObjectURL(adres); return; }
        download = null;
        if (stopMeten) { stopMeten(); stopMeten = null; }
        if (blobAdres) URL.revokeObjectURL(blobAdres);
        blobAdres = adres;
        video.dbmWissel = Date.now(); video.dbmNaWissel = true;
        t = video.currentTime;  // (speelde de vorige versie intussen toch door: daar verder)
        video.src = adres;
        video.addEventListener("loadedmetadata", function () {
          wisselt = false;
          try { video.currentTime = t; } catch (e) { /* */ }
          toonLaden(false); toon(); meld("");
          if (wilSpelen && !gestopt) speel(video);
        }, { once: true });
      }, function () {
        if (download !== dl || gestopt) return;
        download = null; wisselt = false;
        naarVersie(b, wat);  // dan zo goed als het gaat: genoeg vooruit laden, en zo nodig onderweg nog eens
      });
    }
    var opstartSinds = 0, geen4KGezegd = false;
    function opstarten() {  // één keer, na het eerste laden: kan het ruim scherper, dan nu (de film speelde nog niet)
      if (opgestart) return false;
      // nog geen meting (een snelle verbinding heeft het begin in een flits binnen): hooguit 4 seconden extra laden
      if (!handmatig && !DBMFilm.schat()) {
        if (!opstartSinds) opstartSinds = performance.now();
        if (performance.now() - opstartSinds < 4000) {
          toonLaden(true, 1, 0, "Laden");
          setTimeout(function () {
            if (gestopt || opgestart || wisselt || stopWachten) return;
            if (!opstarten()) { toonLaden(false); if (wilSpelen && video.paused) speel(video); }
          }, 300);
          return true;
        }
      }
      opgestart = true;
      if (handmatig || !DBMFilm.schat()) { geen4K(); return false; }
      var beter = kiesVersie(bronnen, W, H, maxGroot, true, 1.6);
      if (beter.h > huidig.h) { naarVersie(beter, "Laden in " + naam(beter), function () { geen4K(); return false; }); return true; }
      geen4K();
      return false;
    }
    toon();
    keuze.addEventListener("change", function () {
      handmatig = keuze.value !== "auto";
      var b = handmatig ? bronnen.filter(function (x) { return String(x.h) === keuze.value; })[0] : kiesVersie(bronnen, W, H, maxGroot, true);
      if (b && b.h !== huidig.h) {
        if (handmatig && teZwaar(b)) {
          var t = snelheidTekst(b);
          meld(t.charAt(0).toUpperCase() + t.slice(1) + ". Hij laadt de film daarom eerst; daarna speelt hij zonder haperen.", 14000);
          helemaalLaden(b);
        } else { meld(""); naarVersie(b, "Laden in " + naam(b)); }
      }
      toon();
    });
    video.addEventListener("pause", function () { if (!stopWachten && !wisselt && !gestopt) wilSpelen = false; });
    video.addEventListener("play", function () {
      wilSpelen = true;
      if (stopWachten) { stopWachten(); stopWachten = null; toonLaden(false); }  // zelf op afspelen getikt: dan meteen
    });
    var tikken = 0;
    // Tijdens het kijken: dreigt de buffer leeg te raken (de verbinding houdt deze versie niet bij), dan op tijd ingrijpen:
    // automatisch een versie lager die past, bij een zelf gekozen versie eerst weer genoeg vooruit laden
    var bewaker = setInterval(function () {
      if (gestopt) return;
      if (++tikken % 4 === 0) { toon(); if (opgestart && !geen4KGezegd) geen4K(); }  // de meting wordt beter: keuzelijst en melding bijwerken
      if (stopWachten || wisselt || video.paused || blobAdres && video.currentSrc === blobAdres) return;
      var R = DBMFilm.schat(), B = DBMFilm.bitrate(huidig, video) * 1.15, v = DBMFilm.vooruit(video);
      var r = video.duration > 0 ? video.duration - video.currentTime : Infinity;
      if (!R || R >= B || v >= 2.5 || r <= v + 0.5) return;
      if (!handmatig) {
        var lager = bronnen.filter(function (b) { return b.h < huidig.h && DBMFilm.past(b, R); })[0];
        if (lager) { naarVersie(lager, "Even laden in " + naam(lager)); return; }
      }
      bufferEnSpeel("Even vooruit laden");
    }, 500);
    // Hapert het toch (de verbinding werd trager): opnieuw rekenen met wat er nu binnenkomt
    video.addEventListener("waiting", function () {
      if (gestopt || stopWachten || wisselt || video.paused || !echteHapering(video)) return;
      DBMFilm.verlaag(DBMFilm.bitrate(huidig, video) * 0.9);
      if (!handmatig) {
        var kbps = DBMFilm.schat();
        var lager = bronnen.filter(function (b) { return b.h < huidig.h && DBMFilm.past(b, kbps); })[0]
          || bronnen.filter(function (b) { return b.h < huidig.h; }).slice(-1)[0];
        if (lager) { naarVersie(lager, "Even laden in " + naam(lager)); return; }
      }
      bufferEnSpeel("Even vooruit laden");
    });
    stopMeten = meet(video, huidig);
    toonLaden(true, 0, 0, "Laden");
    video.src = huidig.src;
    video.addEventListener("loadedmetadata", function () {
      // (4.40.1) groot bekijken begint altijd bij het begin van de film, ook als de kleine film al verder was
      bufferEnSpeel("Laden", opstarten);
    }, { once: true });
    function sluit() {
      if (gestopt) return;
      gestopt = true; clearTimeout(meldKlok); clearInterval(bewaker); stopDownload();
      if (stopWachten) stopWachten();
      if (stopMeten) stopMeten();
      var t = video.currentTime;
      video.pause(); video.removeAttribute("src"); video.load();
      if (blobAdres) URL.revokeObjectURL(blobAdres);
      try { d.close(); } catch (e) { /* */ }
      d.remove(); groot = null;
      if (klein) klein(t);
    }
    d.addEventListener("close", sluit);
    d.addEventListener("click", function (e) { if (e.target === d || e.target.closest(".filmgroot-sluit")) sluit(); });
    try { d.showModal(); } catch (e) { d.setAttribute("open", ""); }
    groot = d;
  }

  /* ---------- films in een blok: vanzelf, zonder geluid ---------- */
  function terugNaar(v) {  // na groot bekijken: de kleine film gaat verder waar je was (zonder geluid)
    return function (t) {
      try { v.currentTime = t; } catch (e) { /* */ }
      if (!stil) speel(v);
    };
  }
  var kijker = "IntersectionObserver" in window ? new IntersectionObserver(function (items) {
    items.forEach(function (it) {
      var v = it.target.dbmVideo;
      if (v) v.dbmInBeeld = it.isIntersecting;
      if (!v || v.dbmZelfGepauzeerd) return;
      if (it.isIntersecting) {
        if (!v.dbmGestart) { v.dbmGestart = true; v.dbmStart(); } else if (v.paused) speel(v);
      } else if (!v.paused) v.pause();
    });
  }, { rootMargin: "200px 0px", threshold: 0.05 }) : null;

  Array.prototype.forEach.call(films, function (fig) {
    var bronnen = lees(fig);
    if (!bronnen.length) return;
    var video = fig.querySelector("video"), knop = fig.querySelector(".film-kwaliteit");
    bronnen.fb = Number(video.getAttribute("width")) || 16; bronnen.fh = Number(video.getAttribute("height")) || 9;
    var start = Number(fig.getAttribute("data-start")) || 0;
    if (knop) knop.remove();  // de kwaliteit kiest de site nu zelf, ook bij groot bekijken
    video.removeAttribute("controls");
    video.muted = true; video.defaultMuted = true; video.loop = true; video.setAttribute("playsinline", "");
    fig.classList.add("zelfspeler"); if (stil) fig.classList.add("stil");
    var geluid = document.createElement("button");
    geluid.type = "button"; geluid.className = "film-geluid";
    geluid.innerHTML = '<span aria-hidden="true"></span>' + (stil ? "Afspelen" : "Met geluid");
    geluid.setAttribute("aria-label", (stil ? "Film afspelen: " : "Groot bekijken met geluid: ") + (video.getAttribute("aria-label") || "film"));
    fig.appendChild(geluid);
    var huidig = null, stopMeten = null;
    volgSpelen(video);
    video.dbmStart = function () {
      huidig = kiesVersie(bronnen, fig.clientWidth || 800, fig.clientHeight || 450, 1080);
      video.preload = "auto"; video.src = huidig.src;
      video.dbmWissel = Date.now(); video.dbmNaWissel = true;
      if (start > 0.05) video.addEventListener("loadedmetadata", function () { try { video.currentTime = start; } catch (e) { /* */ } }, { once: true });
      stopMeten = meet(video, huidig);
      DBMFilm.wachtOp(video, huidig, function () { if (!video.dbmZelfGepauzeerd && video.dbmInBeeld !== false) speel(video); }, null, 8);  // (4.40) eerst genoeg klaar
    };
    video.addEventListener("waiting", function () {  // (4.40) echt haperen: een versie lager die past, eerst genoeg laden
      if (!huidig || video.paused || !echteHapering(video)) return;
      DBMFilm.verlaag(DBMFilm.bitrate(huidig, video) * 0.9);
      var kbps = DBMFilm.schat();
      var lager = bronnen.filter(function (b) { return b.h < huidig.h && DBMFilm.past(b, kbps); })[0]
        || bronnen.filter(function (b) { return b.h < huidig.h; }).slice(-1)[0];
      if (!lager) return;
      if (stopMeten) stopMeten();
      huidig = lager; stopMeten = meet(video, huidig);
      wissel(video, huidig, video.currentTime, false);
      video.addEventListener("loadedmetadata", function () { DBMFilm.wachtOp(video, huidig, function () { if (video.dbmInBeeld !== false) speel(video); }, null, 8); }, { once: true });
    });
    var open = function (e) {
      if (inBewerkstand) return;
      if (e) e.preventDefault();
      var t = video.dbmGestart ? video.currentTime : start;
      video.pause();
      openGroot(bronnen, video.getAttribute("poster"), video.getAttribute("aria-label"), t, terugNaar(video));
    };
    geluid.addEventListener("click", open);
    video.addEventListener("click", open);
    if (stil || !kijker) { video.preload = "none"; return; }
    fig.dbmVideo = video;
    kijker.observe(fig);
  });

  /* ---------- een film op de plek van een foto: klik om hem groot met geluid te zien ---------- */
  if (!inBewerkstand) Array.prototype.forEach.call(fotoFilms, function (v) {
    if (v.closest("a, button, .held-foto")) return;  // in een link (een kaart, een tegel) gaat de link voor
    var bronnen = lees(v);
    if (!bronnen.length) return;
    bronnen.fb = Number(v.getAttribute("width")) || 16; bronnen.fh = Number(v.getAttribute("height")) || 9;
    v.classList.add("vergrootbaar");
    v.removeAttribute("role"); v.setAttribute("tabindex", "0");
    v.setAttribute("aria-label", "Groot bekijken met geluid: " + (v.getAttribute("aria-label") || "film"));
    var plek = v.parentNode;
    if (plek && window.getComputedStyle(plek).position === "static") plek.style.position = "relative";
    var hint = document.createElement("span"); hint.className = "film-geluid film-geluid-hint"; hint.setAttribute("aria-hidden", "true");
    hint.innerHTML = "<span></span>Met geluid";
    if (plek) plek.appendChild(hint);
    var open = function (e) {
      e.preventDefault();
      var t = v.getAttribute("src") ? v.currentTime : Number(v.getAttribute("data-start")) || 0, speelde = !v.paused;
      v.pause();
      openGroot(bronnen, v.getAttribute("data-poster") || v.getAttribute("poster"), v.getAttribute("aria-label"), t, function (tt) {
        try { v.currentTime = tt; } catch (x) { /* */ }
        if (speelde) speel(v);
      });
    };
    v.addEventListener("click", open);
    hint.addEventListener("click", open);
    v.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") open(e); });
  });
  window.dbmFilmGroot = openGroot;  // (voor de tests)
})();

/* Photobooth-strip ontwerpen: begin met een ontwerp, kies formaat, tekst, datum, kleuren, lettertype en de rand van de
   foto's, en eventueel een logo. Alles gebeurt in de browser van de bezoeker (er wordt niets geüpload). De download is een PNG
   op drukformaat (300 dpi) met doorzichtige vakken voor de foto's, zoals photobooth-software een ontwerp gebruikt.
   Het ontwerp past in een korte code (?ontwerp-code=…): voor een link om te delen, en in de aanvraag, zodat DBM Suite het
   precies zo opent. Het blijft ook bewaard op het apparaat van de bezoeker (localStorage), zodat die later verder kan. */
(function () {
  var blokken = document.querySelectorAll(".stripontwerp");
  if (!blokken.length) return;
  // Alles komt op een foto van 10 × 15 cm (300 dpi). Een strip is een halve foto: in de download staan er twee naast elkaar
  // (vel: 2), zoals de printer ze afdrukt en doorsnijdt. raster: vier foto's in twee rijen van twee.
  var FORMATEN = {
    strip3: { b: 600, h: 1800, vakken: 3, vel: 2, naam: "strips 5 × 15 cm met 3 foto's (twee per foto van 10 × 15)" },
    strip4: { b: 600, h: 1800, vakken: 4, vel: 2, naam: "strips 5 × 15 cm met 4 foto's (twee per foto van 10 × 15)" },
    liggend1: { b: 1800, h: 1200, vakken: 1, naam: "liggende foto 15 × 10 cm met 1 foto" },
    liggend4: { b: 1800, h: 1200, vakken: 4, raster: true, naam: "liggende foto 15 × 10 cm met 4 foto's" },
    staand2: { b: 1200, h: 1800, vakken: 2, naam: "staande foto 10 × 15 cm met 2 foto's" }
  };
  // Eigen lettertypes van de site (Montserrat en Lora): iedereen ziet dezelfde letters, ook DBM Suite
  var LETTERS = {
    strak: { voor: "600 ", na: "px \"DBM Montserrat\", Montserrat, \"Segoe UI\", Arial, sans-serif", naam: "strak" },
    klassiek: { voor: "500 ", na: "px \"DBM Lora\", Lora, Georgia, serif", naam: "klassiek" },
    sierlijk: { voor: "italic 500 ", na: "px \"DBM Lora Cursief\", Lora, Georgia, serif", naam: "sierlijk" }
  };
  var THEMAS = {
    klassiek: { kleur: "#ffffff", tekstkleur: "#141210", letter: "klassiek", rand: "recht", plek: "onder" },
    gala: { kleur: "#141210", tekstkleur: "#c9a45c", letter: "sierlijk", rand: "lijn", plek: "onder" },
    zacht: { kleur: "#f2d4d7", tekstkleur: "#8a4b55", letter: "sierlijk", rand: "rond", plek: "onder" },
    natuur: { kleur: "#2f4a3a", tekstkleur: "#ffffff", letter: "klassiek", rand: "wit", plek: "onder" },
    strak: { kleur: "#ffffff", tekstkleur: "#141210", letter: "strak", rand: "recht", plek: "boven" },
    zand: { kleur: "#d9c3a5", tekstkleur: "#3b2f22", letter: "klassiek", rand: "rond", plek: "onder" }
  };
  var RANDEN = { recht: "rechte foto's", rond: "afgeronde foto's", wit: "witte rand om de foto's", lijn: "dunne lijn om de foto's" };
  // Versieringen: eigen, eenvoudige vormen in een vak van 100 breed (h hoog); dikte = lijn in plaats van vlak
  function sterPad() {
    var d = "", i, r, a;
    for (i = 0; i < 10; i++) { r = i % 2 ? 20 : 50; a = Math.PI / 5 * i - Math.PI / 2; d += (i ? " L" : "M") + (50 + r * Math.cos(a)).toFixed(1) + " " + (52 + r * Math.sin(a)).toFixed(1); }
    return d + " Z";
  }
  function bloemPad() {
    var d = "", i, x, y;
    for (i = 0; i < 6; i++) { x = 50 + 26 * Math.cos(Math.PI / 3 * i); y = 50 + 26 * Math.sin(Math.PI / 3 * i); d += "M" + (x + 20) + " " + y + " A20 20 0 1 1 " + (x - 20) + " " + y + " A20 20 0 1 1 " + (x + 20) + " " + y + " Z "; }
    return d + "M64 50 A14 14 0 1 1 36 50 A14 14 0 1 1 64 50 Z";
  }
  var VORMEN = {
    hart: { naam: "Hartje", h: 90, pad: "M50 86 C22 66 4 50 4 30 C4 15 15 4 29 4 C38 4 45 9 50 17 C55 9 62 4 71 4 C85 4 96 15 96 30 C96 50 78 66 50 86 Z" },
    ster: { naam: "Ster", h: 100, pad: sterPad() },
    glinster: { naam: "Glinstering", h: 100, pad: "M50 2 C53 33 67 47 98 50 C67 53 53 67 50 98 C47 67 33 53 2 50 C33 47 47 33 50 2 Z" },
    ringen: { naam: "Ringen", h: 60, dikte: 5, pad: "M60 30 A22 22 0 1 1 16 30 A22 22 0 1 1 60 30 Z M84 30 A22 22 0 1 1 40 30 A22 22 0 1 1 84 30 Z" },
    kroon: { naam: "Kroon", h: 70, pad: "M6 64 L12 18 L32 40 L50 8 L68 40 L88 18 L94 64 Z" },
    bloem: { naam: "Bloem", h: 100, pad: bloemPad() },
    confetti: { naam: "Confetti", h: 100, pad: "M10 14 h9 v9 h-9 Z M70 8 h7 v12 h-7 Z M44 30 h12 v6 h-12 Z M82 44 h9 v9 h-9 Z M16 58 h12 v6 h-12 Z M56 70 h7 v12 h-7 Z M30 86 h9 v9 h-9 Z M88 88 h7 v7 h-7 Z M34 12 A4 4 0 1 1 26 12 A4 4 0 1 1 34 12 Z M66 48 A5 5 0 1 1 56 48 A5 5 0 1 1 66 48 Z M14 38 A4 4 0 1 1 6 38 A4 4 0 1 1 14 38 Z M80 70 A4 4 0 1 1 72 70 A4 4 0 1 1 80 70 Z M50 94 A4 4 0 1 1 42 94 A4 4 0 1 1 50 94 Z" },
    ornament: { naam: "Sierlijn", h: 24, dikte: 2.5, pad: "M2 12 H38 M62 12 H98 M50 3 L59 12 L50 21 L41 12 Z" },
    hoekjes: { naam: "Fotohoekjes", h: 100, dikte: 4, pad: "M4 26 V4 H26 M74 4 H96 V26 M96 74 V96 H74 M26 96 H4 V74" }
  };
  var PADEN = {};
  function pad2d(vorm) { if (!PADEN[vorm] && window.Path2D) PADEN[vorm] = new Path2D(VORMEN[vorm].pad); return PADEN[vorm]; }
  var MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
  var KLEURNAMEN = { "#ffffff": "wit", "#141210": "zwart", "#e4e4e1": "grijs", "#d9c3a5": "zand", "#f2d4d7": "roze", "#cfe0ee": "lichtblauw",
                     "#2f4a3a": "donkergroen", "#c9a45c": "goud", "#8a4b55": "oudroze", "#3b2f22": "donkerbruin" };
  var BEWAAR = "dbm-stripontwerp";
  function helderheid(hex) {
    var n = parseInt(String(hex).replace("#", ""), 16) || 0;
    return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  }
  function kleurOk(k) { return /^#[0-9a-f]{6}$/i.test(String(k || "")); }
  function contrast(a, b) {  // zoals WCAG: 1 (gelijk) tot 21 (zwart op wit)
    var lum = function (hex) {
      var n = parseInt(String(hex).replace("#", ""), 16) || 0;
      return [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); })
        .reduce(function (s, c, i) { return s + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
    };
    var x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // Code van een ontwerp (zonder het logo zelf, wel waar het staat en hoe groot): kort, en veilig in een adres
  function naarCode(st) {
    var j = JSON.stringify({ v: 1, th: st.thema, f: st.formaat, k: st.kleur, tk: st.tekstkleur, l: st.letter, r: st.rand, p: st.plek,
                             t: st.tekst, d: st.datum, e: st.extra, td: st.tekstdeel || undefined, ru: st.ruimte !== 1 ? st.ruimte : undefined,
                             ts: st.tekstschaal !== 1 ? st.tekstschaal : undefined, pa: st.patroon || undefined,
                             fp: (st.fotopos || []).some(Boolean) ? st.fotopos : undefined, fv: (st.fotovolg || []).length ? st.fotovolg : undefined,
                             lp: st.logopos || undefined, lg: st.logoschaal && st.logoschaal !== 1 ? st.logoschaal : undefined,
                             ap: st.achterpos || undefined, az: st.achterzoom && st.achterzoom !== 1 ? st.achterzoom : undefined,
                             tp: st.tekstpos || undefined });
    return btoa(unescape(encodeURIComponent(j))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function getal(x, laag, hoog, standaard) { var n = Number(x); return isFinite(n) && x !== null && x !== "" ? Math.min(hoog, Math.max(laag, n)) : standaard; }
  // Patronen over de achtergrondkleur (in de kleur van de tekst, zacht): op het scherm en in de download precies hetzelfde
  var PATRONEN = { stippen: "Stippen", strepen: "Strepen", ruit: "Ruitjes", lijnen: "Fijne lijnen", hartjes: "Hartjes", sterren: "Sterretjes", confetti: "Confetti" };
  function vanCode(code) {
    try {
      var b = String(code || "").replace(/-/g, "+").replace(/_/g, "/");
      var o = JSON.parse(decodeURIComponent(escape(atob(b + "===".slice((b.length + 3) % 4)))));
      if (!o || o.v !== 1) return null;
      var tekst = function (x) { return typeof x === "string" ? x.slice(0, 40) : ""; };
      return { thema: THEMAS[o.th] ? o.th : "", formaat: FORMATEN[o.f] ? o.f : "strip3", kleur: kleurOk(o.k) ? o.k.toLowerCase() : "#ffffff",
               tekstkleur: o.tk === "auto" || kleurOk(o.tk) ? String(o.tk).toLowerCase() : "auto", letter: LETTERS[o.l] ? o.l : "klassiek",
               rand: RANDEN[o.r] ? o.r : "recht", plek: o.p === "boven" ? "boven" : "onder", tekst: tekst(o.t),
               datum: /^\d{4}-\d{2}-\d{2}$/.test(o.d || "") ? o.d : "", extra: tekst(o.e),
               tekstdeel: getal(o.td, 0.08, 0.5, null), ruimte: getal(o.ru, 0.25, 2.5, 1), tekstschaal: getal(o.ts, 0.5, 2, 1),
               patroon: PATRONEN[o.pa] ? o.pa : "",
               fotopos: Array.isArray(o.fp) ? o.fp.slice(0, 4).map(function (q) { return Array.isArray(q) ? [getal(q[0], 0, 1, 0.5), getal(q[1], 0, 1, 0.5)] : null; }) : [],
               fotovolg: Array.isArray(o.fv) ? o.fv.slice(0, 4).map(function (x) { return getal(x, 0, 3, 0) | 0; }) : [],
               logopos: Array.isArray(o.lp) ? [getal(o.lp[0], 0, 1, 0.5), getal(o.lp[1], 0, 1, 0.5)] : null, logoschaal: getal(o.lg, 0.2, 4, 1),
               achterpos: Array.isArray(o.ap) ? [getal(o.ap[0], 0, 1, 0.5), getal(o.ap[1], 0, 1, 0.5)] : null, achterzoom: getal(o.az, 1, 3, 1),
               tekstpos: Array.isArray(o.tp) ? [getal(o.tp[0], 0, 1, 0.5), getal(o.tp[1], 0, 1, 0.5)] : null };
    } catch (x) { return null; }
  }
  function zoekCode() {
    var m = /[?&]ontwerp-code=([A-Za-z0-9_-]{8,600})/.exec(location.search);
    return m ? m[1] : "";
  }
  // Waar de foto's komen en waar de tekst staat, op het echte drukformaat
  function indeling(f, plek, st) {
    st = st || {};
    var basisM = Math.min(f.b, f.h) * 0.06, m = Math.round(basisM * (st.ruimte || 1)), vakken = [], i;
    var tekstH = Math.round(f.h * (st.tekstdeel || (f.vakken === 4 ? 0.16 : f.vakken === 2 ? 0.2 : 0.22)));
    var y0 = plek === "boven" ? tekstH : 0, regio = f.h - tekstH;
    if (f.raster) {  // twee rijen van twee
      var rh = Math.floor((regio - m * 3) / 2), rb = Math.floor((f.b - m * 3) / 2);
      for (i = 0; i < 4; i++) vakken.push({ x: m + (i % 2) * (rb + m), y: y0 + m + Math.floor(i / 2) * (rh + m), w: rb, h: rh });
    } else {
      var vh = Math.floor((regio - m * (f.vakken + 1)) / f.vakken);
      for (i = 0; i < f.vakken; i++) vakken.push({ x: m, y: y0 + m + i * (vh + m), w: f.b - 2 * m, h: vh });
    }
    var marge = Math.round(m * 0.6), tekst, laatste = vakken[vakken.length - 1];
    if (plek === "boven") tekst = { x: m, y: marge, w: f.b - 2 * m, h: vakken[0].y - 2 * marge };
    else { var top = laatste.y + laatste.h + marge; tekst = { x: m, y: top, w: f.b - 2 * m, h: f.h - top - marge }; }
    return { m: m, basisM: basisM, vakken: vakken, tekst: tekst, grens: plek === "boven" ? vakken[0].y - Math.round(m / 2) : laatste.y + laatste.h + Math.round(m / 2) };
  }
  Array.prototype.forEach.call(blokken, function (blok) {
    var canvas = blok.querySelector("canvas"), ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    var staat = { thema: "klassiek", formaat: "strip3", kleur: "#ffffff", tekstkleur: "#141210", letter: "klassiek", rand: "recht", plek: "onder",
                  tekst: "", datum: "", extra: "", tekstdeel: null, ruimte: 1, tekstschaal: 1, patroon: "", fotopos: [], fotovolg: [],
                  logopos: null, logoschaal: 1, achterpos: null, achterzoom: 1, tekstpos: null };
    var logo = null, fotos = [], status = blok.querySelector(".ontwerp-status");
    // Live aanpassen in het voorbeeld (4.10): de tekst (kiezen, groter, typen), de lijn boven de tekst, de ruimte tussen de
    // foto's en de foto's zelf (verschuiven in hun vak, of wisselen door op een ander vak los te laten)
    // Het logo (4.11.1): staat boven de tekst, of los (logopos = het midden, als deel van de breedte en hoogte van de strip);
    // logoschaal maakt het groter of kleiner. Slepen maakt het los; "Logo terug boven de tekst" zet het weer op zijn plek.
    var basis = { gekozen: "", tekstVak: null, regels: [], hulp: null, achterfoto: null, achterzicht: 0.6, logoVak: null };
    // -- Vrij ontwerpen: lagen boven op het ontwerp ------------------------------------------------------------------
    // foto: {beeld, b, h}; tekst: {tekst, letter, kleur, grootte}; versiering: {vorm, kleur, b, h}; lijn: {punten, kleur, dikte}
    // Alle maten in drukpixels (300 dpi); x, y = het midden; schaal en hoek (graden) voor alles behalve lijnen.
    var lagen = [], beelden = {}, gekozen = null, modus = "kies", pen = { kleur: "#141210", dikte: 12 };
    var terugStapel = [], vooruitStapel = [], volgnr = 0, gebaar = null, wijzers = {}, paneelVoor = null, metCode = false;
    var gekozenPaneel = blok.querySelector(".ontwerp-gekozen"), penPaneel = blok.querySelector(".ontwerp-pen");
    function nieuwId() { return "l" + Date.now().toString(36) + (volgnr++); }
    function vind(id) { for (var i = 0; i < lagen.length; i++) if (lagen[i].id === id) return lagen[i]; return null; }
    function opname() {
      return JSON.stringify({ l: lagen, s: { tekstdeel: staat.tekstdeel, ruimte: staat.ruimte, tekstschaal: staat.tekstschaal, fotopos: staat.fotopos,
                                             fotovolg: staat.fotovolg, tekst: staat.tekst, extra: staat.extra,
                                             logopos: staat.logopos, logoschaal: staat.logoschaal, achterpos: staat.achterpos, achterzoom: staat.achterzoom,
                                             tekstpos: staat.tekstpos } });
    }
    function k() { var r = canvas.getBoundingClientRect(); return canvas.width / Math.max(1, r.width); }  // drukpixels per schermpixel
    function maat(l) {
      if (l.soort === "tekst") {
        ctx.save(); ctx.font = letter(l.grootte, l.letter);
        var regels = String(l.tekst || " ").split("\n"), b = 0;
        regels.forEach(function (r) { b = Math.max(b, ctx.measureText(r || " ").width); });
        ctx.restore();
        return { b: b + l.grootte * 0.3, h: regels.length * l.grootte * 1.2 };
      }
      return { b: l.b, h: l.h };
    }
    function lokaal(l, p) {
      var a = -l.hoek * Math.PI / 180, dx = p.x - l.x, dy = p.y - l.y;
      return { x: (dx * Math.cos(a) - dy * Math.sin(a)) / l.schaal, y: (dx * Math.sin(a) + dy * Math.cos(a)) / l.schaal };
    }
    function wereld(l, q) {
      var a = l.hoek * Math.PI / 180, x = q.x * l.schaal, y = q.y * l.schaal;
      return { x: l.x + x * Math.cos(a) - y * Math.sin(a), y: l.y + x * Math.sin(a) + y * Math.cos(a) };
    }
    function afstand(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }
    function opLijn(l, p, marge) {
      var d = l.dikte / 2 + marge, pt = l.punten, i;
      if (pt.length === 1) return afstand(p, { x: pt[0][0], y: pt[0][1] }) <= d;
      for (i = 1; i < pt.length; i++) {
        var ax = pt[i - 1][0], ay = pt[i - 1][1], bx = pt[i][0], by = pt[i][1], vx = bx - ax, vy = by - ay, lang = vx * vx + vy * vy;
        var t = lang ? Math.max(0, Math.min(1, ((p.x - ax) * vx + (p.y - ay) * vy) / lang)) : 0;
        if (afstand(p, { x: ax + t * vx, y: ay + t * vy }) <= d) return true;
      }
      return false;
    }
    function raak(l, p, marge) {
      if (l.soort === "lijn") return opLijn(l, p, marge);
      var m = maat(l), q = lokaal(l, p), t = marge / l.schaal;
      return Math.abs(q.x) <= m.b / 2 + t && Math.abs(q.y) <= m.h / 2 + t;
    }
    function lijnGrenzen(l) {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      l.punten.forEach(function (q) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
      var d = l.dikte / 2;
      return { x: x0 - d, y: y0 - d, b: x1 - x0 + 2 * d, h: y1 - y0 + 2 * d };
    }
    function hendels(l) {
      var m = maat(l);
      return { schaal: wereld(l, { x: m.b / 2, y: m.h / 2 }), draai: wereld(l, { x: 0, y: -m.h / 2 - 38 * k() / l.schaal }), boven: wereld(l, { x: 0, y: -m.h / 2 }) };
    }
    function tekenLaag(l) {
      if (l.soort === "lijn") {
        ctx.save(); ctx.strokeStyle = l.kleur; ctx.fillStyle = l.kleur; ctx.lineWidth = l.dikte; ctx.lineCap = "round"; ctx.lineJoin = "round";
        if (l.punten.length === 1) { ctx.beginPath(); ctx.arc(l.punten[0][0], l.punten[0][1], l.dikte / 2, 0, Math.PI * 2); ctx.fill(); }
        else {
          ctx.beginPath(); ctx.moveTo(l.punten[0][0], l.punten[0][1]);
          for (var i = 1; i < l.punten.length - 1; i++) {  // vloeiend door de middens
            var mx = (l.punten[i][0] + l.punten[i + 1][0]) / 2, my = (l.punten[i][1] + l.punten[i + 1][1]) / 2;
            ctx.quadraticCurveTo(l.punten[i][0], l.punten[i][1], mx, my);
          }
          var z = l.punten[l.punten.length - 1]; ctx.lineTo(z[0], z[1]); ctx.stroke();
        }
        ctx.restore(); return;
      }
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.hoek * Math.PI / 180); ctx.scale(l.schaal, l.schaal);
      if (l.soort === "foto" && beelden[l.beeld] && beelden[l.beeld].complete) ctx.drawImage(beelden[l.beeld], -l.b / 2, -l.h / 2, l.b, l.h);
      else if (l.soort === "versiering" && VORMEN[l.vorm] && pad2d(l.vorm)) {
        var v = VORMEN[l.vorm];
        ctx.translate(-l.b / 2, -l.h / 2); ctx.scale(l.b / 100, l.h / v.h);
        if (v.dikte) { ctx.strokeStyle = l.kleur; ctx.lineWidth = v.dikte; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(pad2d(l.vorm)); }
        else { ctx.fillStyle = l.kleur; ctx.fill(pad2d(l.vorm)); }
      } else if (l.soort === "tekst") {
        var regels = String(l.tekst || "").split("\n"), lh = l.grootte * 1.2;
        ctx.font = letter(l.grootte, l.letter); ctx.fillStyle = l.kleur; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        regels.forEach(function (r, n) { ctx.fillText(r, 0, (n - (regels.length - 1) / 2) * lh); });
      }
      ctx.restore();
    }
    function tekenKeuze() {  // kader en handgrepen om wat je kiest (niet in de download)
      var l = vind(gekozen); if (!l) return;
      var s = k(); ctx.save(); ctx.strokeStyle = "#9a6410"; ctx.lineWidth = 2 * s; ctx.setLineDash([7 * s, 5 * s]);
      if (l.soort === "lijn") { var g = lijnGrenzen(l); ctx.strokeRect(g.x, g.y, g.b, g.h); ctx.restore(); return; }
      var m = maat(l), hoeken = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { return wereld(l, { x: c[0] * m.b / 2, y: c[1] * m.h / 2 }); });
      ctx.beginPath(); hoeken.forEach(function (q, i) { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]); var h = hendels(l);
      ctx.beginPath(); ctx.moveTo(h.boven.x, h.boven.y); ctx.lineTo(h.draai.x, h.draai.y); ctx.stroke();
      [h.schaal, h.draai].forEach(function (q, i) {
        ctx.beginPath(); ctx.arc(q.x, q.y, 11 * s, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.lineWidth = 3 * s; ctx.stroke();
        if (!i) { ctx.beginPath(); ctx.moveTo(q.x - 4 * s, q.y - 4 * s); ctx.lineTo(q.x + 4 * s, q.y + 4 * s); ctx.stroke(); }
      });
      ctx.restore();
    }
    function knoppenStaat() {
      Array.prototype.forEach.call(blok.querySelectorAll('[data-vrij="terug"]'), function (x) { x.disabled = !terugStapel.length; });
      Array.prototype.forEach.call(blok.querySelectorAll('[data-vrij="opnieuw"]'), function (x) { x.disabled = !vooruitStapel.length; });
      Array.prototype.forEach.call(blok.querySelectorAll('[data-vrij="weg"]'), function (x) { x.disabled = !gekozen; });
    }
    var bewaarKlok = 0;
    function bewaarLagen() {  // op dit apparaat (IndexedDB), met de afbeeldingen die gebruikt worden
      if (metCode) return;  // een gedeeld ontwerp of een ontwerp uit een aanvraag: je eigen werk niet overschrijven
      clearTimeout(bewaarKlok);
      bewaarKlok = setTimeout(function () {
        var gebruikt = {};
        lagen.forEach(function (l) { if (l.soort === "foto" && beelden[l.beeld]) gebruikt[l.beeld] = beelden[l.beeld].src; });
        dbmOntwerpOpslag.zet("lagen", { lagen: lagen, beelden: gebruikt }).catch(function () { /* privémodus of vol: dan niet */ });
      }, 400);
      bewaarLaatste();
    }
    function stap(voor) {
      if (voor === opname()) return;
      terugStapel.push(voor); if (terugStapel.length > 60) terugStapel.shift();
      vooruitStapel = []; knoppenStaat(); bewaarLagen();
    }
    function zetLagen(json) {
      var o = JSON.parse(json);
      lagen = Array.isArray(o) ? o : o.l || [];
      if (o && o.s) { Object.keys(o.s).forEach(function (x) { staat[x] = o.s[x]; }); zet(); bewaar(); }
      if (!vind(gekozen)) gekozen = null; paneel(); teken(false); knoppenStaat(); bewaarLagen();
    }
    function terug() { if (!terugStapel.length) return; vooruitStapel.push(opname()); zetLagen(terugStapel.pop()); }
    function opnieuw() { if (!vooruitStapel.length) return; terugStapel.push(opname()); zetLagen(vooruitStapel.pop()); }
    function kies(id) { gekozen = id; paneel(); knoppenStaat(); teken(false); }
    function voegToe(l) { var voor = opname(); lagen.push(l); stap(voor); zetModus("kies"); kies(l.id); }
    function midden() { return { x: formaat().b / 2, y: canvas.height / 2 }; }
    function weghalen() {
      if (!gekozen) return;
      var voor = opname(); lagen = lagen.filter(function (l) { return l.id !== gekozen; }); gekozen = null; stap(voor); paneel(); teken(false);
    }
    function zetModus(m) {
      modus = m;
      Array.prototype.forEach.call(blok.querySelectorAll("[data-modus]"), function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-modus") === m ? "true" : "false"); });
      canvas.classList.toggle("modus-pen", m === "pen"); canvas.classList.toggle("modus-gum", m === "gum"); canvas.classList.toggle("modus-achter", m === "achter"); canvas.style.cursor = "";
      if (penPaneel) penPaneel.hidden = m !== "pen";
      if (m !== "kies") { gekozen = null; paneel(); teken(false); }
      knoppenStaat();
    }
    function paneel() {  // de keuzes voor wat je gekozen hebt
      if (!gekozenPaneel) return;
      var l = vind(gekozen);
      gekozenPaneel.hidden = !l;
      if (!l) return;
      gekozenPaneel.setAttribute("data-soort", l.soort);
      var naam = { foto: "Afbeelding", tekst: "Tekst", lijn: "Tekening", versiering: (VORMEN[l.vorm] || {}).naam || "Versiering" }[l.soort];
      var kop = gekozenPaneel.querySelector(".ontwerp-gekozen-naam"); if (kop) kop.textContent = naam;
      var veld_ = function (n) { return gekozenPaneel.querySelector('[name="' + n + '"]'); };
      if (l.soort === "tekst") {
        if (veld_("laag-tekst") && document.activeElement !== veld_("laag-tekst")) veld_("laag-tekst").value = l.tekst;
        if (veld_("laag-letter")) veld_("laag-letter").value = l.letter;
        if (veld_("laag-grootte")) veld_("laag-grootte").value = Math.round(l.grootte * l.schaal);
      }
      if (veld_("laag-kleur") && l.kleur) veld_("laag-kleur").value = l.kleur;
    }
    function punt(e) {  // in drukpixels van één strip (bij twee strips naast elkaar telt de rechter net zo)
      var r = canvas.getBoundingClientRect(), f = formaat();
      var x = (e.clientX - r.left) * canvas.width / Math.max(1, r.width), y = (e.clientY - r.top) * canvas.height / Math.max(1, r.height);
      punt.ruw = { x: x, y: y };  // over beide strips heen (voor het verschuiven van de achtergrondfoto over de snijlijn)
      return { x: f.vel === 2 && x > f.b ? x - f.b : x, y: y };
    }
    var tekenGepland = false;
    function straks() { if (tekenGepland) return; tekenGepland = true; requestAnimationFrame(function () { tekenGepland = false; teken(false); }); }
    function gum(p) {
      for (var i = lagen.length - 1; i >= 0; i--) if (lagen[i].soort === "lijn" && opLijn(lagen[i], p, 10 * k())) { lagen.splice(i, 1); straks(); return; }
    }
    function tweeVingers() {
      var ids = Object.keys(wijzers); if (ids.length < 2) return null;
      var a = wijzers[ids[0]], b = wijzers[ids[1]];
      return { d: afstand(a, b), hoek: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    }
    function laadBeeld(bestand) {  // verkleind tot hooguit 1600 pixels, zodat het ontwerp licht blijft
      return new Promise(function (ok, fout) {
        if (!/^image\//.test(bestand.type) || bestand.size > 25 * 1024 * 1024) { fout(new Error("geen afbeelding")); return; }
        var lezer = new FileReader();
        lezer.onerror = function () { fout(lezer.error); };
        lezer.onload = function () {
          var img = new Image();
          img.onerror = function () { fout(new Error("onleesbaar")); };
          img.onload = function () {
            var s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            var klein = new Image(); klein.onload = function () { ok(klein); };
            klein.src = bestand.type === "image/jpeg" ? c.toDataURL("image/jpeg", 0.9) : c.toDataURL("image/png");
          };
          img.src = lezer.result;
        };
        lezer.readAsDataURL(bestand);
      });
    }
    function veld(naam) { return blok.querySelector('[name="' + naam + '"]'); }
    function waarde(naam) { var el = veld(naam); return el ? String(el.value || "").trim() : ""; }
    function aangevinkt(naam, standaard) { var r = blok.querySelector('[name="' + naam + '"]:checked'); return r ? r.value : standaard; }
    function zegStatus(t) { if (status) { status.textContent = t; clearTimeout(zegStatus.t); zegStatus.t = setTimeout(function () { status.textContent = ""; }, 6000); } }
    function lees() {
      staat.formaat = aangevinkt("ontwerp-formaat", "strip3"); staat.plek = aangevinkt("ontwerp-plek", "onder"); staat.rand = aangevinkt("ontwerp-rand", "recht");
      staat.tekst = waarde("ontwerp-tekst").slice(0, 40); staat.datum = waarde("ontwerp-datum"); staat.extra = waarde("ontwerp-extra").slice(0, 40);
      staat.letter = LETTERS[waarde("ontwerp-letter")] ? waarde("ontwerp-letter") : "klassiek";
      staat.tekstkleur = waarde("ontwerp-tekstkleur") || "auto";
    }
    function zet() {  // de keuzes in het scherm gelijk aan het ontwerp
      var r = blok.querySelector('[name="ontwerp-formaat"][value="' + staat.formaat + '"]'); if (r) r.checked = true;
      r = blok.querySelector('[name="ontwerp-plek"][value="' + staat.plek + '"]'); if (r) r.checked = true;
      r = blok.querySelector('[name="ontwerp-rand"][value="' + staat.rand + '"]'); if (r) r.checked = true;
      [["ontwerp-tekst", staat.tekst], ["ontwerp-datum", staat.datum], ["ontwerp-extra", staat.extra], ["ontwerp-letter", staat.letter],
       ["ontwerp-kleur", staat.kleur]].forEach(function (x) { var el = veld(x[0]); if (el) el.value = x[1]; });
      var az = veld("ontwerp-achterzoom"); if (az) az.value = Math.round((staat.achterzoom || 1) * 100);
      var tk = veld("ontwerp-tekstkleur");
      if (tk) {
        if (!tk.querySelector('option[value="' + staat.tekstkleur + '"]')) {  // een kleur uit een gedeelde link die niet in de lijst staat
          var o = document.createElement("option"); o.value = staat.tekstkleur; o.textContent = "Eigen kleur"; tk.appendChild(o);
        }
        tk.value = staat.tekstkleur;
      }
      Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-staal"), function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-kleur") === staat.kleur ? "true" : "false"); });
      Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-thema"), function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-thema") === staat.thema ? "true" : "false"); });
      Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-patroon"), function (x) { x.setAttribute("aria-pressed", (x.getAttribute("data-patroon") || "") === (staat.patroon || "") ? "true" : "false"); });
    }
    function bewaar() { try { localStorage.setItem(BEWAAR, naarCode(staat)); } catch (x) { /* privémodus: dan niet */ } bewaarLaatste(); }
    // (4.11.2) Het ontwerp ook als afbeelding op dit apparaat: dan kun je het in het offerteformulier meesturen
    var laatsteKlok = 0, naWijziging = null;
    function bewaarLaatste() {
      if (naWijziging) naWijziging();  // (4.23.6) het ontwerp veranderde: opnieuw op te sturen
      clearTimeout(laatsteKlok);
      laatsteKlok = setTimeout(function () {
        if (metCode || !window.dbmOntwerpOpslag || gebaar) return;
        try {
          var png = drukvel().toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
          if (png.length < 12000000) dbmOntwerpOpslag.zet("laatste", { code: naarCode(staat), png: png, tekst: samenvatting(), tijd: Date.now() }).catch(function () {});
        } catch (x) { /* dan niet */ }
      }, 1500);
    }
    // Hierheen gekomen vanuit het offerteformulier (Ontwerp je strip): de knop gaat terug naar dat formulier
    function terugNaarFormulier() {
      try {
        var c = JSON.parse(sessionStorage.getItem("dbm-aanvraag-concept") || "null");
        if (c && typeof c.terug === "string" && /^\/(?!\/)/.test(c.terug) && Date.now() - (c.tijd || 0) < 3 * 3600e3) return c.terug;
      } catch (x) { /* */ }
      return "";
    }
    function formaat() { return FORMATEN[staat.formaat] || FORMATEN.strip3; }
    function datumTekst() {
      var d = staat.datum.split("-");
      return d.length === 3 ? Number(d[2]) + " " + MAANDEN[Number(d[1]) - 1] + " " + d[0] : "";
    }
    function letter(grootte, soort) { var l = LETTERS[soort || staat.letter] || LETTERS.klassiek; return l.voor + Math.round(grootte) + l.na; }
    function past(tekst, grootte, breed, soort) {  // kleiner tot het past
      ctx.font = letter(grootte, soort);
      while (grootte > 10 && ctx.measureText(tekst).width > breed) { grootte -= 2; ctx.font = letter(grootte, soort); }
      return grootte;
    }
    function vak(v, straal) {
      ctx.beginPath();
      if (straal && ctx.roundRect) { ctx.roundRect(v.x, v.y, v.w, v.h, straal); return; }
      if (!straal) { ctx.rect(v.x, v.y, v.w, v.h); return; }
      var r = straal;
      ctx.moveTo(v.x + r, v.y); ctx.arcTo(v.x + v.w, v.y, v.x + v.w, v.y + v.h, r); ctx.arcTo(v.x + v.w, v.y + v.h, v.x, v.y + v.h, r);
      ctx.arcTo(v.x, v.y + v.h, v.x, v.y, r); ctx.arcTo(v.x, v.y, v.x + v.w, v.y, r); ctx.closePath();
    }
    function dekkend(img, v, pos, zoom) {  // de foto vult het vak; pos (0–1) kiest welk deel in beeld komt (standaard het midden)
      var s = Math.max(v.w / img.naturalWidth, v.h / img.naturalHeight) * (zoom || 1), w = v.w / s, h = v.h / s;
      var px = pos ? pos[0] : 0.5, py = pos ? pos[1] : 0.5;
      ctx.drawImage(img, (img.naturalWidth - w) * px, (img.naturalHeight - h) * py, w, h, v.x, v.y, v.w, v.h);
    }
    function tekstKleur() {
      return staat.tekstkleur === "auto" || !kleurOk(staat.tekstkleur) ? (helderheid(staat.kleur) > 0.55 ? "#141210" : "#ffffff") : staat.tekstkleur;
    }
    function fotoVoor(i) {  // welke voorbeeldfoto in vak i staat (na wisselen)
      var n = fotos.length; if (!n) return null;
      var j = staat.fotovolg && staat.fotovolg[i] != null ? staat.fotovolg[i] : i;
      return fotos[j % n];
    }
    function patroon(f) {  // zacht, in de kleur van de tekst, over de hele achtergrond
      var p = staat.patroon; if (!p) return;
      var kl = tekstKleur(), u = Math.min(f.b, f.h) * 0.05;
      ctx.save(); ctx.globalAlpha = 0.14; ctx.fillStyle = kl; ctx.strokeStyle = kl; ctx.lineWidth = Math.max(2, u * 0.08);
      var x, y, n = 0;
      if (p === "stippen") for (y = u / 2; y < f.h; y += u) for (x = (n++ % 2 ? u : u / 2); x < f.b; x += u) { ctx.beginPath(); ctx.arc(x, y, u * 0.12, 0, 7); ctx.fill(); }
      else if (p === "strepen") { ctx.lineWidth = u * 0.3; for (x = -f.h; x < f.b + f.h; x += u * 1.2) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + f.h, f.h); ctx.stroke(); } }
      else if (p === "lijnen") { ctx.lineWidth = Math.max(1.5, u * 0.04); for (y = u / 2; y < f.h; y += u * 0.5) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(f.b, y); ctx.stroke(); } }
      else if (p === "ruit") { ctx.lineWidth = Math.max(1.5, u * 0.05); for (x = -f.h; x < f.b + f.h; x += u) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + f.h, f.h); ctx.moveTo(x, f.h); ctx.lineTo(x + f.h, 0); ctx.stroke(); } }
      else if (p === "hartjes" || p === "sterren") {
        for (y = u * 0.8; y < f.h; y += u * 1.6) for (x = (n++ % 2 ? u * 1.6 : u * 0.8); x < f.b; x += u * 1.6) {
          ctx.save(); ctx.translate(x, y); var sc = u * 0.5 / 100; ctx.scale(sc, sc); ctx.translate(-50, -50);
          var pd = pad2d(p === "hartjes" ? "hart" : "ster"); if (pd) ctx.fill(pd); ctx.restore();
        }
      } else if (p === "confetti") {
        var zaad = 7; var rnd = function () { zaad = (zaad * 9301 + 49297) % 233280; return zaad / 233280; };
        for (var i = 0; i < Math.round(f.b * f.h / (u * u) * 0.9); i++) {
          ctx.save(); ctx.translate(rnd() * f.b, rnd() * f.h); ctx.rotate(rnd() * Math.PI);
          ctx.fillRect(-u * 0.12, -u * 0.04, u * 0.24, u * 0.08); ctx.restore();
        }
      }
      ctx.restore();
    }
    var laagC = null;
    function teken(doorzichtig) {
      var f = formaat(), l = indeling(f, staat.plek, staat), kleur = tekstKleur(), dubbel = f.vel === 2, W = dubbel ? f.b * 2 : f.b;
      var metFotos = !doorzichtig && fotos.length && (!veld("ontwerp-voorbeeld") || veld("ontwerp-voorbeeld").checked);
      canvas.width = W; canvas.height = f.h;
      ctx.clearRect(0, 0, W, f.h);
      // (4.11.3) De achtergrond (kleur, foto, patroon) over het hele vel van 10 × 15 cm: bij twee strips loopt hij naadloos
      // door over de snijlijn. Zo zie je niets geks als er net naast de lijn gesneden wordt.
      ctx.fillStyle = staat.kleur; ctx.fillRect(0, 0, W, f.h);
      if (basis.achterfoto) { ctx.save(); ctx.globalAlpha = basis.achterzicht; dekkend(basis.achterfoto, { x: 0, y: 0, w: W, h: f.h }, staat.achterpos, staat.achterzoom); ctx.restore(); }
      patroon({ b: W, h: f.h });
      // De strip zelf (fotovakken, tekst, logo, eigen toevoegingen) op een eigen laag; bij twee strips staat die er twee keer
      var hoofd = ctx;
      laagC = laagC || document.createElement("canvas");
      laagC.width = f.b; laagC.height = f.h;
      ctx = laagC.getContext("2d");
      try {
      ctx.save();
      l.vakken.forEach(function (v, i) {
        var straal = staat.rand === "rond" ? Math.round(Math.min(v.w, v.h) * 0.07) : 0;
        if (staat.rand === "wit") { var w = Math.round(l.m * 0.4); ctx.fillStyle = "#ffffff"; ctx.fillRect(v.x - w, v.y - w, v.w + 2 * w, v.h + 2 * w); }
        if (doorzichtig) { ctx.save(); ctx.globalCompositeOperation = "destination-out"; vak(v, straal); ctx.fill(); ctx.restore(); }
        else {
          var img = metFotos && fotoVoor(i);
          ctx.save(); vak(v, straal); ctx.clip();
          if (img && img.complete && img.naturalWidth) dekkend(img, v, staat.fotopos && staat.fotopos[i]);
          else {
            ctx.fillStyle = "#c9c6c0"; ctx.fillRect(v.x, v.y, v.w, v.h);
            ctx.fillStyle = "#77726a"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.font = "500 " + Math.round(Math.min(v.w, v.h) * 0.12) + "px Arial, sans-serif";
            ctx.fillText("Foto " + (i + 1), v.x + v.w / 2, v.y + v.h / 2);
          }
          ctx.restore();
        }
        if (staat.rand === "lijn") {
          var lw = Math.max(2, Math.round(l.m * 0.07)), o = Math.round(l.m * 0.22);
          ctx.strokeStyle = kleur; ctx.lineWidth = lw; ctx.strokeRect(v.x - o, v.y - o, v.w + 2 * o, v.h + 2 * o);
        }
      });
      var t = l.tekst, y = t.y, regels = [staat.tekst, datumTekst(), staat.extra];
      var tx = staat.tekstpos ? staat.tekstpos[0] * f.b : t.x + t.w / 2;  // (4.11.3) de tekst kan los staan, net als het logo
      var ruimte = t.h, schaal = staat.tekstschaal || 1;
      basis.logoVak = null;
      if (logo) {
        var lh = Math.min(t.h * (regels.join("") ? 0.42 : 0.9), t.w * 0.5), lb = lh * logo.width / Math.max(1, logo.height);
        if (lb > t.w * 0.8) { lb = t.w * 0.8; lh = lb * logo.height / Math.max(1, logo.width); }
        var ls = staat.logoschaal || 1; lb *= ls; lh *= ls;
        if (staat.logopos) {  // los: waar je het neergezet hebt; de tekst gebruikt dan weer het hele tekstvak
          var lx = staat.logopos[0] * f.b - lb / 2, ly = staat.logopos[1] * f.h - lh / 2;
          ctx.drawImage(logo, lx, ly, lb, lh); basis.logoVak = { x: lx, y: ly, w: lb, h: lh };
        } else {  // boven de tekst; groter dan het tekstvak kan hier niet
          var past_ = Math.min(1, t.h * (regels.join("") ? 0.8 : 1) / lh, t.w / lb); lb *= past_; lh *= past_;
          ctx.drawImage(logo, t.x + (t.w - lb) / 2, y, lb, lh); basis.logoVak = { x: t.x + (t.w - lb) / 2, y: y, w: lb, h: lh };
          y += lh + t.h * 0.04; ruimte = t.y + t.h - y;
        }
      }
      ctx.fillStyle = kleur; ctx.strokeStyle = kleur; ctx.textAlign = "center"; ctx.textBaseline = "top";
      var groot = regels[0] ? past(regels[0], ruimte * (regels[1] || regels[2] ? 0.5 : 0.7) * schaal, t.w * 0.92) : 0;
      var klein = Math.max(12, Math.min(groot ? groot * 0.4 : ruimte * 0.3 * schaal, ruimte * 0.2 * schaal));
      var streep = regels[0] && (regels[1] || regels[2]) ? klein * 0.9 : 0;  // een dun lijntje tussen de namen en de rest
      var hoogte = (regels[0] ? groot * 1.12 : 0) + streep + (regels[1] ? klein * 1.4 : 0) + (regels[2] ? klein * 1.4 : 0);
      if (staat.tekstpos) y = staat.tekstpos[1] * f.h - hoogte / 2;
      else y += Math.max(0, (t.y + t.h - y - hoogte) / 2);
      var bovenTekst = y; basis.regels = [];
      if (regels[0]) { ctx.font = letter(groot); ctx.fillText(regels[0], tx, y); basis.regels.push({ veld: "ontwerp-tekst", y0: y, y1: y + groot * 1.12, b: ctx.measureText(regels[0]).width }); y += groot * 1.12; }
      if (streep) {
        ctx.save(); ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(1.5, klein * 0.06);
        ctx.beginPath(); ctx.moveTo(tx - t.w * 0.08, y + streep * 0.35); ctx.lineTo(tx + t.w * 0.08, y + streep * 0.35); ctx.stroke(); ctx.restore();
        y += streep;
      }
      [[regels[1], "ontwerp-datum"], [regels[2], "ontwerp-extra"]].forEach(function (rv) {
        var r = rv[0]; if (!r) return;
        var soort = staat.letter === "strak" ? "strak" : "klassiek";
        ctx.font = letter(past(r, klein, t.w * 0.92, soort), soort);
        ctx.fillText(r, tx, y); basis.regels.push({ veld: rv[1], y0: y, y1: y + klein * 1.4, b: ctx.measureText(r).width }); y += klein * 1.4;
      });
      var bt = Math.max.apply(null, basis.regels.map(function (x) { return x.b; }).concat([t.w * 0.3]));
      basis.tekstVak = { x: tx - bt / 2 - 12, y: (staat.tekstpos ? bovenTekst : Math.min(bovenTekst, t.y + t.h / 2)) - 8, w: bt + 24, h: Math.max(y - bovenTekst, 40) + 16 };
      basis.tekstMidden = { x: tx, y: bovenTekst + hoogte / 2 };
      basis.l = l;
      lagen.forEach(tekenLaag);  // eigen afbeeldingen, tekst, tekeningen en versieringen: boven op het ontwerp (ook over de foto's)
      ctx.restore();
      } finally { ctx = hoofd; }
      [0].concat(dubbel ? [f.b] : []).forEach(function (dx) {
        if (doorzichtig) l.vakken.forEach(function (v) {  // de fotovakken doorzichtig, ook door de achtergrond heen
          ctx.save(); ctx.translate(dx, 0); ctx.globalCompositeOperation = "destination-out";
          vak(v, staat.rand === "rond" ? Math.round(Math.min(v.w, v.h) * 0.07) : 0); ctx.fill(); ctx.restore();
        });
        ctx.drawImage(laagC, dx, 0);
      });
      if (doorzichtig) return;
      logoKnoppen();
      [0].concat(dubbel ? [f.b] : []).forEach(function (dx) {  // wat je kiest en de hulplijnen (niet in de download)
        ctx.save(); ctx.translate(dx, 0); tekenKeuze(); tekenBasisKeuze(f, l); ctx.restore();
      });
      if (dubbel) {  // de snijlijn tussen de twee strips
        var s = k();
        ctx.save(); ctx.lineWidth = 2 * s; ctx.setLineDash([14 * s, 10 * s]);
        ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.moveTo(f.b + s, 0); ctx.lineTo(f.b + s, f.h); ctx.stroke();
        ctx.strokeStyle = "rgba(20,18,16,.75)"; ctx.beginPath(); ctx.moveTo(f.b - s, 0); ctx.lineTo(f.b - s, f.h); ctx.stroke();
        ctx.setLineDash([]); ctx.font = "600 " + Math.round(13 * s) + "px Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
        var lab = "✂ snijlijn", lb2 = ctx.measureText(lab).width + 14 * s;
        ctx.fillStyle = "rgba(20,18,16,.78)"; ctx.fillRect(f.b - lb2 / 2, 8 * s, lb2, 22 * s);
        ctx.fillStyle = "#ffffff"; ctx.fillText(lab, f.b, 12 * s);
        ctx.restore();
      }
    }
    function tekenBasisKeuze(f, l) {  // de gekozen tekst of het logo (kader en hoekje) en de hulplijn tijdens het slepen
      var s = k();
      if (basis.gekozen === "logo" && basis.logoVak) {
        var g_ = basis.logoVak;
        ctx.save(); ctx.strokeStyle = "#1f5590"; ctx.lineWidth = 2 * s; ctx.setLineDash([7 * s, 5 * s]); ctx.strokeRect(g_.x, g_.y, g_.w, g_.h);
        ctx.setLineDash([]); ctx.fillStyle = "#ffffff"; ctx.lineWidth = 3 * s;
        ctx.beginPath(); ctx.arc(g_.x + g_.w, g_.y + g_.h, 11 * s, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
      }
      if (basis.gekozen === "tekst" && basis.tekstVak) {
        var v = basis.tekstVak;
        ctx.save(); ctx.strokeStyle = "#1f5590"; ctx.lineWidth = 2 * s; ctx.setLineDash([7 * s, 5 * s]); ctx.strokeRect(v.x, v.y, v.w, v.h);
        ctx.setLineDash([]); ctx.fillStyle = "#ffffff"; ctx.lineWidth = 3 * s;
        ctx.beginPath(); ctx.arc(v.x + v.w, v.y + v.h, 11 * s, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
      }
      var h = basis.hulp; if (!h) return;
      ctx.save(); ctx.strokeStyle = "#1f5590"; ctx.fillStyle = "rgba(31,85,144,.16)"; ctx.lineWidth = 3 * s;
      if (h.soort === "grens") { ctx.beginPath(); ctx.moveTo(0, l.grens); ctx.lineTo(f.b, l.grens); ctx.stroke(); }
      if (h.soort === "midden") { ctx.setLineDash([10 * s, 8 * s]); ctx.beginPath(); ctx.moveTo(f.b / 2, 0); ctx.lineTo(f.b / 2, f.h); ctx.stroke(); }
      if (h.soort === "ruimte") l.vakken.forEach(function (v) { ctx.strokeRect(v.x, v.y, v.w, v.h); });
      if (h.soort === "doel" && l.vakken[h.i]) { var d = l.vakken[h.i]; ctx.fillRect(d.x, d.y, d.w, d.h); ctx.strokeRect(d.x, d.y, d.w, d.h); }
      ctx.restore();
    }
    function samenvatting() {
      var delen = [formaat().naam];
      if (staat.thema) delen.push("begonnen met ontwerp " + staat.thema.charAt(0).toUpperCase() + staat.thema.slice(1));
      delen.push("achtergrond " + (KLEURNAMEN[staat.kleur] || staat.kleur) + (staat.patroon ? " met " + PATRONEN[staat.patroon].toLowerCase() : "") + (basis.achterfoto ? " en een eigen achtergrondfoto" : ""));
      if (staat.tekst) delen.push("tekst “" + staat.tekst + "”");
      if (datumTekst()) delen.push(datumTekst());
      if (staat.extra) delen.push("“" + staat.extra + "”");
      delen.push("lettertype " + (LETTERS[staat.letter] || LETTERS.klassiek).naam, RANDEN[staat.rand], "tekst " + (staat.plek === "boven" ? "boven" : "onder"));
      if (logo) delen.push("met logo");
      var tel = { foto: 0, tekst: 0, lijn: 0, versiering: 0 };
      lagen.forEach(function (l) { tel[l.soort] = (tel[l.soort] || 0) + 1; });
      var eigen = [[tel.foto, "afbeelding", "afbeeldingen"], [tel.tekst, "tekstvak", "tekstvakken"], [tel.lijn, "tekening", "tekeningen"],
                   [tel.versiering, "versiering", "versieringen"]].filter(function (x) { return x[0]; }).map(function (x) { return x[0] + " " + (x[0] === 1 ? x[1] : x[2]); });
      if (eigen.length) delen.push("eigen toevoegingen: " + eigen.join(", "));
      return delen.join(", ");
    }
    function wijziging() {
      lees();
      var f = formaat();
      lagen.forEach(function (l) { if (!l.punten) { l.x = Math.max(0, Math.min(f.b, l.x)); l.y = Math.max(0, Math.min(f.h, l.y)); } });
      teken(false); bewaar();
    }
    function nieuweAchtergrond(kleur) {  // een andere achtergrond: is de tekst dan niet meer goed te lezen, dan kiest hij zelf zwart of wit
      staat.kleur = String(kleur).toLowerCase();
      if (staat.tekstkleur !== "auto" && contrast(staat.tekstkleur, staat.kleur) < 3) staat.tekstkleur = "auto";
      zet(); teken(false); bewaar();
    }
    // Voorbeeldfoto's (van de site zelf) in de vakken
    try { JSON.parse(blok.getAttribute("data-fotos") || "[]").slice(0, 4).forEach(function (u) {
      var img = new Image(); img.decoding = "async"; img.onload = function () { teken(false); }; img.src = u; fotos.push(img);
    }); } catch (x) { fotos = []; }
    // Een ontwerp uit een link (of de aanvraag in DBM Suite), anders het vorige ontwerp op dit apparaat
    var code = zoekCode(), bewaard = "";
    try { bewaard = localStorage.getItem(BEWAAR) || ""; } catch (x) { bewaard = ""; }
    var begin = vanCode(code) || vanCode(bewaard);
    if (begin) { staat = begin; zet(); if (code) zegStatus("Je bekijkt een gedeeld ontwerp. Pas het aan zoals je wilt."); }
    else { zet(); lees(); }
    Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-staal"), function (k) {
      k.style.background = k.getAttribute("data-kleur");
      k.addEventListener("click", function () { lees(); nieuweAchtergrond(k.getAttribute("data-kleur")); });
    });
    Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-thema"), function (k) {
      k.addEventListener("click", function () {
        var th = THEMAS[k.getAttribute("data-thema")]; if (!th) return;
        lees(); staat.thema = k.getAttribute("data-thema");
        Object.keys(th).forEach(function (s) { staat[s] = th[s]; });
        zet(); teken(false); bewaar();
      });
    });
    Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-patroon"), function (k_) {
      k_.addEventListener("click", function () { lees(); staat.patroon = PATRONEN[k_.getAttribute("data-patroon")] ? k_.getAttribute("data-patroon") : ""; zet(); teken(false); bewaar(); });
    });
    function zetAchterfoto(img) {
      basis.achterfoto = img; bewaarLaatste();
      Array.prototype.forEach.call(blok.querySelectorAll(".ontwerp-achterzicht, .ontwerp-achterzoom, [data-ontwerp='achterweg'], [data-modus='achter']"), function (x) { x.hidden = !img; });
      if (!img && modus === "achter") zetModus("kies");
      teken(false);
    }
    var achterweg = blok.querySelector("[data-ontwerp='achterweg']");
    if (achterweg) achterweg.addEventListener("click", function () { zetAchterfoto(null); if (window.dbmOntwerpOpslag) dbmOntwerpOpslag.zet("achterfoto", null).catch(function () {}); });
    blok.addEventListener("input", function (e) {
      if (e.target.name === "ontwerp-achterzicht") { basis.achterzicht = Number(e.target.value) / 100; teken(false); return; }
      if (e.target.name === "ontwerp-achterzoom") { zetAchterzoom(Number(e.target.value) / 100); teken(false); bewaar(); return; }
      if (e.target.name === "ontwerp-kleur") { lees(); nieuweAchtergrond(e.target.value); return; }
      if (e.target.type !== "file") wijziging();
    });
    blok.addEventListener("change", function (e) {
      if (e.target.name === "ontwerp-achterfoto") {  // een eigen achtergrondfoto: blijft op dit apparaat
        var b_ = e.target.files && e.target.files[0]; e.target.value = "";
        if (!b_) return;
        laadBeeld(b_).then(function (img) {
          zetAchterfoto(img);
          if (window.dbmOntwerpOpslag && !metCode) dbmOntwerpOpslag.zet("achterfoto", img.src).catch(function () {});
        }, function () { zegStatus("Dat bestand kan niet als achtergrond. Kies een foto (JPG of PNG)."); });
        return;
      }
      if (e.target.name === "ontwerp-achterzicht" || e.target.name === "ontwerp-achterzoom") return;
      if (e.target.name !== "ontwerp-logo") { wijziging(); return; }
      var bestand = e.target.files && e.target.files[0];
      if (!bestand) return;  // niets gekozen: het logo dat er staat blijft staan (weghalen kan met de knop)
      e.target.value = "";
      if (bestand.size > 15 * 1024 * 1024) { zegStatus("Dat bestand is groter dan 15 MB. Kies een kleinere versie."); return; }
      var lezer = new FileReader();
      lezer.onload = function () {
        var img = new Image();
        img.onload = function () {
          logo = img; basis.gekozen = "logo"; teken(false); bewaarLaatste();
          zegStatus("Je logo staat erop. Sleep het in het voorbeeld waar je het wilt hebben; met het hoekje maak je het groter of kleiner.");
          if (window.dbmOntwerpOpslag && !metCode && String(lezer.result).length < 8 * 1024 * 1024) dbmOntwerpOpslag.zet("logo", lezer.result).catch(function () {});
        };
        img.onerror = function () { zegStatus("Dat bestand kan niet als logo. Kies een PNG, JPG, WebP of SVG."); };
        img.src = lezer.result;
      };
      lezer.readAsDataURL(bestand);
    });
    blok.addEventListener("click", function (e) {
      var k_ = e.target.closest("[data-ontwerp='logoterug'], [data-ontwerp='logoweg'], [data-ontwerp='tekstterug']");
      if (!k_ || !blok.contains(k_)) return;
      var voor = opname();
      if (k_.getAttribute("data-ontwerp") === "tekstterug") { staat.tekstpos = null; basis.gekozen = "tekst"; }
      else if (k_.getAttribute("data-ontwerp") === "logoterug") { staat.logopos = null; basis.gekozen = "logo"; }
      else {
        logo = null; staat.logopos = null; staat.logoschaal = 1; basis.gekozen = "";
        if (window.dbmOntwerpOpslag && !metCode) dbmOntwerpOpslag.zet("logo", null).catch(function () {});
      }
      stap(voor); bewaar(); teken(false);
    });
    // Het bestand zoals het geprint wordt: doorzichtige vakken, strips twee naast elkaar op 10 × 15 cm. (4.23.6) Zoals
    // photobooth-software (FotoBooth) het nodig heeft: de vakken helemaal doorzichtig (alpha 0) en de rest helemaal dekkend
    // (alpha 255), ook op de randen van afgeronde vakken; een liggende foto op het formaat van de printer (1844 × 1240,
    // 10 × 15 cm op 300 dpi); strips 1200 × 1800, de snee precies in het midden.
    var DRUK_LIGGEND = { b: 1844, h: 1240 };
    function drukvel() {
      teken(true);  // het canvas is al het hele vel (twee strips naast elkaar), zonder snijlijn en hulplijnen
      var liggend = canvas.width > canvas.height;
      var bron = document.createElement("canvas"), W = liggend ? DRUK_LIGGEND.b : canvas.width, H = liggend ? DRUK_LIGGEND.h : canvas.height;
      bron.width = W; bron.height = H;
      var c2 = bron.getContext("2d");
      if (liggend) {  // vullend schalen (1,033 ×): links en rechts valt er 8 pixels af, net als bij afdrukken met overloop
        var sc = Math.max(W / canvas.width, H / canvas.height), w = canvas.width * sc, h = canvas.height * sc;
        c2.imageSmoothingQuality = "high";
        c2.drawImage(canvas, (W - w) / 2, (H - h) / 2, w, h);
      } else c2.drawImage(canvas, 0, 0);
      teken(false);
      try {
        var d = c2.getImageData(0, 0, W, H), px = d.data;
        for (var i = 3; i < px.length; i += 4) {
          if (px[i] < 128) { px[i] = 0; px[i - 1] = 0; px[i - 2] = 0; px[i - 3] = 0; } else px[i] = 255;
        }
        c2.putImageData(d, 0, 0);
      } catch (x) { /* kan het niet, dan zoals het is */ }
      return bron;
    }
    var download = blok.querySelector('[data-ontwerp="download"]');
    if (download) download.addEventListener("click", function () {
      var bron = drukvel();
      var klaar = function (url) {
        var a = document.createElement("a");
        a.href = url; a.download = "photobooth-ontwerp-" + (staat.tekst.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "de-bruins-media") + "-10x15.png";
        document.body.appendChild(a); a.click(); a.remove();
      };
      if (bron.toBlob) bron.toBlob(function (b) { var u = URL.createObjectURL(b); klaar(u); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }, "image/png");
      else klaar(bron.toDataURL("image/png"));
    });
    var link = blok.querySelector('[data-ontwerp="link"]');
    if (link) link.addEventListener("click", function () {
      var adres = location.origin + location.pathname + "?ontwerp-code=" + naarCode(staat);
      var gelukt = function () {
        zegStatus("Link gekopieerd. Wie hem opent, ziet dit ontwerp en kan het verder aanpassen." +
                  (lagen.length ? " Eigen afbeeldingen, tekstvakken, tekeningen en versieringen gaan niet mee in een link." : ""));
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(adres).then(gelukt, function () { window.prompt("Kopieer deze link:", adres); });
      else window.prompt("Kopieer deze link:", adres);
    });
    var aanvraag = blok.querySelector('[data-ontwerp="aanvraag"]');
    if (aanvraag && terugNaarFormulier()) aanvraag.textContent = "Terug naar je aanvraag, met dit ontwerp";
    if (aanvraag) aanvraag.addEventListener("click", function (e) {
      var terug = terugNaarFormulier();
      var basis = terug || blok.getAttribute("data-aanvraag") || aanvraag.getAttribute("href");
      if (blok.getAttribute("data-extern") && !terug) return;  // een extern formulier (Google Forms) kent dit niet
      var code = naarCode(staat);
      var adres = basis + (basis.indexOf("?") < 0 ? "?" : "&") + "ontwerp=" + encodeURIComponent(samenvatting()) + "&ontwerpcode=" + code;
      aanvraag.setAttribute("href", adres);
      // Het ontwerp zelf (met eigen afbeeldingen en tekeningen) gaat als PNG mee: eerst op dit apparaat zetten, dan door
      e.preventDefault();
      var door = function (metBeeld) { location.href = adres + (metBeeld ? "&ontwerpbeeld=1" : ""); };
      try {
        var png = drukvel().toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
        zegStatus("Je ontwerp gaat mee…");
        dbmOntwerpOpslag.zet("voor-aanvraag", { code: code, png: png, tijd: Date.now() }).then(function () { door(true); }, function () { door(false); });
      } catch (x) { door(false); }
    });
    // (4.23.6) Ontwerp opsturen: naam en datum van het feest, en het ontwerp als PNG op drukformaat (met doorzichtige vakken),
    // naar hetzelfde script als het offerteformulier, met dezelfde opbouw. Het script zet de PNG in de Drive en de aanvraag
    // in de lijst; DBM Suite en de photobooth (FotoBooth) halen hem daar op. Het adres van het script staat op het blok.
    var opsturen = blok.querySelector(".ontwerp-opsturen"), scriptUrl = blok.getAttribute("data-script") || "";
    if (opsturen && window.fetch && /^https:\/\/script\.google\.com\/[A-Za-z0-9._\/-]+\/exec$/.test(scriptUrl)) (function () {
      var geopend = Date.now(), zelf = { naam: false, datum: false }, bezig = false;
      var oNaam = opsturen.querySelector('[name="opsturen-naam"]'), oDatum = opsturen.querySelector('[name="opsturen-datum"]');
      var oKnop = opsturen.querySelector('[data-ontwerp="opsturen"]'), oMelding = opsturen.querySelector(".ontwerp-opsturen-melding");
      if (!oNaam || !oDatum || !oKnop || !oMelding) return;
      opsturen.hidden = false;
      function meld(tekst, fout) { oMelding.textContent = tekst; oMelding.className = "ontwerp-opsturen-melding" + (fout ? " fout" : ""); }
      function vulIn() {  // de namen en de datum uit het ontwerp, zolang je ze hier niet zelf veranderde
        if (!zelf.naam && staat.tekst) oNaam.value = staat.tekst;
        if (!zelf.datum && /^\d{4}-\d{2}-\d{2}$/.test(staat.datum || "")) oDatum.value = staat.datum;
      }
      function opnieuw() {  // na versturen iets veranderd: dan kan het nog een keer
        if (bezig || !oKnop.hasAttribute("data-verstuurd")) return;
        oKnop.removeAttribute("data-verstuurd"); oKnop.disabled = false; oKnop.textContent = "Ontwerp opsturen"; meld("");
      }
      ["input", "change"].forEach(function (soort) {
        opsturen.addEventListener(soort, function (e) {  // deze velden horen niet bij het ontwerp zelf
          e.stopPropagation();
          if (e.target === oNaam) zelf.naam = true;
          if (e.target === oDatum) zelf.datum = true;
          opnieuw();
        });
      });
      naWijziging = function () { vulIn(); opnieuw(); };
      vulIn();
      oKnop.addEventListener("click", function () {
        if (bezig || oKnop.hasAttribute("data-verstuurd")) return;
        if (!oNaam.value.trim()) { oNaam.value = ""; oNaam.reportValidity(); oNaam.focus(); return; }
        if (!oDatum.value || !oDatum.checkValidity()) { oDatum.reportValidity(); oDatum.focus(); return; }
        if (formaat() === FORMATEN.staand2) {
          meld("Een staande foto met 2 foto's kan de photobooth niet gebruiken. Kies strips of een liggende foto; dan kun je hem opsturen.", true);
          return;
        }
        var png;
        try { png = drukvel().toDataURL("image/png").replace(/^data:image\/png;base64,/, ""); }
        catch (x) { meld("Je ontwerp kon niet als afbeelding worden gemaakt. Download het en stuur het per mail.", true); return; }
        if (png.length >= 12000000) {  // het script neemt hooguit ongeveer 9 MB aan
          meld("Je ontwerp is te groot om op te sturen (" + (png.length * 0.75 / 1e6).toFixed(1).replace(".", ",") + " MB). Kies een kleinere " +
               "achtergrondfoto, of download het en stuur het per mail.", true);
          return;
        }
        var code = naarCode(staat);
        var omschrijving = samenvatting().slice(0, 600) + (/^[A-Za-z0-9_-]{8,600}$/.test(code) ? " [ontwerp:" + code + "]" : "");
        bezig = true; oKnop.disabled = true; oKnop.textContent = "Bezig met versturen…"; meld("");
        setTimeout(function () {  // het script negeert wat binnen 2,5 seconde na openen komt (robots): even wachten
          var inhoud = { velden: [{ id: "naam", label: "Naam", koppeling: "naam", waarde: oNaam.value.trim().slice(0, 200) },
                                  { id: "datum", label: "Datum", koppeling: "datum", waarde: oDatum.value },
                                  { id: "ontwerp", label: "Photobooth-ontwerp", koppeling: "", waarde: omschrijving }],
                         website: "", _t: Date.now() - geopend, ontwerp: png };
          fetch(scriptUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(inhoud) })
            .then(function (r) { return r.json(); })
            .then(function (r) {
              if (!r || !r.ok) throw new Error((r && r.fout) || "fout");
              bezig = false; oKnop.setAttribute("data-verstuurd", "1"); oKnop.textContent = "Verstuurd ✓";
              meld("Je ontwerp is binnen. Pas je nog iets aan, dan kun je het opnieuw opsturen.");
            })
            .catch(function (e) {
              bezig = false; oKnop.disabled = false; oKnop.textContent = "Ontwerp opsturen";
              meld(e && e.message === "druk" ? "Het is even te druk. Probeer het over een uur nog eens, of download je ontwerp en stuur het per mail."
                : "Versturen lukte niet. Probeer het nog eens, of download je ontwerp en stuur het per mail.", true);
            });
        }, Math.max(0, 3000 - (Date.now() - geopend)));
      });
    })();
    // -- bediening van de vrije laag --------------------------------------------------------------------------------------
    canvas.setAttribute("tabindex", "0");
    canvas.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* oudere browser */ }
      canvas.focus({ preventScroll: true });
      var p = punt(e), voor = gebaar ? gebaar.voor : opname();
      wijzers[e.pointerId] = p;
      if (modus === "pen") {
        var lijn = { id: nieuwId(), soort: "lijn", punten: [[Math.round(p.x), Math.round(p.y)]], kleur: pen.kleur, dikte: pen.dikte };
        lagen.push(lijn); gebaar = { soort: "pen", laag: lijn, voor: voor }; straks(); return;
      }
      if (modus === "gum") { gebaar = { soort: "gum", voor: voor }; gum(p); return; }
      if (modus === "achter") {  // de achtergrondfoto verschuiven (één vinger of de muis) of inzoomen (twee vingers)
        var tw = tweeVingers();
        gebaar = tw ? { soort: "achterknijp", voor: voor, d0: tw.d, z0: staat.achterzoom || 1 }
                    : { soort: "achterpan", voor: voor, p0: punt.ruw, pos0: (staat.achterpos || [0.5, 0.5]).slice() };
        canvas.style.cursor = "grabbing"; return;
      }
      var l = vind(gekozen), twee = tweeVingers();
      if (twee && !l && basis.gekozen === "tekst" && basis.tekstMidden) {  // twee vingers op de tekst: groter, kleiner en verplaatsen
        gebaar = { soort: "tekstknijp", voor: voor, d0: twee.d, m0: twee.m, s0: staat.tekstschaal || 1, c0: { x: basis.tekstMidden.x, y: basis.tekstMidden.y } }; return;
      }
      if (twee && !l && basis.gekozen === "logo" && basis.logoVak) {  // twee vingers op het logo: groter, kleiner en verplaatsen
        var lv = basis.logoVak;
        gebaar = { soort: "logoknijp", voor: voor, d0: twee.d, m0: twee.m, s0: staat.logoschaal || 1, c0: { x: lv.x + lv.w / 2, y: lv.y + lv.h / 2 } }; return;
      }
      if (twee && l && l.soort !== "lijn") {  // twee vingers: groter, kleiner en draaien
        gebaar = { soort: "knijp", laag: l, voor: voor, d0: twee.d, h0: twee.hoek, m0: twee.m, s0: l.schaal, a0: l.hoek, x0: l.x, y0: l.y }; return;
      }
      var r = 18 * k();
      if (l && l.soort !== "lijn") {
        var h = hendels(l);
        if (afstand(p, h.draai) <= r) { gebaar = { soort: "draai", laag: l, voor: voor }; return; }
        if (afstand(p, h.schaal) <= r) { gebaar = { soort: "schaal", laag: l, voor: voor, d0: Math.max(1, afstand(p, l)), s0: l.schaal }; return; }
      }
      var raakt = null;
      for (var i = lagen.length - 1; i >= 0; i--) if (raak(lagen[i], p, 8 * k())) { raakt = lagen[i]; break; }
      if (raakt) {
        basis.gekozen = ""; kies(raakt.id);
        gebaar = { soort: "sleep", laag: raakt, voor: voor, p0: p, x0: raakt.x, y0: raakt.y,
                   punten0: raakt.punten ? raakt.punten.map(function (q) { return q.slice(); }) : null };
        return;
      }
      gebaar = basisGebaar(p, voor); kies(null);
    });
    // Het ontwerp zelf aanpassen, zoals in het fotoboek: wat ligt er onder de muis?
    function basisRaak(p) {
      var f = formaat(), l = basis.l || indeling(f, staat.plek, staat), r = 16 * k(), v = basis.tekstVak, i;
      if (basis.gekozen === "tekst" && v && afstand(p, { x: v.x + v.w, y: v.y + v.h }) <= r) return { soort: "tekstschaal" };
      var lv = basis.logoVak;
      if (lv && basis.gekozen === "logo" && afstand(p, { x: lv.x + lv.w, y: lv.y + lv.h }) <= r) return { soort: "logoschaal" };
      if (lv && p.x >= lv.x && p.x <= lv.x + lv.w && p.y >= lv.y && p.y <= lv.y + lv.h) return { soort: "logo" };
      if (staat.tekstpos && v && p.x >= v.x && p.x <= v.x + v.w && p.y >= v.y && p.y <= v.y + v.h) return { soort: "tekst" };  // los: ook boven een foto
      if (Math.abs(p.y - l.grens) <= r * 0.8) return { soort: "grens" };
      for (i = 0; i < l.vakken.length; i++) {
        var w = l.vakken[i];
        if (p.x >= w.x && p.x <= w.x + w.w && p.y >= w.y && p.y <= w.y + w.h) return { soort: "foto", i: i };
      }
      if (v && p.x >= v.x && p.x <= v.x + v.w && p.y >= v.y && p.y <= v.y + v.h) return { soort: "tekst" };
      var t = l.tekst;
      if (!(p.y >= t.y && p.y <= t.y + t.h)) return { soort: "ruimte" };
      return { soort: "" };
    }
    function basisGebaar(p, voor) {
      var wat = basisRaak(p), l = basis.l;
      if (wat.soort !== "tekst" && wat.soort !== "tekstschaal" && wat.soort !== "logo" && wat.soort !== "logoschaal") basis.gekozen = "";
      if (wat.soort === "logo" || wat.soort === "logoschaal") {
        var lv = basis.logoVak, c0 = { x: lv.x + lv.w / 2, y: lv.y + lv.h / 2 };
        basis.gekozen = "logo";
        if (wat.soort === "logoschaal") return { soort: "logoschaal", voor: voor, s0: staat.logoschaal || 1, d0: Math.max(1, afstand(p, c0)), c: c0 };
        return { soort: "logo", voor: voor, p0: p, c0: c0 };
      }
      if (wat.soort === "tekstschaal") {
        var v = basis.tekstVak, c = { x: v.x + v.w / 2, y: v.y + v.h / 2 };
        return { soort: "tekstschaal", voor: voor, s0: staat.tekstschaal || 1, d0: Math.max(1, afstand(p, c)), c: c };
      }
      if (wat.soort === "tekst") {  // kiezen; slepen zet de tekst los (dubbelklik: typen)
        basis.gekozen = "tekst";
        return basis.tekstMidden ? { soort: "tekstsleep", voor: voor, p0: p, c0: { x: basis.tekstMidden.x, y: basis.tekstMidden.y } } : null;
      }
      if (wat.soort === "grens") { basis.hulp = { soort: "grens" }; return { soort: "grens", voor: voor }; }
      if (wat.soort === "foto") return { soort: "fotopan", voor: voor, i: wat.i, p0: p, pos0: ((staat.fotopos || [])[wat.i] || [0.5, 0.5]).slice() };
      if (wat.soort === "ruimte" && l) { basis.hulp = { soort: "ruimte" }; return { soort: "ruimte", voor: voor, p0: p, m0: l.m, basisM: l.basisM }; }
      return null;
    }
    function basisCursor(p) {
      if (modus !== "kies") return;
      for (var i = lagen.length - 1; i >= 0; i--) if (raak(lagen[i], p, 8 * k())) { canvas.style.cursor = "move"; return; }
      var c = { tekstschaal: "nwse-resize", logoschaal: "nwse-resize", logo: "move", grens: "row-resize", foto: "grab", tekst: "move", ruimte: "ns-resize" }[basisRaak(p).soort];
      canvas.style.cursor = c || "default";
    }
    function basisSleep(p) {  // tijdens het slepen aan het ontwerp zelf
      var f = formaat(), g = gebaar;
      if (g.soort === "grens") {
        var deel = (staat.plek === "boven" ? p.y : f.h - p.y) / f.h;
        staat.tekstdeel = Math.round(Math.min(0.5, Math.max(0.08, deel)) * 1000) / 1000;
      } else if (g.soort === "ruimte") {
        var d = f.raster ? ((p.x - g.p0.x) + (p.y - g.p0.y)) / 2 : (p.y - g.p0.y);
        staat.ruimte = Math.round(Math.min(2.5, Math.max(0.25, (g.m0 + d * 0.5) / g.basisM)) * 100) / 100;
      } else if (g.soort === "tekstschaal") {
        staat.tekstschaal = Math.round(Math.min(2, Math.max(0.5, g.s0 * afstand(p, g.c) / g.d0)) * 100) / 100;
      } else if (g.soort === "achterpan" && basis.achterfoto) {
        var Wv = f.vel === 2 ? f.b * 2 : f.b;  // de achtergrond ligt over het hele vel
        var af = basis.achterfoto, sc_ = Math.max(Wv / af.naturalWidth, f.h / af.naturalHeight) * (staat.achterzoom || 1);
        var ow_ = af.naturalWidth * sc_ - Wv, oh_ = af.naturalHeight * sc_ - f.h;
        var q_ = punt.ruw || p;
        if (!g.p0) { g.p0 = q_; g.pos0 = (staat.achterpos || [0.5, 0.5]).slice(); }
        staat.achterpos = [ow_ > 1 ? Math.round(Math.min(1, Math.max(0, g.pos0[0] - (q_.x - g.p0.x) / ow_)) * 1000) / 1000 : 0.5,
                           oh_ > 1 ? Math.round(Math.min(1, Math.max(0, g.pos0[1] - (q_.y - g.p0.y) / oh_)) * 1000) / 1000 : 0.5];
      } else if (g.soort === "achterknijp") {
        var tz = tweeVingers(); if (!tz) return;
        zetAchterzoom(g.z0 * tz.d / Math.max(1, g.d0));
      } else if (g.soort === "logoschaal") {
        staat.logoschaal = Math.round(Math.min(4, Math.max(0.2, g.s0 * afstand(p, g.c) / g.d0)) * 100) / 100;
      } else if (g.soort === "logoknijp") {
        var tv = tweeVingers(); if (!tv) return;
        staat.logoschaal = Math.round(Math.min(4, Math.max(0.2, g.s0 * tv.d / Math.max(1, g.d0))) * 100) / 100;
        zetLogo({ x: g.c0.x + tv.m.x - g.m0.x, y: g.c0.y + tv.m.y - g.m0.y });
      } else if (g.soort === "tekstsleep") {
        if (!g.los && afstand(p, g.p0) < 6 * k()) return;
        g.los = true; canvas.style.cursor = "move";
        zetTekst({ x: g.c0.x + p.x - g.p0.x, y: g.c0.y + p.y - g.p0.y }, true);
      } else if (g.soort === "tekstknijp") {
        var tk_ = tweeVingers(); if (!tk_) return;
        staat.tekstschaal = Math.round(Math.min(2, Math.max(0.5, g.s0 * tk_.d / Math.max(1, g.d0))) * 100) / 100;
        zetTekst({ x: g.c0.x + tk_.m.x - g.m0.x, y: g.c0.y + tk_.m.y - g.m0.y });
      } else if (g.soort === "logo") {
        if (!g.los && afstand(p, g.p0) < 6 * k()) return;  // eerst een stukje bewegen: een klik kiest alleen
        g.los = true; canvas.style.cursor = "move";
        zetLogo({ x: g.c0.x + p.x - g.p0.x, y: g.c0.y + p.y - g.p0.y }, true);
      } else if (g.soort === "fotopan") {
        var l = basis.l, v = l.vakken[g.i], img = fotoVoor(g.i);
        if (img && img.naturalWidth) {
          var sc = Math.max(v.w / img.naturalWidth, v.h / img.naturalHeight), ow = img.naturalWidth * sc - v.w, oh = img.naturalHeight * sc - v.h;
          var pos = [ow > 1 ? Math.min(1, Math.max(0, g.pos0[0] - (p.x - g.p0.x) / ow)) : 0.5, oh > 1 ? Math.min(1, Math.max(0, g.pos0[1] - (p.y - g.p0.y) / oh)) : 0.5];
          staat.fotopos = (staat.fotopos || []).slice(); while (staat.fotopos.length <= g.i) staat.fotopos.push(null);
          staat.fotopos[g.i] = [Math.round(pos[0] * 100) / 100, Math.round(pos[1] * 100) / 100];
        }
        g.doel = null; basis.hulp = null;
        l.vakken.forEach(function (w, j) { if (j !== g.i && p.x >= w.x && p.x <= w.x + w.w && p.y >= w.y && p.y <= w.y + w.h) { g.doel = j; basis.hulp = { soort: "doel", i: j }; } });
        if (g.doel !== null) { staat.fotopos[g.i] = g.pos0; }  // boven een ander vak: niet verschuiven maar wisselen
        canvas.style.cursor = "grabbing";
      }
      straks();
    }
    function zetLogo(c, hulp, toetsen) {  // het logo los neerzetten met zijn midden op c (klikt vast op het midden van de strip)
      var f = formaat(), x = Math.max(0, Math.min(f.b, c.x)), y = Math.max(0, Math.min(f.h, c.y));
      if (!staat.logopos) zegStatus("Het logo staat nu los: zet het neer waar je wilt. Met “Logo terug boven de tekst” staat het weer op zijn vaste plek.");
      basis.hulp = null;
      if (!toetsen && Math.abs(x - f.b / 2) <= 12 * k()) { x = f.b / 2; if (hulp) basis.hulp = { soort: "midden" }; }  // met de pijltjes: precies
      staat.logopos = [Math.round(x / f.b * 1000) / 1000, Math.round(y / f.h * 1000) / 1000];
    }
    function zetAchterzoom(z) {
      staat.achterzoom = Math.round(Math.min(3, Math.max(1, z)) * 100) / 100;
      var sz = veld("ontwerp-achterzoom"); if (sz) sz.value = Math.round(staat.achterzoom * 100);
    }
    function zetTekst(c, hulp, toetsen) {  // de tekst los neerzetten met zijn midden op c (klikt vast op het midden van de strip)
      var f = formaat(), x = Math.max(0, Math.min(f.b, c.x)), y = Math.max(0, Math.min(f.h, c.y));
      if (!staat.tekstpos) zegStatus("De tekst staat nu los: zet hem neer waar je wilt. Met “Tekst terug op zijn plek” staat hij weer in het tekstvak.");
      basis.hulp = null;
      if (!toetsen && Math.abs(x - f.b / 2) <= 12 * k()) { x = f.b / 2; if (hulp) basis.hulp = { soort: "midden" }; }  // met de pijltjes: precies
      staat.tekstpos = [Math.round(x / f.b * 1000) / 1000, Math.round(y / f.h * 1000) / 1000];
    }
    function logoKnoppen() {
      Array.prototype.forEach.call(blok.querySelectorAll("[data-ontwerp='tekstterug']"), function (x) { x.hidden = !staat.tekstpos; });
      Array.prototype.forEach.call(blok.querySelectorAll("[data-ontwerp='logoterug']"), function (x) { x.hidden = !(logo && staat.logopos); });
      Array.prototype.forEach.call(blok.querySelectorAll("[data-ontwerp='logoweg'], .ontwerp-logohint"), function (x) { x.hidden = !logo; });
    }
    function basisLos(g) {
      if (g.soort === "fotopan" && g.doel !== null && g.doel !== undefined) {  // wisselen van vak
        var n = Math.max(fotos.length, 4), volg = (staat.fotovolg && staat.fotovolg.length ? staat.fotovolg : []).slice();
        for (var i = 0; i < n; i++) if (volg[i] == null) volg[i] = i;
        var t = volg[g.i]; volg[g.i] = volg[g.doel]; volg[g.doel] = t;
        var pos = (staat.fotopos || []).slice(); while (pos.length < n) pos.push(null);
        var tp = pos[g.i]; pos[g.i] = pos[g.doel]; pos[g.doel] = tp;
        staat.fotovolg = volg.slice(0, 4); staat.fotopos = pos.slice(0, 4);
      }
      basis.hulp = null; bewaar();
    }
    // Dubbelklik op de tekst: typen in het voorbeeld zelf (de datum kies je in het veld)
    canvas.addEventListener("dblclick", function (e) {
      var p = punt(e), v = basis.tekstVak;
      if (!v || p.x < v.x || p.x > v.x + v.w) return;
      var regel = basis.regels.filter(function (r) { return p.y >= r.y0 && p.y <= r.y1; })[0];
      if (!regel) return;
      e.preventDefault();
      var invoer = veld(regel.veld); if (!invoer) return;
      if (regel.veld === "ontwerp-datum") { invoer.focus(); try { invoer.showPicker(); } catch (x) { /* oudere browser */ } return; }
      var r = canvas.getBoundingClientRect(), schaal = r.height / canvas.height, f = formaat();
      var rechts = f.vel === 2 && (e.clientX - r.left) > r.width / 2;
      var vak_ = canvas.parentNode, vr = vak_.getBoundingClientRect();
      var el = document.createElement("input");
      el.type = "text"; el.className = "ontwerp-intypen"; el.maxLength = 40; el.value = invoer.value;
      el.setAttribute("aria-label", regel.veld === "ontwerp-tekst" ? "Jullie namen" : "Extra regel");
      var x0 = r.left - vr.left + ((rechts ? f.b : 0) + v.x) * schaal, w = v.w * schaal;
      Object.assign(el.style, { left: x0 + "px", top: (r.top - vr.top + regel.y0 * schaal) + "px", width: Math.max(w, 140) + "px",
        height: Math.max(28, (regel.y1 - regel.y0) * schaal) + "px", fontSize: Math.max(13, (regel.y1 - regel.y0) * schaal * 0.62) + "px" });
      vak_.appendChild(el); el.focus(); el.select();
      var voor = opname();
      el.addEventListener("input", function () { invoer.value = el.value; wijziging(); });
      var klaar = function () { el.remove(); stap(voor); };
      el.addEventListener("blur", klaar);
      el.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === "Escape") { ev.preventDefault(); el.blur(); } });
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!wijzers[e.pointerId]) { if (e.pointerType === "mouse") basisCursor(punt(e)); return; }
      var p = punt(e); wijzers[e.pointerId] = p;
      if (!gebaar) return;
      if (!gebaar.laag && gebaar.soort !== "pen" && gebaar.soort !== "gum") { basisSleep(p); return; }
      var l = gebaar.laag;
      if (gebaar.soort === "pen") {
        var z = l.punten[l.punten.length - 1];
        if (afstand(p, { x: z[0], y: z[1] }) >= 1.5 * k()) { l.punten.push([Math.round(p.x), Math.round(p.y)]); straks(); }
      } else if (gebaar.soort === "gum") gum(p);
      else if (gebaar.soort === "sleep") {
        var dx = p.x - gebaar.p0.x, dy = p.y - gebaar.p0.y;
        if (l.punten) l.punten = gebaar.punten0.map(function (q) { return [q[0] + dx, q[1] + dy]; });
        else { l.x = Math.round(gebaar.x0 + dx); l.y = Math.round(gebaar.y0 + dy); }
        straks();
      } else if (gebaar.soort === "schaal") { l.schaal = Math.max(0.05, Math.min(20, gebaar.s0 * afstand(p, l) / gebaar.d0)); paneel(); straks(); }
      else if (gebaar.soort === "draai") {
        var a = Math.atan2(p.y - l.y, p.x - l.x) * 180 / Math.PI + 90;
        var recht = Math.round(a / 90) * 90; l.hoek = Math.abs(a - recht) < 4 ? recht % 360 : Math.round(a);  // klikt vast op recht
        straks();
      } else if (gebaar.soort === "knijp") {
        var t = tweeVingers(); if (!t) return;
        l.schaal = Math.max(0.05, Math.min(20, gebaar.s0 * t.d / Math.max(1, gebaar.d0)));
        l.hoek = Math.round(gebaar.a0 + t.hoek - gebaar.h0);
        l.x = Math.round(gebaar.x0 + t.m.x - gebaar.m0.x); l.y = Math.round(gebaar.y0 + t.m.y - gebaar.m0.y);
        paneel(); straks();
      }
    });
    function loslaten(e) {
      delete wijzers[e.pointerId];
      if (!gebaar) return;
      if (gebaar.soort === "knijp" && Object.keys(wijzers).length === 1) {  // één vinger blijft: verder slepen
        var id = Object.keys(wijzers)[0], l = gebaar.laag;
        gebaar = { soort: "sleep", laag: l, voor: gebaar.voor, p0: wijzers[id], x0: l.x, y0: l.y, punten0: null }; return;
      }
      if (gebaar.soort === "tekstknijp" && Object.keys(wijzers).length === 1 && basis.tekstMidden) {
        gebaar = { soort: "tekstsleep", voor: gebaar.voor, p0: wijzers[Object.keys(wijzers)[0]], c0: { x: basis.tekstMidden.x, y: basis.tekstMidden.y }, los: true }; return;
      }
      if (gebaar.soort === "achterknijp" && Object.keys(wijzers).length === 1) {
        gebaar = { soort: "achterpan", voor: gebaar.voor, p0: null, pos0: null }; return;  // begint opnieuw bij de volgende beweging
      }
      if (gebaar.soort === "logoknijp" && Object.keys(wijzers).length === 1 && basis.logoVak) {
        var lv = basis.logoVak;
        gebaar = { soort: "logo", voor: gebaar.voor, p0: wijzers[Object.keys(wijzers)[0]], c0: { x: lv.x + lv.w / 2, y: lv.y + lv.h / 2 }, los: true }; return;
      }
      if (Object.keys(wijzers).length) return;
      if (!gebaar.laag && gebaar.soort !== "pen" && gebaar.soort !== "gum") basisLos(gebaar);
      stap(gebaar.voor); gebaar = null; teken(false); canvas.style.cursor = "";
    }
    canvas.addEventListener("pointerup", loslaten);
    canvas.addEventListener("wheel", function (e) {  // bij 'Foto verschuiven': het muiswiel zoomt de achtergrondfoto in en uit
      if (modus !== "achter" || !basis.achterfoto) return;
      e.preventDefault();
      var voor = opname();
      zetAchterzoom((staat.achterzoom || 1) * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
      stap(voor); bewaar(); straks();
    }, { passive: false });
    canvas.addEventListener("pointercancel", loslaten);
    canvas.addEventListener("keydown", function (e) {
      var l = vind(gekozen);
      if (!l && basis.gekozen === "tekst" && basis.tekstMidden) {  // de tekst met de pijltjes verplaatsen, met + en - groter of kleiner
        var pijlT = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], groterT = { "+": 1.1, "=": 1.1, "-": 1 / 1.1 }[e.key];
        if (pijlT || groterT) {
          e.preventDefault();
          var voorT = opname(), stT = (e.shiftKey ? 25 : 5) * k();
          if (pijlT) zetTekst({ x: basis.tekstMidden.x + pijlT[0] * stT, y: basis.tekstMidden.y + pijlT[1] * stT }, false, true);
          else staat.tekstschaal = Math.round(Math.min(2, Math.max(0.5, (staat.tekstschaal || 1) * groterT)) * 100) / 100;
          stap(voorT); bewaar(); teken(false); return;
        }
      }
      if (!l && basis.gekozen === "logo" && basis.logoVak) {  // het logo met de pijltjes verplaatsen, met + en - groter of kleiner
        var pijl = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], groter = { "+": 1.1, "=": 1.1, "-": 1 / 1.1 }[e.key];
        if (pijl || groter) {
          e.preventDefault();
          var voor_ = opname(), lv = basis.logoVak, st_ = (e.shiftKey ? 25 : 5) * k();
          if (pijl) zetLogo({ x: lv.x + lv.w / 2 + pijl[0] * st_, y: lv.y + lv.h / 2 + pijl[1] * st_ }, false, true);
          else staat.logoschaal = Math.round(Math.min(4, Math.max(0.2, (staat.logoschaal || 1) * groter)) * 100) / 100;
          stap(voor_); bewaar(); teken(false); return;
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && l) { e.preventDefault(); weghalen(); return; }
      if (e.key === "Escape") { basis.gekozen = ""; kies(null); return; }
      var stappen = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (stappen && l) {
        e.preventDefault();
        var voor = opname(), n = (e.shiftKey ? 25 : 5) * k();
        if (l.punten) l.punten = l.punten.map(function (q) { return [q[0] + stappen[0] * n, q[1] + stappen[1] * n]; });
        else { l.x += stappen[0] * n; l.y += stappen[1] * n; }
        stap(voor); teken(false);
      }
    });
    blok.addEventListener("keydown", function (e) {  // Ctrl+Z / Ctrl+Y, behalve tijdens het typen in een veld
      if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var t = e.key.toLowerCase();
      if (t === "z" && !e.shiftKey) { e.preventDefault(); terug(); } else if (t === "y" || (t === "z" && e.shiftKey)) { e.preventDefault(); opnieuw(); }
    });
    // knoppen: gereedschap, toevoegen, ongedaan maken, volgorde, groot bewerken
    Array.prototype.forEach.call(blok.querySelectorAll("[data-vorm]"), function (k_) {
      var v = VORMEN[k_.getAttribute("data-vorm")]; if (!v) return;
      k_.innerHTML = '<svg viewBox="-4 -4 108 ' + (v.h + 8) + '" aria-hidden="true" focusable="false"><path d="' + v.pad + '" ' +
        (v.dikte ? 'fill="none" stroke="currentColor" stroke-width="' + Math.max(v.dikte, 5) + '" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"') + "></path></svg>";
      k_.setAttribute("title", v.naam); k_.setAttribute("aria-label", v.naam);
    });
    blok.addEventListener("click", function (e) {
      var k_ = e.target.closest("[data-modus], [data-vrij], [data-vorm], [data-penkleur]");
      if (!k_ || !blok.contains(k_)) return;
      if (k_.hasAttribute("data-modus")) {
        var nieuweModus = k_.getAttribute("data-modus");
        if (nieuweModus === "achter" && modus === "achter") nieuweModus = "kies";  // nog een keer: klaar met verschuiven
        zetModus(nieuweModus);
        if (nieuweModus === "achter") zegStatus("Sleep in het voorbeeld om de achtergrondfoto te verschuiven; inzoomen met de schuif, het muiswiel of twee vingers. Klik nog een keer op de knop als je klaar bent.");
        return;
      }
      if (k_.hasAttribute("data-penkleur")) {
        pen.kleur = k_.getAttribute("data-penkleur");
        Array.prototype.forEach.call(blok.querySelectorAll("[data-penkleur]"), function (x) { x.setAttribute("aria-pressed", x === k_ ? "true" : "false"); });
        var pk = veld("pen-kleur"); if (pk) pk.value = pen.kleur;
        return;
      }
      var m = midden(), breed = formaat().b;
      if (k_.hasAttribute("data-vorm")) {
        var vorm = k_.getAttribute("data-vorm"), v = VORMEN[vorm], b = Math.round(breed * (vorm === "ornament" ? 0.6 : 0.24));
        voegToe({ id: nieuwId(), soort: "versiering", vorm: vorm, kleur: tekstKleur(), b: b, h: Math.round(b * v.h / 100), x: m.x, y: m.y, schaal: 1, hoek: 0 });
        return;
      }
      var actie = k_.getAttribute("data-vrij"), l = vind(gekozen), voor = opname();
      if (actie === "tekst") {
        voegToe({ id: nieuwId(), soort: "tekst", tekst: "Jullie tekst", letter: staat.letter, kleur: tekstKleur(), grootte: Math.round(Math.min(breed, canvas.height) * 0.09),
                  x: m.x, y: m.y, schaal: 1, hoek: 0 });
        var tv = gekozenPaneel && gekozenPaneel.querySelector('[name="laag-tekst"]'); if (tv) { tv.focus(); tv.select(); }
      }
      else if (actie === "terug") terug();
      else if (actie === "opnieuw") opnieuw();
      else if (actie === "weg") weghalen();
      else if (actie === "voren" && l) { lagen = lagen.filter(function (x) { return x !== l; }).concat([l]); stap(voor); teken(false); }
      else if (actie === "achteren" && l) { lagen = [l].concat(lagen.filter(function (x) { return x !== l; })); stap(voor); teken(false); }
      else if (actie === "dubbel" && l) {
        var kopie = JSON.parse(JSON.stringify(l)); kopie.id = nieuwId();
        if (kopie.punten) kopie.punten = kopie.punten.map(function (q) { return [q[0] + 30, q[1] + 30]; }); else { kopie.x += 30; kopie.y += 30; }
        voegToe(kopie);
      }
      else if (actie === "groot" || actie === "klaar") {
        var aan = actie === "groot";
        blok.classList.toggle("ontwerp-groot", aan); document.documentElement.classList.toggle("ontwerp-groot-open", aan);
        teken(false); if (aan) canvas.focus({ preventScroll: true });
      }
    });
    blok.addEventListener("change", function (e) {
      if (e.target.name !== "ontwerp-afbeelding") return;
      var bestanden = Array.prototype.slice.call(e.target.files || [], 0, 8);
      e.target.value = "";
      if (!bestanden.length) return;
      zegStatus("Afbeelding laden…");
      Promise.all(bestanden.map(function (b) { return laadBeeld(b).catch(function () { return null; }); })).then(function (imgs) {
        var voor = opname(), m = midden(), laatste = null, mislukt = 0;
        imgs.forEach(function (img, n) {
          if (!img) { mislukt++; return; }
          var id = nieuwId(), s = Math.min(formaat().b * 0.6 / img.naturalWidth, canvas.height * 0.3 / img.naturalHeight);
          beelden[id] = img;
          laatste = { id: id, soort: "foto", beeld: id, b: Math.round(img.naturalWidth * s), h: Math.round(img.naturalHeight * s), x: m.x + n * 30, y: m.y + n * 30, schaal: 1, hoek: 0 };
          lagen.push(laatste);
        });
        if (laatste) { stap(voor); zetModus("kies"); kies(laatste.id); }
        zegStatus(mislukt ? "Een afbeelding kon niet worden geopend. Kies een JPG, PNG of WebP." : "Sleep de afbeelding naar de goede plek.");
      });
    }, true);
    if (gekozenPaneel) {
      gekozenPaneel.addEventListener("focusin", function () { paneelVoor = opname(); });
      gekozenPaneel.addEventListener("input", function (e) {
        var l = vind(gekozen); if (!l) return;
        if (paneelVoor === null) paneelVoor = opname();
        if (e.target.name === "laag-tekst") l.tekst = e.target.value.slice(0, 120);
        if (e.target.name === "laag-letter") l.letter = LETTERS[e.target.value] ? e.target.value : l.letter;
        if (e.target.name === "laag-grootte") { l.grootte = Math.max(12, Number(e.target.value) || l.grootte) / l.schaal; }
        if (e.target.name === "laag-kleur" && kleurOk(e.target.value)) l.kleur = e.target.value.toLowerCase();
        e.stopPropagation();  // niet het ontwerp eronder opnieuw lezen
        straks();
      });
      gekozenPaneel.addEventListener("change", function (e) { e.stopPropagation(); if (paneelVoor !== null) { stap(paneelVoor); paneelVoor = opname(); } });
    }
    if (penPaneel) penPaneel.addEventListener("input", function (e) {
      e.stopPropagation();
      if (e.target.name === "pen-kleur" && kleurOk(e.target.value)) {
        pen.kleur = e.target.value.toLowerCase();
        Array.prototype.forEach.call(blok.querySelectorAll("[data-penkleur]"), function (x) { x.setAttribute("aria-pressed", "false"); });
      }
      if (e.target.name === "pen-dikte") pen.dikte = Math.max(2, Math.min(80, Number(e.target.value) || 12));
    });
    Array.prototype.forEach.call(blok.querySelectorAll("[data-penkleur]"), function (x) { x.style.background = x.getAttribute("data-penkleur"); });
    // Je eigen werk van de vorige keer terug (niet bij een gedeeld ontwerp of een ontwerp uit een aanvraag)
    metCode = !!code;
    if (!metCode) dbmOntwerpOpslag.lees("achterfoto").then(function (src) {  // je eigen achtergrondfoto van de vorige keer
      if (!src || typeof src !== "string") return;
      var img = new Image(); img.onload = function () { zetAchterfoto(img); }; img.src = src;
    }).catch(function () {});
    if (!metCode) dbmOntwerpOpslag.lees("logo").then(function (src) {  // je eigen logo van de vorige keer
      if (!src || typeof src !== "string" || logo) return;
      var img = new Image(); img.onload = function () { if (!logo) { logo = img; teken(false); } }; img.src = src;
    }).catch(function () {});
    if (!metCode) dbmOntwerpOpslag.lees("lagen").then(function (v) {
      if (!v || !Array.isArray(v.lagen) || lagen.length) return;
      Object.keys(v.beelden || {}).forEach(function (id) { var img = new Image(); img.onload = function () { teken(false); }; img.src = v.beelden[id]; beelden[id] = img; });
      lagen = v.lagen.filter(function (l) { return l && l.id && (l.soort !== "foto" || beelden[l.beeld]); });
      teken(false);
    }).catch(function () { /* geen opslag: dan begin je opnieuw */ });
    knoppenStaat();
    teken(false);
    if (document.fonts && document.fonts.load) {
      Promise.all(["600 40px \"DBM Montserrat\"", "500 40px \"DBM Lora\"", "italic 500 40px \"DBM Lora Cursief\""].map(function (f) {
        return document.fonts.load(f).catch(function () { return null; });
      })).then(function () { teken(false); });
    }
  });
})();


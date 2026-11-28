/* Gemaakt door DBM Suite. Dit bestand wordt bij elke update vervangen. */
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
  function filmBron(el, bronnen) {
    var fb = Number(el.getAttribute("width")) || 16, fh = Number(el.getAttribute("height")) || 9;
    var w = el.clientWidth || (el.parentNode && el.parentNode.clientWidth) || window.innerWidth;
    var h = el.clientHeight || (el.parentNode && el.parentNode.clientHeight) || w * fh / fb;
    var nodig = Math.min(fb, fh) * Math.max(w / fb, h / fh) * Math.min(window.devicePixelRatio || 1, 2);  // object-fit: cover
    var c = navigator.connection || {}, max = 1080;
    if (/(^|-)2g$|^3g$/.test(c.effectiveType || "")) max = 480;
    else if (c.downlink && c.downlink < 5) max = 720;
    if (window.innerWidth <= 700) max = Math.min(max, 720);
    var lijst = bronnen.filter(function (b) { return b.h <= max; });
    if (!lijst.length) lijst = [bronnen[bronnen.length - 1]];
    var gekozen = lijst[0];                                       // de grootste die mag …
    for (var i = 0; i < lijst.length; i++) if (lijst[i].h >= nodig * 0.8) gekozen = lijst[i];  // … of de kleinste die scherp genoeg is
    return gekozen.src;
  }
  // Begint bij het beeld van de voorbeeldfoto (data-start), zodat je de overgang van foto naar film niet ziet
  function speelVanaf(v, bron) {
    var start = Number(v.getAttribute("data-start")) || 0;
    var speel = function () { var b = v.play(); if (b && b.catch) b.catch(function () { /* niet toegestaan: de foto blijft staan */ }); };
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
      var bron = bronnenHeld && bronnenHeld.length ? filmBron(video, bronnenHeld)
        : (window.innerWidth <= 700 && video.getAttribute("data-src-mobiel")) || video.getAttribute("data-src");
      video.addEventListener("playing", function () { video.classList.add("speelt"); }, { once: true });
      speelVanaf(video, bron);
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
        if (it.isIntersecting) {
          if (v.zelfGepauzeerd) return;
          if (!v.getAttribute("src")) {
            var bronnen = null;
            try { bronnen = JSON.parse(v.getAttribute("data-bronnen")); } catch (x) { bronnen = null; }
            if (bronnen && bronnen.length) { speelVanaf(v, filmBron(v, bronnen)); zetKnop(v); }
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
      var vast = formulier.getAttribute("data-pakket");
      if (vast) {
        var pv = velden.filter(function (v) { return v.id === "pakket"; })[0];
        if (!pv) velden.push({ id: "pakket", label: "Pakket", koppeling: "pakket", waarde: vast });
        else if (!pv.waarde) pv.waarde = vast;
      }
      knopVerstuur.disabled = true; knopVerstuur.textContent = "Bezig met versturen…";
      melding.className = "formulier-melding"; melding.textContent = "";
      fetch(formulier.action, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ velden: velden, website: fd.get("website") || "", _t: Date.now() - begin }) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (!r.ok) throw new Error(r.fout || "fout");
          var bedankt = document.createElement("div");
          bedankt.className = "formulier-bedankt"; bedankt.setAttribute("tabindex", "-1");
          bedankt.innerHTML = "<h2>Verstuurd</h2><p></p>";
          bedankt.querySelector("p").textContent = formulier.getAttribute("data-bedankt") || "Bedankt! Je aanvraag is binnen.";
          formulier.replaceWith(bedankt); bedankt.focus();
        })
        .catch(function () {
          knopVerstuur.disabled = false; knopVerstuur.textContent = "Aanvraag versturen";
          melding.className = "formulier-melding fout";
          melding.textContent = "Versturen lukte niet. Probeer het nog eens, of stuur een WhatsApp of mail (rechts op deze pagina).";
        });
    });
  }
})();

/* Je eigen films: kies de kwaliteit die past bij de verbinding en het scherm, en ga een stap omlaag als het hapert. */
(function () {
  var films = document.querySelectorAll(".eigenfilm[data-bronnen]");
  if (!films.length) return;
  var verbinding = navigator.connection || {};
  function startKwaliteit(fig, bronnen) {
    var hoog = Math.round((fig.clientWidth || 800) * (window.devicePixelRatio || 1) * 9 / 16);  // zoveel beeldlijnen zijn nuttig
    var mbps = verbinding.downlink || 0;                                                        // schatting van de browser (Chrome)
    var zuinig = verbinding.saveData || /(^|-)2g$/.test(verbinding.effectiveType || "");
    var kandidaten = bronnen.filter(function (b) { return b.h <= Math.max(hoog, 480) + 120; });
    if (!kandidaten.length) kandidaten = [bronnen[bronnen.length - 1]];
    if (zuinig) return kandidaten[kandidaten.length - 1];
    if (mbps) {
      var past = kandidaten.filter(function (b) { return b.kbps * 1.6 <= mbps * 1000; });
      return past[0] || kandidaten[kandidaten.length - 1];
    }
    // geen schatting (Safari, Firefox): begin met 720p, of 1080p op een groot scherm
    var start = kandidaten.filter(function (b) { return b.h <= (hoog >= 1000 ? 1080 : 720); });
    return start[0] || kandidaten[kandidaten.length - 1];
  }
  Array.prototype.forEach.call(films, function (fig) {
    var bronnen;
    try { bronnen = JSON.parse(fig.getAttribute("data-bronnen")); } catch (e) { return; }
    if (!bronnen || !bronnen.length) return;
    var video = fig.querySelector("video"), knop = fig.querySelector(".film-kwaliteit");
    var sleutel = "dbm-film-kwaliteit", keuze = "auto", haperingen = [], huidig = null, gestart = false;
    try { keuze = sessionStorage.getItem(sleutel) || "auto"; } catch (e) { /* */ }
    function zet(b, behoudTijd) {
      if (!b || (huidig && huidig.h === b.h)) return;
      var t = video.currentTime, speelde = !video.paused;
      huidig = b;
      video.src = b.src;
      if (behoudTijd && t) {
        video.addEventListener("loadedmetadata", function eenmaal() { video.removeEventListener("loadedmetadata", eenmaal); try { video.currentTime = t; } catch (e) { /* */ } }, { once: true });
      }
      if (speelde) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
      if (knop) knop.textContent = (keuze === "auto" ? "Auto · " : "") + b.h + "p";
    }
    function kies() { zet(keuze === "auto" ? startKwaliteit(fig, bronnen) : (bronnen.filter(function (b) { return String(b.h) === keuze; })[0] || bronnen[0]), false); }
    kies();
    if (knop && bronnen.length > 1) {
      knop.hidden = false;
      knop.addEventListener("click", function () {
        var menu = fig.querySelector(".film-keuzes");
        if (menu) { menu.remove(); fig.classList.remove("kies"); return; }
        menu = document.createElement("div"); menu.className = "film-keuzes";
        [{ h: "auto" }].concat(bronnen).forEach(function (b) {
          var k = document.createElement("button"); k.type = "button";
          k.textContent = b.h === "auto" ? "Automatisch" : b.h + "p" + (b.h >= 1080 ? " HD" : "");
          k.setAttribute("aria-pressed", String(String(b.h) === keuze));
          k.addEventListener("click", function () {
            keuze = String(b.h); try { sessionStorage.setItem(sleutel, keuze); } catch (e) { /* */ }
            menu.remove(); fig.classList.remove("kies");
            zet(keuze === "auto" ? startKwaliteit(fig, bronnen) : b, true);
          });
          menu.appendChild(k);
        });
        fig.appendChild(menu); fig.classList.add("kies");
      });
    }
    video.addEventListener("playing", function () { gestart = true; });
    video.addEventListener("seeking", function () { haperingen = []; });
    video.addEventListener("waiting", function () {
      if (!gestart || keuze !== "auto") return;
      var nu = Date.now();
      haperingen = haperingen.filter(function (t) { return nu - t < 20000; }); haperingen.push(nu);
      if (haperingen.length >= 2) {  // twee keer haperen binnen 20 seconden: een kwaliteit lager
        var lager = bronnen.filter(function (b) { return b.h < huidig.h; })[0];
        if (lager) { haperingen = []; zet(lager, true); }
      }
    });
  });
})();

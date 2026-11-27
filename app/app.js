/* DBM op je telefoon. Werkt zonder internet en zonder inloggen:
   - gegevens (tarieven, klanten, overzicht) kies je één keer uit OneDrive › 11 Telefoon;
   - een offerte zet je klaar door hem te delen naar OneDrive › 11 Telefoon › Inbox;
   - DBM Suite op je computer maakt er daarna een concept-offerte van. */
(() => {
  "use strict";
  const P = window.DBMPrijzen;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const euro = P.euro;
  const SLEUTEL = { gegevens: "dbm.gegevens", concept: "dbm.concept", klaar: "dbm.klaargezet" };
  const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

  const lees = (k, standaard) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : standaard; } catch { return standaard; } };
  const bewaar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast("Opslaan op deze telefoon lukte niet (geheugen vol?).", true); return false; } };

  let gegevens = lees(SLEUTEL.gegevens, null);
  let concept = lees(SLEUTEL.concept, null) || leegConcept();
  let tab = gegevens ? "offerte" : "gegevens";

  function leegConcept() {
    return { id: nieuwId(), klant: { naam: "", contactpersoon: "", email: "", telefoon: "", adres: "", id: null }, onderwerp: "",
      datum_opdracht: "", starttijd: "", eindtijd: "", locatie: "", km: "", reisminuten: "", pakketten: [], regels: [],
      handmatig: false, aanbod_tekst: "", aanbod_handmatig: false, notities: "" };
  }
  function nieuwId() {
    return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  }
  function toast(tekst, fout = false) {
    const el = document.createElement("div");
    el.className = "toast" + (fout ? " fout" : ""); el.textContent = tekst;
    $("#toasts").append(el); setTimeout(() => el.remove(), fout ? 6000 : 3500);
  }
  function datumNL(iso) {
    if (!iso) return "";
    const [j, m, d] = iso.slice(0, 10).split("-").map(Number);
    return m ? `${d} ${MAANDEN[m - 1]}${j !== new Date().getFullYear() ? " " + j : ""}` : iso;
  }
  function naarCenten(tekst) {
    let t = String(tekst ?? "").replace(/€|eur(o)?/gi, "").replace(/\s/g, "");
    if (!t || t === "-") return 0;
    if (t.endsWith(",-")) t = t.slice(0, -2);
    if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
    else if (t.includes(",")) t = t.replace(",", ".");
    const n = Number(t);
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
  }
  const bedragTekst = (c) => euro(c).replace("€ ", "");

  /* ---------- navigatie ---------- */
  function toon(naar) {
    tab = naar;
    $$(".tabs button").forEach((b) => b.classList.toggle("actief", b.dataset.tab === tab));
    $("#titel").textContent = { offerte: "Offerte", overzicht: "Overzicht", klaargezet: "Klaargezet", gegevens: "Gegevens" }[tab];
    $("#nieuw").hidden = tab !== "offerte";
    $("#bedrijf").textContent = gegevens?.bedrijf?.naam || "De Bruins Media";
    ({ offerte: toonOfferte, overzicht: toonOverzicht, klaargezet: toonKlaargezet, gegevens: toonGegevens })[tab]();
    window.scrollTo(0, 0);
  }
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => toon(b.dataset.tab)));
  $("#nieuw").addEventListener("click", () => {
    if (heeftInhoud(concept) && !confirm("Een nieuwe offerte beginnen? Wat je nu hebt ingevuld, verdwijnt (tenzij je het al hebt klaargezet).")) return;
    concept = leegConcept(); bewaar(SLEUTEL.concept, concept); toonOfferte();
  });
  const heeftInhoud = (c) => !!(c.klant.naam || c.onderwerp || c.pakketten.length || c.regels.some((r) => r.prijs_cent));

  /* ---------- offerte ---------- */
  function rekenOpnieuw() {
    if (!gegevens) return;
    const r = P.bereken(concept.pakketten, gegevens.tarieven, concept.starttijd, concept.eindtijd, concept.km, concept.reisminuten, gegevens.pakketteksten);
    concept.regels = r.regels.map((x) => ({ omschrijving: x.omschrijving, aantal: 1, prijs_cent: x.prijs_cent, uitleg: x.uitleg }));
    if (!concept.aanbod_handmatig) concept.aanbod_tekst = r.aanbod;
    concept.waarschuwingen = r.waarschuwingen;
    concept.uren = r.uren;
  }
  function totalen() {
    const sub = concept.regels.reduce((t, r) => t + Math.round((r.prijs_cent || 0) * (Number(r.aantal) || 1)), 0);
    if (gegevens?.regime === "BTW") {
      const btw = Math.round(sub * (gegevens.standaard_tarief || 21) / 100);
      return { sub, btw, totaal: sub + btw, regime: "BTW" };
    }
    return { sub, btw: 0, totaal: sub, regime: "KOR" };
  }
  function klantBij(naam) {
    const n = (naam || "").trim().toLowerCase();
    return n ? (gegevens?.klanten || []).find((k) => k.naam.trim().toLowerCase() === n) : null;
  }

  function toonOfferte() {
    if (!gegevens) return toonGeenGegevens();
    const c = concept, k = c.klant, bekend = k.id ? (gegevens.klanten || []).find((x) => x.id === k.id) : null;
    $("#scherm").innerHTML = `
      <div class="kaart"><h2>Klant</h2>
        <label class="veld"><span>Naam (organisatie of persoon)</span>
          <input id="k-naam" list="klantenlijst" value="${esc(k.naam)}" autocomplete="off" placeholder="Typ om te zoeken of een nieuwe naam"></label>
        <datalist id="klantenlijst">${(gegevens.klanten || []).map((x) => `<option value="${esc(x.naam)}">`).join("")}</datalist>
        <div id="k-info">${klantInfoHtml(bekend)}</div>
        <div id="k-nieuw"${bekend ? " hidden" : ""}>
          <div class="rij"><label class="veld"><span>Contactpersoon</span><input id="k-contactpersoon" value="${esc(k.contactpersoon)}" autocomplete="off"></label>
            <label class="veld"><span>Telefoon</span><input id="k-telefoon" type="tel" value="${esc(k.telefoon)}" autocomplete="off"></label></div>
          <label class="veld"><span>E-mail</span><input id="k-email" type="email" value="${esc(k.email)}" autocomplete="off" inputmode="email"></label>
          <label class="veld"><span>Adres (mag later)</span><textarea id="k-adres" rows="2">${esc(k.adres)}</textarea></label>
        </div>
      </div>
      <div class="kaart"><h2>Opdracht</h2>
        <label class="veld"><span>Betreft</span><input id="onderwerp" value="${esc(c.onderwerp)}" placeholder="bijv. Lustrumgala"></label>
        <div class="rij3"><label class="veld"><span>Datum</span><input id="datum_opdracht" type="date" value="${esc(c.datum_opdracht)}"></label>
          <label class="veld"><span>Begin</span><input id="starttijd" type="time" value="${esc(c.starttijd)}"></label>
          <label class="veld"><span>Einde</span><input id="eindtijd" type="time" value="${esc(c.eindtijd)}"></label></div>
        <label class="veld"><span>Locatie</span><input id="locatie" value="${esc(c.locatie)}"></label>
        <div class="rij"><label class="veld"><span>Km enkele reis</span><input id="km" inputmode="decimal" value="${esc(c.km)}"></label>
          <label class="veld"><span>Reistijd (min, enkele reis)</span><input id="reisminuten" inputmode="numeric" value="${esc(c.reisminuten)}"></label></div>
      </div>
      <div class="kaart"><h2>Pakketten</h2>
        <div class="chips">${(gegevens.pakketten || P.PAKKETTEN).map((p) => `<button type="button" class="chip${c.pakketten.includes(p) ? " aan" : ""}" data-pakket="${esc(p)}">${esc(p)}</button>`).join("")}</div>
      </div>
      <div class="kaart"><h2>Prijs</h2><div id="regels"></div></div>
      <div class="kaart"><details><summary>Tekst "Het aanbod" en notitie</summary>
        <label class="veld met-ruimte"><span>Het aanbod (komt op de offerte)</span><textarea id="aanbod_tekst" rows="5">${esc(c.aanbod_tekst)}</textarea></label>
        <label class="veld"><span>Notitie voor jezelf</span><textarea id="notities" rows="2">${esc(c.notities)}</textarea></label></details></div>
      <div class="knoppen">
        <button type="button" class="knop" id="laat-zien">Laat zien aan klant</button>
        <button type="button" class="knop primair" id="klaarzetten">Klaarzetten voor de computer</button>
        <p class="hint">Delen › <strong>OneDrive</strong> › map <code>11 Telefoon</code> › <code>Inbox</code> › Uploaden. DBM Suite maakt er een
          concept-offerte van zodra hij op je computer draait. Het offertenummer komt pas daar.</p>
      </div>`;
    tekenRegels();

    const opslaan = () => bewaar(SLEUTEL.concept, concept);
    $("#k-naam").addEventListener("input", (e) => {
      k.naam = e.target.value;
      const gevonden = klantBij(k.naam);
      k.id = gevonden ? gevonden.id : null;
      $("#k-info").innerHTML = klantInfoHtml(gevonden);
      $("#k-nieuw").hidden = !!gevonden;
      opslaan();
    });
    ["contactpersoon", "telefoon", "email", "adres"].forEach((v) => $(`#k-${v}`).addEventListener("input", (e) => { k[v] = e.target.value; opslaan(); }));
    ["onderwerp", "locatie", "notities"].forEach((v) => $(`#${v}`).addEventListener("input", (e) => { c[v] = e.target.value; opslaan(); }));
    $("#aanbod_tekst").addEventListener("input", (e) => { c.aanbod_tekst = e.target.value; c.aanbod_handmatig = true; opslaan(); });
    ["datum_opdracht", "starttijd", "eindtijd", "km", "reisminuten"].forEach((v) => $(`#${v}`).addEventListener("input", (e) => {
      c[v] = e.target.value;
      if (v !== "datum_opdracht" && !c.handmatig) { rekenOpnieuw(); tekenRegels(); }
      opslaan();
    }));
    $$("[data-pakket]").forEach((b) => b.addEventListener("click", () => {
      const p = b.dataset.pakket;
      c.pakketten = c.pakketten.includes(p) ? c.pakketten.filter((x) => x !== p) : [...c.pakketten, p];
      b.classList.toggle("aan");
      if (c.handmatig && !confirm("Je hebt prijzen aangepast. Opnieuw berekenen met je tarieven? (Annuleren: alleen het pakket wijzigen.)")) { opslaan(); return; }
      c.handmatig = false; rekenOpnieuw(); tekenRegels(); opslaan();
    }));
    $("#laat-zien").addEventListener("click", laatZien);
    $("#klaarzetten").addEventListener("click", klaarzetten);
  }

  function klantInfoHtml(k) {
    if (!k) return "";
    const regels = [k.contactpersoon && `t.a.v. ${esc(k.contactpersoon)}`, [k.email, k.telefoon].filter(Boolean).map(esc).join(" · ")].filter(Boolean);
    return `<div class="klantinfo">✓ Bestaande klant${regels.length ? "<br>" + regels.join("<br>") : ""}</div>`;
  }

  function tekenRegels() {
    const c = concept, t = totalen();
    $("#regels").innerHTML = (c.regels.length ? `<div class="regels">${c.regels.map((r, i) => `
      <div class="regel"><div class="oms">${r.eigen ? `<input data-oms="${i}" value="${esc(r.omschrijving)}" placeholder="Omschrijving">` : esc(r.omschrijving)}
        ${r.uitleg ? `<small>${esc(r.uitleg)}</small>` : ""}</div>
        <input class="prijs" data-prijs="${i}" inputmode="decimal" value="${esc(bedragTekst(r.prijs_cent))}">
        <button type="button" class="weg" data-weg="${i}" aria-label="Regel weghalen">×</button></div>`).join("")}</div>`
      : `<p class="hint">Kies een pakket en vul begin- en eindtijd in.</p>`)
      + `<button type="button" class="knop klein met-ruimte" id="regel-erbij">+ Regel</button>
      ${c.handmatig ? `<button type="button" class="knop klein met-ruimte naast" id="herbereken">Opnieuw berekenen</button>` : ""}
      ${(c.waarschuwingen || []).map((w) => `<p class="waarschuwing">${esc(w)}</p>`).join("")}
      ${t.regime === "BTW" ? `<div class="totaal-sub met-ruimte"><span>Subtotaal</span><span>${euro(t.sub)}</span></div>
        <div class="totaal-sub"><span>Btw ${esc(gegevens.standaard_tarief)}%</span><span>${euro(t.btw)}</span></div>` : ""}
      <div class="totaal"><span>${t.regime === "BTW" ? "Totaal incl. btw" : "Totaal (geen btw, KOR)"}</span><strong>${euro(t.totaal)}</strong></div>`;
    $$("[data-prijs]").forEach((el) => el.addEventListener("change", (e) => {
      const centen = naarCenten(e.target.value);
      if (Number.isNaN(centen)) { toast("Dat is geen bedrag.", true); e.target.value = bedragTekst(c.regels[+el.dataset.prijs].prijs_cent); return; }
      c.regels[+el.dataset.prijs].prijs_cent = centen; c.handmatig = true; bewaar(SLEUTEL.concept, c); tekenRegels();
    }));
    $$("[data-oms]").forEach((el) => el.addEventListener("input", (e) => { c.regels[+el.dataset.oms].omschrijving = e.target.value; bewaar(SLEUTEL.concept, c); }));
    $$("[data-weg]").forEach((el) => el.addEventListener("click", () => { c.regels.splice(+el.dataset.weg, 1); c.handmatig = true; bewaar(SLEUTEL.concept, c); tekenRegels(); }));
    $("#regel-erbij").addEventListener("click", () => { c.regels.push({ omschrijving: "", aantal: 1, prijs_cent: 0, eigen: true }); c.handmatig = true; bewaar(SLEUTEL.concept, c); tekenRegels();
      $$("[data-oms]").pop()?.focus(); });
    $("#herbereken")?.addEventListener("click", () => { c.handmatig = false; rekenOpnieuw(); bewaar(SLEUTEL.concept, c); tekenRegels(); });
  }

  function laatZien() {
    const c = concept, t = totalen();
    const el = document.createElement("div");
    el.className = "klant-scherm";
    el.innerHTML = `<h1>${esc(gegevens.bedrijf.naam)}</h1><h2>Prijsindicatie</h2>
      <div class="sub">${esc(c.klant.naam || "")}${c.onderwerp ? ` · ${esc(c.onderwerp)}` : ""}${c.datum_opdracht ? ` · ${esc(datumNL(c.datum_opdracht))}` : ""}
        ${c.starttijd && c.eindtijd ? ` · ${esc(c.starttijd)}–${esc(c.eindtijd)}` : ""}</div>
      ${c.regels.filter((r) => r.omschrijving || r.prijs_cent).map((r) => `<div class="r"><span>${esc(r.omschrijving)}</span><span>${euro(Math.round(r.prijs_cent * (Number(r.aantal) || 1)))}</span></div>`).join("")}
      ${t.regime === "BTW" ? `<div class="r"><span>Btw ${esc(gegevens.standaard_tarief)}%</span><span>${euro(t.btw)}</span></div>` : ""}
      <div class="tot"><span>Totaal</span><span>${euro(t.totaal)}</span></div>
      <p class="voorbehoud">${t.regime === "BTW" ? "Inclusief btw. " : "Er wordt geen btw berekend (kleineondernemersregeling). "}
        Dit is een prijsindicatie, onder voorbehoud van bevestiging door ${esc(gegevens.bedrijf.naam)}. Je ontvangt de officiële offerte per e-mail.</p>
      <button type="button" class="knop">Terug</button>`;
    el.querySelector("button").addEventListener("click", () => el.remove());
    document.body.append(el);
  }

  async function klaarzetten() {
    const c = concept;
    if (!c.klant.naam.trim()) { toast("Vul eerst de naam van de klant in.", true); $("#k-naam").focus(); return; }
    if (!c.regels.some((r) => r.omschrijving || r.prijs_cent)) { toast("Er staan nog geen regels in.", true); return; }
    if (c.klant.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.klant.email.trim())) { toast("Het e-mailadres klopt niet.", true); return; }
    const t = totalen();
    const data = {
      soort: "dbm-offerte", versie: 1, id: c.id, gemaakt: new Date().toISOString(),
      klant: { id: c.klant.id, naam: c.klant.naam.trim(), contactpersoon: c.klant.contactpersoon, email: c.klant.email.trim(), telefoon: c.klant.telefoon, adres: c.klant.adres },
      onderwerp: c.onderwerp, locatie: c.locatie, datum_opdracht: c.datum_opdracht, starttijd: c.starttijd, eindtijd: c.eindtijd,
      km: c.km, reisminuten: c.reisminuten, pakketten: c.pakketten, aanbod_tekst: c.aanbod_tekst, notities: c.notities,
      regels: c.regels.filter((r) => r.omschrijving || r.prijs_cent).map((r) => ({ omschrijving: r.omschrijving, aantal: Number(r.aantal) || 1, prijs_cent: r.prijs_cent })),
      totaal_cent: t.totaal,
    };
    const veilig = (s) => s.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
    const naam = `Offerte ${c.datum_opdracht || new Date().toISOString().slice(0, 10)} ${veilig(c.klant.naam)} ${c.id.slice(0, 6)}.txt`;
    const bestand = new File([JSON.stringify(data, null, 1)], naam, { type: "text/plain" });
    const lijst = lees(SLEUTEL.klaar, []);
    const bewaarKlaar = (status) => {
      const rest = lijst.filter((x) => x.data.id !== c.id);
      bewaar(SLEUTEL.klaar, [{ data, status, wanneer: new Date().toISOString(), concept: c }, ...rest].slice(0, 50));
    };
    if (navigator.canShare && navigator.canShare({ files: [bestand] })) {
      try {
        await navigator.share({ files: [bestand], title: naam });
        bewaarKlaar("gedeeld");
        toast("Klaargezet. Staat hij in OneDrive › 11 Telefoon › Inbox? Dan ben je klaar.");
        concept = leegConcept(); bewaar(SLEUTEL.concept, concept); toon("klaargezet");
      } catch (e) {
        if (e.name !== "AbortError") toast(`Delen lukte niet: ${e.message}`, true);
      }
      return;
    }
    // Geen deelknop (bijvoorbeeld op een computer): downloaden en zelf in de Inbox zetten
    const a = document.createElement("a");
    a.href = URL.createObjectURL(bestand); a.download = naam; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    bewaarKlaar("gedownload");
    toast("Gedownload. Zet het bestand in OneDrive › 11 Telefoon › Inbox.");
  }

  /* ---------- overzicht ---------- */
  function contactLinks(x) {
    const l = [];
    if (x.telefoon) {
      l.push(`<a href="tel:${esc(x.telefoon.replace(/\s/g, ""))}">Bellen</a>`);
      let n = x.telefoon.replace(/[^\d+]/g, "");
      if (n.startsWith("06")) n = "31" + n.slice(1);
      n = n.replace(/^\+/, "").replace(/^00/, "");
      if (n.length >= 9) l.push(`<a href="https://wa.me/${esc(n)}">WhatsApp</a>`);
    }
    if (x.email) l.push(`<a href="mailto:${esc(x.email)}">Mail</a>`);
    return l.length ? `<div class="acties">${l.join("")}</div>` : "";
  }
  function toonOverzicht() {
    if (!gegevens) return toonGeenGegevens();
    const o = gegevens.overzicht, kor = o.kor;
    const pct = kor.grens_cent ? Math.min(100, Math.round(kor.omzet_cent / kor.grens_cent * 100)) : 0;
    $("#scherm").innerHTML = `
      <p class="hint stand">Stand van ${esc(datumNL(gegevens.gemaakt))} om ${esc((gegevens.gemaakt || "").slice(11, 16))}.
        Nieuwer nodig? Tab <em>Gegevens</em> › opnieuw laden.</p>
      <div class="tegels"><div class="tegel"><small>Omzet ${esc(o.jaar)}</small><strong>${euro(o.omzet_cent)}</strong></div>
        <div class="tegel"><small>Nog te ontvangen</small><strong>${euro(o.open_cent)}</strong></div></div>
      <div class="kaart"><h2>KOR-teller ${esc(o.jaar)}</h2>
        <div class="meter${kor.overschreden ? " rood" : kor.bijna ? " let" : ""}"><div data-pct="${pct}"></div></div>
        <div class="onder">${euro(kor.omzet_cent)} van ${euro(kor.grens_cent)} ·
          ${kor.overschreden ? "grens overschreden" : `nog ${euro(kor.ruimte_cent)}`}</div></div>
      <div class="kaart"><h2>Komende opdrachten</h2>${o.komend.length ? o.komend.map((x) => `<div class="item">
          <div class="boven"><strong>${esc(datumNL(x.datum))}${x.starttijd ? ` · ${esc(x.starttijd)}${x.eindtijd ? `–${esc(x.eindtijd)}` : ""}` : ""}</strong>
            <span class="label${x.status === "geaccepteerd" || x.soort === "factuur" ? " ok" : ""}">${esc({ geaccepteerd: "akkoord", verstuurd: "offerte verstuurd", concept: "concept", open: "gefactureerd", betaald: "betaald" }[x.status] || x.status)}</span></div>
          <div>${esc(x.klant || "")}</div><div class="onder">${[x.onderwerp, x.locatie].filter(Boolean).map(esc).join(" · ")}</div>${contactLinks(x)}</div>`).join("")
        : `<p class="hint">Geen opdrachten gepland.</p>`}</div>
      <div class="kaart"><h2>Open facturen (${o.open_facturen.length})</h2>${o.open_facturen.length ? o.open_facturen.map((x) => `<div class="item">
          <div class="boven"><strong>${esc(x.klant || "")}</strong><strong>${euro(x.bedrag_cent)}</strong></div>
          <div class="onder">${esc(x.nummer)} · vervalt ${esc(datumNL(x.vervaldatum))} ${x.verlopen ? '<span class="label let">verlopen</span>' : ""}</div>${contactLinks(x)}</div>`).join("")
        : `<p class="hint">Alles is betaald.</p>`}</div>
      <div class="kaart"><h2>Offertes zonder antwoord</h2>${o.open_offertes.length ? o.open_offertes.map((x) => `<div class="item">
          <div class="boven"><strong>${esc(x.klant || "")}</strong><span>${euro(x.bedrag_cent)}</span></div>
          <div class="onder">${esc(x.nummer)}${x.onderwerp ? ` · ${esc(x.onderwerp)}` : ""}${x.datum_opdracht ? ` · ${esc(datumNL(x.datum_opdracht))}` : ""}</div>${contactLinks(x)}</div>`).join("")
        : `<p class="hint">Geen.</p>`}</div>`;
    $$("[data-pct]").forEach((el) => { el.style.width = `${el.dataset.pct}%`; });  // via CSSOM: mag binnen de CSP
  }

  /* ---------- klaargezet ---------- */
  function toonKlaargezet() {
    const lijst = lees(SLEUTEL.klaar, []);
    $("#scherm").innerHTML = lijst.length ? `<div class="kaart"><h2>Klaargezet voor de computer</h2>${lijst.map((x, i) => `<div class="item">
        <div class="boven"><strong>${esc(x.data.klant.naam)}</strong><span>${euro(x.data.totaal_cent || 0)}</span></div>
        <div class="onder">${esc(x.data.onderwerp || "")}${x.data.datum_opdracht ? ` · ${esc(datumNL(x.data.datum_opdracht))}` : ""} ·
          ${x.status === "gedeeld" ? "gedeeld" : "gedownload"} op ${esc(datumNL(x.wanneer))}</div>
        <div class="acties"><a href="#" data-open="${i}">Openen</a><a href="#" data-weg="${i}">Uit deze lijst</a></div></div>`).join("")}</div>
      <p class="hint">Nog niet als concept op je computer? Kijk of het bestand in OneDrive › 11 Telefoon › Inbox staat en start DBM Suite.</p>`
      : `<div class="leeg">Nog niets klaargezet.</div>`;
    $$("[data-open]").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      if (heeftInhoud(concept) && !confirm("Je huidige offerte vervangen door deze?")) return;
      concept = { ...lijst[+a.dataset.open].concept }; bewaar(SLEUTEL.concept, concept); toon("offerte");
      toast("Geopend. Opnieuw klaarzetten vervangt het concept op je computer niet: het wordt een tweede concept.");
    }));
    $$("[data-weg]").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault(); lijst.splice(+a.dataset.weg, 1); bewaar(SLEUTEL.klaar, lijst); toonKlaargezet();
    }));
  }

  /* ---------- gegevens ---------- */
  function toonGeenGegevens() {
    $("#scherm").innerHTML = `<div class="kaart"><h2>Eerst koppelen</h2><p>Laad één keer je gegevens uit OneDrive. Daarna werkt de app ook zonder internet.</p>
      <button type="button" class="knop primair" id="naar-gegevens">Gegevens laden</button></div>`;
    $("#naar-gegevens").addEventListener("click", () => toon("gegevens"));
  }
  function toonGegevens() {
    const g = gegevens;
    $("#scherm").innerHTML = `
      <div class="kaart"><h2>Gegevens uit OneDrive</h2>
        ${g ? `<p>Geladen: stand van <strong>${esc(datumNL(g.gemaakt))} ${esc((g.gemaakt || "").slice(11, 16))}</strong> ·
          ${g.klanten.length} klanten · ${g.regime === "BTW" ? "btw-plichtig" : "KOR (geen btw)"}</p>` : `<p>Nog niets geladen.</p>`}
        <label class="knop primair" for="bestand">${g ? "Opnieuw laden" : "Gegevens laden"}</label>
        <input type="file" id="bestand" accept=".json,application/json,text/plain" hidden>
        <ol class="stappen met-ruimte">
          <li>Tik op <em>${g ? "Opnieuw laden" : "Gegevens laden"}</em>.</li>
          <li>Kies links in het menu <strong>OneDrive</strong> (staat het er niet? Tik op ☰ of <em>Bladeren</em>).</li>
          <li>Open <code>11 Telefoon</code> en kies <code>DBM-gegevens-voor-telefoon.json</code>.</li></ol>
        <p class="hint">DBM Suite op je computer werkt dat bestand bij zolang hij draait. Laad het opnieuw als je nieuwe klanten of tarieven wilt zien.</p></div>
      <div class="kaart"><h2>Offertes klaarzetten</h2><ol class="stappen">
          <li>Tik bij de offerte op <em>Klaarzetten voor de computer</em> en kies <strong>OneDrive</strong>.</li>
          <li>Ga naar <code>11 Telefoon</code> › <code>Inbox</code> en tik op <em>Uploaden</em> (of het vinkje).</li>
          <li>Klaar. Start je DBM Suite, dan staat hij bij Offertes als concept.</li></ol>
        <p class="hint">Tip: zet in de OneDrive-app de map <code>11 Telefoon</code> bij je favorieten, dan vind je hem sneller.</p></div>
      ${g ? `<div class="kaart"><h2>Deze telefoon</h2><p class="hint geen-ruimte">De gegevens staan alleen op deze telefoon, in deze app. Kwijt of verkocht?
        Wis ze dan eerst.</p><button type="button" class="knop" id="wis">Gegevens van deze telefoon wissen</button></div>` : ""}`;
    $("#bestand").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (data.soort !== "dbm-telefoon" || !data.tarieven || !Array.isArray(data.klanten)) throw new Error("Dit is niet het gegevensbestand van DBM Suite.");
        gegevens = data;
        if (bewaar(SLEUTEL.gegevens, gegevens)) toast(`Geladen: ${data.klanten.length} klanten, stand van ${datumNL(data.gemaakt)}.`);
        if (concept.handmatig === false && concept.pakketten.length) rekenOpnieuw();
        toon("gegevens");
      } catch (fout) { toast(fout.message.includes("JSON") ? "Dit bestand kan de app niet lezen." : fout.message, true); }
    });
    $("#wis")?.addEventListener("click", () => {
      if (!confirm("Alle gegevens, de klaargezette lijst en je huidige offerte van deze telefoon wissen?")) return;
      Object.values(SLEUTEL).forEach((k) => localStorage.removeItem(k));
      gegevens = null; concept = leegConcept(); toon("gegevens");
    });
  }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  toon(tab);
})();

/* DBM Suite: offertes en facturen via je eigen privé-repository op GitHub (sinds 4.0).
   Werkt ook als je computer uit staat. Dezelfde regels als op je computer (dbm/database.py, dbm/btw.py, dbm/mail.py):
   afronden half naar boven per tarief, nummer van de teller (nummers.json), en elke wijziging is één commit die alleen
   doorgaat als er intussen niets anders is geschreven. Zo kan een nummer nooit twee keer worden uitgegeven. */
(function (wereld) {
  "use strict";
  const API = () => wereld.DBM_GITHUB_API || "https://api.github.com";
  const P = wereld.DBMPrijzen;
  class Botsing extends Error {}

  // -- hulpjes ------------------------------------------------------------------------------------------------------
  function bytesNaarB64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64NaarBytes(b64) {
    const s = atob(String(b64 || "").replace(/\s/g, ""));
    const uit = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) uit[i] = s.charCodeAt(i);
    return uit;
  }
  function gesorteerd(x) {
    if (Array.isArray(x)) return x.map(gesorteerd);
    if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, gesorteerd(x[k])]));
    return x;
  }
  const dump = (obj) => JSON.stringify(gesorteerd(obj), null, 1) + "\n";
  const twee = (n) => String(n).padStart(2, "0");
  function nu() { const d = new Date(); return `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())} ${twee(d.getHours())}:${twee(d.getMinutes())}:${twee(d.getSeconds())}`; }
  function vandaag() { return nu().slice(0, 10); }
  function plusDagen(iso, dagen) { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + dagen); return `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())}`; }
  function nieuweUuid() {
    if (wereld.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  // exacte breuk van een decimaal getal, en delen met afronden half naar boven (Decimal ROUND_HALF_UP)
  function breuk(w) {
    let t = String(w ?? "0").trim().replace(",", ".");
    if (!/^[-+]?\d*(\.\d*)?(e[-+]?\d+)?$/i.test(t) || !/\d/.test(t)) t = "0";
    if (/e/i.test(t)) t = Number(t).toFixed(10);
    const neg = t.startsWith("-"); t = t.replace(/^[-+]/, "");
    const [heel, frac = ""] = t.split(".");
    return { n: BigInt((heel || "0") + frac) * (neg ? -1n : 1n), d: 10n ** BigInt(frac.length) };
  }
  function deelRond(a, b) {
    if (b < 0n) { a = -a; b = -b; }
    const neg = a < 0n, abs = neg ? -a : a, q = (2n * abs + b) / (2n * b);
    return neg ? -q : q;
  }
  // centen * teller / noemer, netjes afgerond (dbm/geld.py: deel)
  function deel(centen, teller, noemer = 1) {
    const t = breuk(teller), n = breuk(noemer);
    return Number(deelRond(BigInt(Math.round(centen)) * t.n * n.d, t.d * n.n));
  }
  // dbm/btw.py: bereken
  function bereken(regels, regime, incl) {
    const uit = { subtotaal_excl: 0, btw_totaal: 0, totaal_incl: 0 };
    if (regime === "KOR") {
      uit.subtotaal_excl = uit.totaal_incl = regels.reduce((t, r) => t + deel(r.prijs_cent, r.aantal ?? 1), 0);
      return uit;
    }
    const groepen = new Map();
    for (const r of regels) {
      const tarief = r.btw_tarief == null ? "21" : String(r.btw_tarief);
      groepen.set(tarief, (groepen.get(tarief) || 0) + deel(r.prijs_cent, r.aantal ?? 1));
    }
    for (const [tarief, bedrag] of groepen) {
      let btw, grondslag;
      if (incl) { const t = breuk(tarief); btw = Number(deelRond(BigInt(bedrag) * t.n, 100n * t.d + t.n)); grondslag = bedrag - btw; }
      else { grondslag = bedrag; btw = deel(bedrag, tarief, 100); }
      uit.subtotaal_excl += grondslag; uit.btw_totaal += btw;
    }
    uit.totaal_incl = uit.subtotaal_excl + uit.btw_totaal;
    return uit;
  }
  function regimeOp(perioden, datum) {
    const geldig = (perioden || []).filter((p) => p.vanaf <= datum).sort((a, b) => (a.vanaf < b.vanaf ? -1 : 1));
    return geldig.length ? geldig[geldig.length - 1] : { regime: "BTW", standaard_tarief: 21 };
  }
  const normaliseer = (naam) => String(naam || "").replace(/^t\.?a\.?v\.?\s*/i, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function zoekKlant(klanten, naam, email) {
    const eerste = String(email || "").split(";")[0].trim().toLowerCase();
    if (eerste) {
      const k = klanten.find((x) => String(x.email || "").split(";").map((a) => a.trim().toLowerCase()).includes(eerste));
      if (k) return k;
    }
    const s = normaliseer(naam);
    return s ? klanten.find((x) => normaliseer(x.naam) === s) || null : null;
  }
  const veiligNummer = (nummer) => String(nummer || "").replace(/[^A-Za-z0-9._-]/g, "_");
  function boekjaar(x) {
    if (x.boekjaar) return Number(x.boekjaar);
    if (x.datum && /^\d{4}/.test(x.datum)) return Number(x.datum.slice(0, 4));
    const m = /(20\d\d)/.exec(x.nummer || "");
    return m ? Number(m[1]) : null;
  }
  // dbm/mail.py
  function datumKort(iso) { if (!iso) return ""; const [j, m, d] = String(iso).slice(0, 10).split("-"); return `${Number(d)}-${Number(m)}-${j}`; }
  function waardenVoor(doc, klant, bedrijf, inst) {
    klant = klant || {}; bedrijf = bedrijf || {};
    const contact = String(klant.contactpersoon || "").trim();
    const aanhef = contact ? contact.split(/\s+/)[0] : String(klant.naam || "").trim() || "heer/mevrouw";
    const iban = String(bedrijf.iban || "").replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
    let termijn = Number(inst.betaaltermijn_dagen || 14);
    if (doc.datum && doc.vervaldatum) { const n = Math.round((new Date(doc.vervaldatum) - new Date(doc.datum)) / 86400000); if (n > 0) termijn = n; }
    return {
      aanhef, klant: klant.naam || "", contactpersoon: contact, nummer: doc.nummer || "", onderwerp: doc.onderwerp || "",
      bedrag: P.euro(doc.totaal_cent || 0), datum: datumKort(doc.datum), vervaldatum: datumKort(doc.vervaldatum),
      datum_opdracht: datumKort(doc.datum_opdracht), betaaltermijn: termijn, locatie: doc.locatie || "", iban,
      tenaamstelling: inst.rekening_tenaamstelling || bedrijf.eigenaar || "", bedrijfsnaam: bedrijf.bedrijfsnaam || "",
      eigenaar: bedrijf.eigenaar || "", telefoon: bedrijf.telefoon || "", website: bedrijf.website || "", email: bedrijf.email || "",
      origineel: "",
    };
  }
  function vulIn(sjabloon, w) {
    let s = String(sjabloon || "");
    if ("onderwerp" in w && !String(w.onderwerp).trim()) {
      s = s.replace(/[ \t]*[:\-–][ \t]*\{onderwerp\}/g, "").replace(/[ \t]+(voor|over|van|betreft)[ \t]+\{onderwerp\}/g, "");
    }
    return s.replace(/\{([a-z_]+)\}/g, (m, k) => (k in w ? String(w[k]) : m)).replace(/[ \t]*·[ \t]*$/gm, "").replace(/^[ \t]*·[ \t]*/gm, "");
  }
  function overzichtRegel(d, klantnaam) {
    const totaal = d.totaal_cent != null ? d.totaal_cent
      : (d.regels || []).reduce((t, r) => t + deel(r.prijs_cent || 0, r.aantal ?? 1), 0);
    return { uuid: d.uuid, soort: d.soort, nummer: d.nummer || null, status: d.status, datum: d.datum || null, boekjaar: d.boekjaar || null,
      klant: d.klant || null, klantnaam: klantnaam || "", onderwerp: d.onderwerp || "", totaal_cent: totaal,
      subtotaal_cent: d.subtotaal_cent ?? null, betaald_op: d.betaald_op || null, pdf: d.pdf || null, offerte: d.offerte || null,
      credit_van: d.credit_van || null, bron: d.bron || null, gewijzigd: d.gewijzigd || d.aangemaakt || null };
  }
  function uitleg(code, bericht) {
    if (code === 401) return "GitHub accepteert de sleutel niet meer (verlopen?). Maak op je computer een nieuwe (Instellingen › Offertes en facturen online) en open de app daarna even terwijl je computer aan staat.";
    if (code === 403) return /rate limit/i.test(bericht || "") ? "GitHub vraagt even te wachten. Probeer het over een paar minuten opnieuw." : "De sleutel mag dit niet (Contents: Read and write nodig).";
    if (code === 404) return "De repository op GitHub is niet gevonden.";
    return `GitHub gaf een fout (${code})${bericht ? `: ${bericht}` : ""}.`;
  }

  // -- de verbinding ------------------------------------------------------------------------------------------------
  function maak(cfg) {
    const basis = `/repos/${encodeURIComponent(cfg.eigenaar)}/${encodeURIComponent(cfg.repo)}`;
    const tak = cfg.tak || "main";
    const blobs = new Map();
    let stand = null, standTijd = 0;

    async function vraag(methode, pad, body) {
      let r;
      try {
        r = await fetch(API() + basis + pad, { method: methode, cache: "no-store",
          headers: { Authorization: `Bearer ${cfg.sleutel}`, Accept: "application/vnd.github+json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
          body: body !== undefined ? JSON.stringify(body) : undefined });
      } catch { throw new Error("Geen verbinding met GitHub. Heb je internet?"); }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (methode === "PATCH" && (r.status === 409 || (r.status === 422 && /fast.?forward/i.test(d.message || "")))) throw new Botsing("botsing");
        throw new Error(uitleg(r.status, d.message));
      }
      return d;
    }
    async function lees(st, pad) {
      const sha = st.boom.get(pad);
      if (!sha) return null;
      if (!blobs.has(sha)) blobs.set(sha, b64NaarBytes((await vraag("GET", `/git/blobs/${sha}`)).content));
      return blobs.get(sha);
    }
    async function json(st, pad, standaard) {
      const b = await lees(st, pad);
      if (!b) return standaard;
      try { return JSON.parse(new TextDecoder().decode(b)); } catch { return standaard; }
    }
    async function laad(vers = false) {
      if (!vers && stand && Date.now() - standTijd < 15000) return stand;
      const kop = (await vraag("GET", `/git/ref/heads/${tak}`)).object.sha;
      if (stand && stand.kop === kop) { standTijd = Date.now(); return stand; }
      const c = await vraag("GET", `/git/commits/${kop}`);
      const t = await vraag("GET", `/git/trees/${c.tree.sha}?recursive=1`);
      const st = { kop, boomSha: c.tree.sha, boom: new Map(t.tree.filter((x) => x.type === "blob").map((x) => [x.path, x.sha])) };
      [st.inst, st.klanten, st.overzicht, st.nummers] = await Promise.all([json(st, "instellingen.json", {}), json(st, "klanten.json", []),
        json(st, "overzicht.json", { documenten: [] }), json(st, "nummers.json", {})]);
      st.overzicht.documenten = st.overzicht.documenten || [];
      stand = st; standTijd = Date.now();
      return st;
    }
    async function schrijf(st, wijz, bericht) {
      const regels = [];
      for (const [pad, inhoud] of Object.entries(wijz)) {
        if (inhoud === null) { regels.push({ path: pad, mode: "100644", type: "blob", sha: null }); continue; }
        const bytes = typeof inhoud === "string" ? new TextEncoder().encode(inhoud) : inhoud;
        const b = await vraag("POST", "/git/blobs", { content: bytesNaarB64(bytes), encoding: "base64" });
        regels.push({ path: pad, mode: "100644", type: "blob", sha: b.sha });
      }
      const boom = await vraag("POST", "/git/trees", { base_tree: st.boomSha, tree: regels });
      const commit = await vraag("POST", "/git/commits", { message: bericht, tree: boom.sha, parents: [st.kop] });
      await vraag("PATCH", `/git/refs/heads/${tak}`, { sha: commit.sha, force: false });
      stand = null;
    }
    // optimistisch: lezen, wijzigen, schrijven; schreef iemand anders intussen iets, dan opnieuw met de nieuwste stand
    async function transactie(functie, bericht) {
      for (let poging = 0; poging < 6; poging++) {
        const st = await laad(true);
        if (st.inst && st.inst.actief === false) throw new Error("Je werkt weer lokaal op je computer: maak offertes en facturen via je computer.");
        const uit = await functie(st);
        if (!uit || !uit.wijz || !Object.keys(uit.wijz).length) return uit ? uit.resultaat : undefined;
        try { await schrijf(st, uit.wijz, bericht); return uit.resultaat; } catch (e) { if (e instanceof Botsing) continue; throw e; }
      }
      throw new Error("Opslaan lukte niet: er werd steeds tegelijk iets anders geschreven. Probeer het zo opnieuw.");
    }

    const docPad = (uuid) => `documenten/${uuid}.json`;
    const klantnaam = (klanten, uuid) => (klanten.find((k) => k.uuid === uuid) || {}).naam || "";
    function overzichtMet(st, docs, klanten = st.klanten, weg = []) {
      const lijst = st.overzicht.documenten.filter((x) => !weg.includes(x.uuid) && !docs.some((d) => d.uuid === x.uuid));
      for (const d of docs) lijst.push(overzichtRegel(d, klantnaam(klanten, d.klant)));
      lijst.sort((a, b) => (a.uuid < b.uuid ? -1 : 1));
      return dump({ ...st.overzicht, formaat: 1, documenten: lijst });
    }
    async function doc(st, uuid) {
      if (!/^[0-9a-f-]{36}$/.test(String(uuid))) throw new Error("Onbekend document.");
      const d = await json(st, docPad(uuid), null);
      if (!d) throw new Error("Dit document bestaat niet (meer).");
      return d;
    }
    const regelsUit = (rs) => (rs || []).filter((r) => r.omschrijving || r.prijs_cent).slice(0, 200).map((r) => ({
      omschrijving: String(r.omschrijving || "").slice(0, 300), aantal: Number(r.aantal) || 1, prijs_cent: Math.round(Number(r.prijs_cent) || 0),
      btw_tarief: r.btw_tarief ?? null }));
    const getal = (v) => (v === "" || v == null || Number.isNaN(Number(String(v).replace(",", "."))) ? null : Number(String(v).replace(",", ".")));
    function nieuwDoc(soort) {
      const t = nu();
      return { formaat: 1, uuid: nieuweUuid(), soort: soort === "factuur" ? "factuur" : "offerte", nummer: null, status: "concept", klant: null,
        datum: null, vervaldatum: null, onderwerp: "", locatie: "", datum_opdracht: "", starttijd: "", eindtijd: "", km: null, reisminuten: null,
        aanbod_tekst: "", btw_regime: null, prijzen_incl_btw: 0, subtotaal_cent: null, btw_cent: null, totaal_cent: null, betaald_op: null,
        bron: "telefoon", notities: "", gecontroleerd: 0, boekjaar: null, aangemaakt: t, gewijzigd: t, offerte: null, credit_van: null,
        voorwaarden: { algemeen: null, photobooth: null }, regels: [], verzendingen: [], pdf: null, pdf_door: "github" };
    }

    // -- wat de app vraagt (zelfde antwoorden als je computer) --
    async function gegevens() {
      const st = await laad(true);
      const inst = st.inst || {};
      const p = regimeOp(inst.btw_perioden, vandaag());
      return {
        tarieven: inst.tarieven || {}, labels: inst.labels || {}, pakketten: inst.pakketten, pakketteksten: inst.pakketteksten || {},
        regime: p.regime, standaard_tarief: Number(p.standaard_tarief || 21), websitepakketten: inst.websitepakketten || [],
        klanten: st.klanten.filter((k) => !k.gearchiveerd).map((k) => ({ id: k.uuid, naam: k.naam, contactpersoon: k.contactpersoon || "",
          email: k.email || "", telefoon: k.telefoon || "", adres: k.adres || "", kvk: k.kvk || "", btw_nummer: k.btw_nummer || "" })).sort((a, b) => a.naam.localeCompare(b.naam, "nl", { sensitivity: "base" })),
        bedrijf: { naam: (inst.bedrijf || {}).bedrijfsnaam || "De Bruins Media" },
        mail: { afzender: (inst.mail || {}).afzender || "", ingesteld: true, gmail: true },
        mail_aanvraag: { ...(((inst.mail || {}).sjablonen || {}).aanvraag || {}), voor: inst.aanvraag_voor || [],  // (DBM 4.29)
          waarden: Object.fromEntries(["bedrijfsnaam", "eigenaar", "telefoon", "website", "email"].map((k) => [k, (inst.bedrijf || {})[k] || ""])) },
        teller: { nieuwe_aanvragen: 0, laatste: 0, concepten: st.overzicht.documenten.filter((x) => !x.nummer).length },
        online: { actief: inst.actief !== false, repo: `${cfg.eigenaar}/${cfg.repo}` },
      };
    }
    async function documenten(soort, jaar) {
      const st = await laad();
      const soorten = soort === "offerte" ? ["offerte"] : ["factuur", "creditfactuur"];
      const alle = st.overzicht.documenten.filter((x) => soorten.includes(x.soort));
      const jaren = [...new Set(alle.filter((x) => x.nummer).map(boekjaar).filter(Boolean))].sort((a, b) => b - a);
      const concepten = alle.filter((x) => !x.nummer).sort((a, b) => String(b.gewijzigd || "").localeCompare(String(a.gewijzigd || "")));
      let rest = alle.filter((x) => x.nummer && (!jaar || String(boekjaar(x)) === String(jaar)))
        .sort((a, b) => String(b.datum || "").localeCompare(String(a.datum || "")) || String(b.nummer).localeCompare(String(a.nummer)));
      if (!jaar) rest = rest.slice(0, 60);
      return { jaren, documenten: [...concepten, ...rest].map((x) => ({ id: x.uuid, soort: x.soort, nummer: x.nummer, status: x.status,
        datum: x.datum, klant: x.klantnaam, onderwerp: x.onderwerp, totaal_cent: x.totaal_cent, betaald_op: x.betaald_op,
        heeft_pdf: !!(x.pdf && st.boom.has(x.pdf)), boekjaar: boekjaar(x) })) };
    }
    async function document(uuid) {
      const st = await laad();
      const d = await doc(st, uuid);
      const k = st.klanten.find((x) => x.uuid === d.klant);
      return { ...d, id: d.uuid, klant: k ? { naam: k.naam, email: k.email || "", telefoon: k.telefoon || "" } : null,
        regels: (d.regels || []).map((r) => ({ ...r, bedrag_cent: deel(r.prijs_cent, r.aantal ?? 1) })),
        verzonden: [...(d.verzendingen || [])].reverse().map((v) => ({ verstuurd: v.verstuurd, aan: v.aan })),
        heeft_pdf: !!(d.pdf && st.boom.has(d.pdf)) };
    }
    async function conceptLees(uuid) {
      const st = await laad();
      const d = await doc(st, uuid);
      const k = st.klanten.find((x) => x.uuid === d.klant);
      return { ...d, id: d.uuid, klant: k ? { id: k.uuid, naam: k.naam, contactpersoon: k.contactpersoon || "", email: k.email || "",
        telefoon: k.telefoon || "", adres: k.adres || "", kvk: k.kvk || "", btw_nummer: k.btw_nummer || "" } : null, regels: (d.regels || []).map((r) => ({ omschrijving: r.omschrijving, aantal: r.aantal, prijs_cent: r.prijs_cent })) };
    }
    async function conceptBewaar(uuid, b) {
      return transactie((st) => conceptWijz(st, uuid, b), uuid ? "Concept bijgewerkt (telefoon)" : "Nieuw concept (telefoon)");
    }
    async function conceptWijz(st, uuid, b) {
      {
        const klanten = st.klanten.map((k) => ({ ...k }));
        let klantUuid, nieuw = false, klantenAnders = false;
        if (b.klant && String(b.klant.naam || "").trim()) {
          let k = (b.klant.id && klanten.find((x) => x.uuid === b.klant.id)) || zoekKlant(klanten, b.klant.naam, b.klant.email);
          if (!k) {
            k = { uuid: nieuweUuid(), naam: String(b.klant.naam).trim().slice(0, 300), contactpersoon: (b.klant.contactpersoon || "").trim() || null,
              adres: (b.klant.adres || "").trim() || null, email: (b.klant.email || "").trim() || null, telefoon: (b.klant.telefoon || "").trim() || null,
              kvk: (b.klant.kvk || "").trim().slice(0, 300) || null, btw_nummer: (b.klant.btw_nummer || "").trim().slice(0, 300) || null,
              notities: null, bron: "telefoon", gearchiveerd: 0 };
            klanten.push(k); nieuw = true; klantenAnders = true;
          } else {
            for (const v of ["contactpersoon", "email", "telefoon", "adres", "kvk", "btw_nummer"]) {  // (2.0.3) ook KvK en btw-nummer
              const w = String(b.klant[v] || "").trim();
              if (w && !k[v]) { k[v] = w.slice(0, 300); klantenAnders = true; }
            }
          }
          klantUuid = k.uuid;
        }
        let d;
        if (uuid) {
          d = await doc(st, uuid);
          if (d.nummer) throw new Error(`${d.nummer} is al definitief.`);
        } else d = nieuwDoc(b.soort);
        if (["offerte", "factuur"].includes(b.soort)) d.soort = b.soort;
        for (const v of ["onderwerp", "locatie", "datum_opdracht", "starttijd", "eindtijd", "aanbod_tekst", "notities"]) if (v in b) d[v] = String(b[v] ?? "").slice(0, 4000);
        if ("km" in b) d.km = getal(b.km);
        if ("reisminuten" in b) d.reisminuten = getal(b.reisminuten);
        if ("regels" in b) d.regels = regelsUit(b.regels);
        if (klantUuid) d.klant = klantUuid;
        d.gewijzigd = nu();
        const wijz = { [docPad(d.uuid)]: dump(d), "overzicht.json": overzichtMet(st, [d], klanten) };
        if (klantenAnders) wijz["klanten.json"] = dump([...klanten].sort((a, c) => (a.uuid < c.uuid ? -1 : 1)));
        return { wijz, resultaat: { id: d.uuid, klant_id: klantUuid || d.klant, nieuwe_klant: nieuw } };
      }
    }
    async function conceptWeg(uuid) {
      return transactie(async (st) => {
        const d = await doc(st, uuid);
        if (d.nummer) throw new Error(`${d.nummer} is definitief en kan niet weg.`);
        return { wijz: { [docPad(uuid)]: null, "overzicht.json": overzichtMet(st, [], st.klanten, [uuid]) }, resultaat: { ok: true } };
      }, "Concept verwijderd (telefoon)");
    }
    function omzetJaar(st, jaar) {
      return st.overzicht.documenten.filter((x) => ["factuur", "creditfactuur"].includes(x.soort) && x.nummer && !["concept", "niet_verstuurd"].includes(x.status)
        && ((x.datum && x.datum.slice(0, 4) === String(jaar)) || (!x.datum && String(x.nummer).startsWith(`F${jaar}-`))))
        .reduce((t, x) => t + (x.subtotaal_cent != null ? x.subtotaal_cent : x.totaal_cent || 0), 0);
    }
    function reken(st, d, datum) {
      const p = regimeOp((st.inst || {}).btw_perioden, datum);
      const regels = (d.regels || []).map((r) => ({ ...r, btw_tarief: p.regime === "KOR" ? null : (r.btw_tarief ?? Number(p.standaard_tarief || 21)) }));
      return { p, regels, totalen: bereken(regels, p.regime, !!d.prijzen_incl_btw) };
    }
    async function controle(uuid) {
      const st = await laad(true);
      const d = await doc(st, uuid);
      const datum = vandaag(), { p, totalen } = reken(st, d, datum);
      const omzet = omzetJaar(st, datum.slice(0, 4)), grens = (st.inst || {}).kor_grens_cent || 2000000, na = omzet + totalen.subtotaal_excl;
      return { regime: p.regime, totaal_cent: totalen.totaal_incl, omzet_cent: omzet, omzet_na_cent: na, grens_cent: grens, al_over: omzet > grens,
        overschrijdt: d.soort === "factuur" && p.regime === "KOR" && na > grens, regels: (d.regels || []).length, klant: !!d.klant };
    }
    async function definitief(uuid) {
      return transactie(async (st) => {
        const d = await doc(st, uuid);
        if (d.nummer) throw new Error(`${d.nummer} is al definitief.`);
        if (!d.klant) throw new Error("Kies eerst een klant.");
        if (!(d.regels || []).length) throw new Error("Een document zonder regels kan niet definitief worden.");
        if (d.soort === "creditfactuur") throw new Error("Een creditfactuur maak je op je computer.");
        const inst = st.inst || {}, docinst = inst.documenten || {};
        const datum = vandaag(), { p, regels, totalen } = reken(st, d, datum);
        const offerte = d.soort === "offerte";
        const termijn = Number(offerte ? docinst.offerte_geldig_dagen || 14 : docinst.betaaltermijn_dagen || 14);
        const versies = (soort) => (inst.voorwaarden || []).filter((v) => v.soort === soort).map((v) => v.versie);
        const hoogste = (soort) => (versies(soort).length ? Math.max(...versies(soort)) : null);
        const photobooth = [d.aanbod_tekst || "", ...regels.map((r) => r.omschrijving || "")].some((t) => /photobooth/i.test(t));
        const prefix = ((inst.prefix || {})[d.soort]) || (offerte ? "OF" : "F");
        let volgende = Number(st.nummers[prefix] || 1);
        const bezet = new Set(st.overzicht.documenten.map((x) => x.nummer).filter(Boolean));
        let nummer;
        do { nummer = `${prefix}${datum.slice(0, 4)}-${String(volgende).padStart(3, "0")}`; volgende += 1; } while (bezet.has(nummer));
        Object.assign(d, { nummer, status: offerte ? "verstuurd" : "open", datum, vervaldatum: plusDagen(datum, termijn), btw_regime: p.regime,
          subtotaal_cent: totalen.subtotaal_excl, btw_cent: totalen.btw_totaal, totaal_cent: totalen.totaal_incl, regels,
          voorwaarden: { algemeen: hoogste("algemeen"), photobooth: photobooth ? hoogste("photobooth") : null },
          pdf: `pdf/${datum.slice(0, 4)}/${veiligNummer(nummer)}.pdf`, pdf_door: "github", gewijzigd: nu() });
        const nummers = { OF: 1, F: 1, ...st.nummers, [prefix]: volgende };
        return { wijz: { [docPad(uuid)]: dump(d), "nummers.json": dump(nummers), "overzicht.json": overzichtMet(st, [d]) },
          resultaat: { id: uuid, nummer, pdf_wacht: true } };
      }, "Definitief gemaakt (telefoon)");
    }
    async function zetStatus(uuid, status) {
      return transactie(async (st) => {
        const d = await doc(st, uuid);
        if (d.status === "gecrediteerd") throw new Error(`${d.nummer} is helemaal gecrediteerd. De status ligt daarmee vast.`);
        const toegestaan = d.soort === "offerte" ? ["verstuurd", "geaccepteerd", "afgewezen"] : ["open", "betaald"];
        if (!toegestaan.includes(status)) throw new Error("Deze status kan hier niet.");
        const oud = d.status;
        d.status = status; d.betaald_op = status === "betaald" ? vandaag() : null; d.gewijzigd = nu();
        const docs = [d];
        if (d.soort === "factuur" && status === "betaald" && oud === "open") {
          for (const x of st.overzicht.documenten.filter((y) => y.credit_van === uuid && y.nummer && y.status === "open")) {
            const c = await doc(st, x.uuid);
            c.status = "betaald"; c.betaald_op = d.betaald_op; c.gewijzigd = d.gewijzigd; docs.push(c);
          }
        }
        const wijz = { "overzicht.json": overzichtMet(st, docs) };
        for (const x of docs) wijz[docPad(x.uuid)] = dump(x);
        return { wijz, resultaat: { ok: true } };
      }, `Status ${status} (telefoon)`);
    }
    async function naarFactuur(uuid) {
      return transactie(async (st) => {
        const o = await doc(st, uuid);
        if (o.soort !== "offerte") throw new Error("Alleen een offerte kun je omzetten naar een factuur.");
        const f = nieuwDoc("factuur");
        for (const v of ["klant", "onderwerp", "locatie", "datum_opdracht", "starttijd", "eindtijd", "km", "reisminuten", "prijzen_incl_btw"]) f[v] = o[v] ?? f[v];
        f.regels = (o.regels || []).map((r) => ({ omschrijving: r.omschrijving, aantal: r.aantal, prijs_cent: r.prijs_cent, btw_tarief: null }));
        f.offerte = o.nummer ? o.uuid : null;
        const docs = [f];
        if (o.status === "verstuurd") { o.status = "geaccepteerd"; o.gewijzigd = nu(); docs.push(o); }
        const wijz = { "overzicht.json": overzichtMet(st, docs) };
        for (const x of docs) wijz[docPad(x.uuid)] = dump(x);
        return { wijz, resultaat: { id: f.uuid } };
      }, "Factuur van offerte (telefoon)");
    }
    async function mail(uuid) {
      const st = await laad();
      const d = await doc(st, uuid);
      const inst = st.inst || {}, k = st.klanten.find((x) => x.uuid === d.klant) || null;
      const sjablonen = (inst.mail || {}).sjablonen || {};
      const s = sjablonen[d.soort] || sjablonen.factuur || { onderwerp: "{nummer}", bericht: "" };
      const w = waardenVoor(d, k, inst.bedrijf, inst.documenten || {});
      return { aan: (k || {}).email || "", cc: "", onderwerp: vulIn(s.onderwerp, w), bericht: vulIn(s.bericht, w), bijlage: `${d.nummer}.pdf`,
        bijlage_kb: 0, kopie_naar_mezelf: false, afzender: (inst.mail || {}).afzender || "", wachtwoord_ingesteld: true, gmail: true,
        eerder: [...(d.verzendingen || [])].reverse(), nummer: d.nummer, klant: (k || {}).naam || "" };
    }
    async function verzonden(uuid, b) {
      return transactie(async (st) => {
        const d = await doc(st, uuid);
        const aan = String(b.aan || "").trim().slice(0, 500);
        d.verzendingen = [...(d.verzendingen || []), { verstuurd: nu(), aan, cc: String(b.cc || "").trim().slice(0, 500),
          bcc: String(b.bcc || "").trim().slice(0, 500), onderwerp: String(b.onderwerp || "").slice(0, 500) }];
        d.gewijzigd = nu();
        const wijz = { [docPad(uuid)]: dump(d), "overzicht.json": overzichtMet(st, [d]) };
        const adressen = aan.split(/[,;\s]+/).filter(Boolean);
        const klanten = st.klanten.map((k) => ({ ...k }));
        const k = klanten.find((x) => x.uuid === d.klant);
        if (k && !k.email && adressen.length === 1) { k.email = adressen[0]; wijz["klanten.json"] = dump(klanten.sort((a, c) => (a.uuid < c.uuid ? -1 : 1))); }
        return { wijz, resultaat: { ok: true, aan: adressen } };
      }, "Verstuurd via Gmail (telefoon)");
    }
    async function pdf(uuid) {
      const st = await laad(true);
      const d = await doc(st, uuid);
      if (!d.pdf || !st.boom.has(d.pdf)) return null;
      return { b64: bytesNaarB64(await lees(st, d.pdf)), naam: `${veiligNummer(d.nummer)}.pdf` };
    }
    async function wachtOpPdf(uuid, opVoortgang, maxMs = 300000) {
      const begin = Date.now();
      while (Date.now() - begin < maxMs) {
        const st = await laad(true);
        const d = await doc(st, uuid);
        if (d.pdf && st.boom.has(d.pdf)) return true;
        if (opVoortgang) opVoortgang(Math.round((Date.now() - begin) / 1000));
        await new Promise((klaar) => setTimeout(klaar, 5000));
      }
      return false;
    }

    // -- (2.0.4) Aanvragen zonder computer --------------------------------------------------------------------------
    // De aanvragen zelf komen uit je Google Sheet (het script van je offerteformulier, met de sleutel die DBM Suite
    // meegaf). Wat je ermee deed staat in je repository, zonder persoonsgegevens: aanvragen.json (de computer) en
    // aanvragen-telefoon.json (deze app). Je computer neemt dat over zodra hij weer aan staat.
    const AV = cfg.aanvragen && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(cfg.aanvragen.url || ""))
      && /^[A-Za-z0-9_-]{16,100}$/.test(String(cfg.aanvragen.sleutel || "")) ? cfg.aanvragen : null;
    const AV_TEL = "aanvragen-telefoon.json";
    let avRijen = null, avTijd = 0;
    function lokaleTijd(iso) {
      const d = new Date(String(iso || ""));
      if (Number.isNaN(d.getTime())) return String(iso || "").slice(0, 16);
      return `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())} ${twee(d.getHours())}:${twee(d.getMinutes())}`;
    }
    async function uitSheet(vers = false) {
      if (!AV) throw new Error("Aanvragen zonder computer werken pas als je de app één keer opent terwijl je computer aan staat (met DBM Suite 4.24 of nieuwer).");
      if (!vers && avRijen && Date.now() - avTijd < 20000) return avRijen;
      const rijen = [];
      let na = 0;
      for (let pagina = 0; pagina < 25; pagina++) {  // het script geeft er 200 per keer
        let d;
        try {
          const r = await fetch(`${AV.url}?actie=lijst&sleutel=${encodeURIComponent(AV.sleutel)}&na=${na}`, { cache: "no-store", credentials: "omit" });
          d = await r.json();
        } catch { throw new Error("Je aanvragen in Google zijn nu niet bereikbaar. Heb je internet?"); }
        if (!d || !d.ok) throw new Error(d && d.fout === "sleutel" ? "De sleutel van je offerteformulier klopt niet meer. Open de app één keer terwijl je computer aan staat."
          : "Je aanvragen in Google gaven een fout. Probeer het zo nog eens.");
        const deel = (d.rijen || []).filter((x) => x && Number.isFinite(Number(x.id)));
        rijen.push(...deel);
        if (deel.length < 200) break;
        na = Math.max(...deel.map((x) => Number(x.id)));
      }
      avRijen = rijen; avTijd = Date.now();
      return rijen;
    }
    const isGalerij = (velden) => velden.some((v) => v && v.id === "_galerij");  // favorieten uit een klantgalerij: geen aanvraag
    function koppelingen(velden) {
      const k = {};
      for (const v of velden) if (v && v.koppeling && !(v.koppeling in k)) k[v.koppeling] = String(v.waarde ?? "");
      return k;
    }
    async function aanvraagStanden(st) {
      const comp = ((await json(st, "aanvragen.json", {})) || {}).aanvragen || {};
      const tel = ((await json(st, AV_TEL, {})) || {}).aanvragen || {};
      return { comp, tel };
    }
    function aanvraagStand(id, st, standen) {
      const c = standen.comp[id] || {}, t = standen.tel[id] || {};
      let doc = t.document_uuid || c.document_uuid || null;
      if (doc && !st.boom.has(docPad(doc))) doc = null;  // een concept dat is weggegooid
      const regel = doc ? st.overzicht.documenten.find((x) => x.uuid === doc) : null;
      const status = doc ? "behandeld" : t.status === "behandeld" ? "behandeld" : c.status || "nieuw";
      return { doc, status, nummer: (regel && regel.nummer) || null };
    }
    async function aanvragenLijst() {
      const [rijen, st] = await Promise.all([uitSheet(true), laad(true)]);
      const standen = await aanvraagStanden(st);
      const uit = [];
      for (const r of rijen) {
        const velden = (r.velden || []).filter((v) => v && typeof v === "object");
        if (isGalerij(velden)) continue;
        const k = koppelingen(velden), id = Number(r.id), s = aanvraagStand(id, st, standen);
        uit.push({ id, ontvangen: lokaleTijd(r.ontvangen), status: s.status, document_id: s.doc, document_uuid: s.doc, nummer: s.nummer,
          naam: k.naam || k.bedrijf || k.organisatie || k.email || "(geen naam)", organisatie: k.bedrijf || k.organisatie || "",
          email: k.email || "", telefoon: k.telefoon || "", dienst: k.dienst || "", datum: k.datum || "", locatie: k.locatie || "", pakket: k.pakket || "",
          // het photobooth-ontwerp zie je in DBM Suite op je computer; hier geen nummer of code
          velden: velden.filter((v) => v.id !== "ontwerp_bestand").map((v) => ({ label: String(v.label || v.id || ""),
            waarde: String(v.waarde ?? "").replace(/\s*\[ontwerp:[A-Za-z0-9_-]+\]/g, "") })) });
      }
      uit.sort((a, b) => String(b.ontvangen).localeCompare(String(a.ontvangen)) || b.id - a.id);
      return { aanvragen: uit.slice(0, 60), zonder_computer: true };
    }
    async function aanvragenTeller() {
      const { aanvragen } = await aanvragenLijst();
      const nieuw = aanvragen.filter((a) => a.status === "nieuw");
      return { nieuwe_aanvragen: nieuw.length, laatste: nieuw.length ? Math.max(...nieuw.map((a) => a.id)) : 0, concepten: 0 };
    }
    function zetTel(st, id, wijziging) {
      return json(st, AV_TEL, {}).then((data) => {
        const lijst = { ...((data || {}).aanvragen || {}) };
        lijst[String(id)] = { ...(lijst[String(id)] || {}), ...wijziging, moment: nu() };
        return dump({ formaat: 1, aanvragen: lijst });
      });
    }
    async function aanvraagStatus(id, status) {
      if (!["nieuw", "behandeld"].includes(status)) throw new Error("Onbekende status.");
      return transactie(async (st) => ({ wijz: { [AV_TEL]: await zetTel(st, id, { status }) }, resultaat: { ok: true } }), "Aanvraag bijgewerkt (telefoon)");
    }
    // Het pakket uit de aanvraag zoals het op je website staat (zoals aanvragen.gekozen_pakket op je computer)
    function gekozenPakket(inst, dienst, pakket) {
      pakket = String(pakket || "").split(/\s+/).filter(Boolean).join(" ");
      if (!pakket || ["weet ik nog niet", "nog niet", "geen"].includes(pakket.toLowerCase())) return null;
      const diensten = inst.websitepakketten || [];
      const eerst = diensten.filter((d) => dienst && String(d.optie || "").toLowerCase() === String(dienst).trim().toLowerCase());
      for (const d of [...eerst, ...diensten.filter((x) => !eerst.includes(x))]) {
        const pk = (d.pakketten || []).find((x) => String(x.naam || "").trim().toLowerCase() === pakket.toLowerCase());
        if (pk) return { naam: pk.naam, dienst: d.naam, prijs: pk.prijs || "", prijs_cent: pk.prijs_cent || 0, vanaf: /vanaf/i.test(pk.prijs || "") };
      }
      return null;
    }
    async function aanvraagOfferte(id) {
      const rijen = await uitSheet(false);
      const r = rijen.find((x) => Number(x.id) === Number(id));
      if (!r) throw new Error("Deze aanvraag staat niet (meer) in je Google Sheet.");
      const velden = (r.velden || []).filter((v) => v && typeof v === "object");
      const k = koppelingen(velden);
      return transactie(async (st) => {
        const s = aanvraagStand(Number(id), st, await aanvraagStanden(st));
        if (s.doc) return { wijz: {}, resultaat: { uuid: s.doc, id: s.doc } };  // er is al een offerte
        const inst = st.inst || {};
        const bedrijf = k.bedrijf || k.organisatie;
        const adres = [k.adres, k.postcode].map((x) => String(x || "").trim()).filter(Boolean).join("\n");
        let notitie = `Aanvraag via je website op ${lokaleTijd(r.ontvangen)}:\n` + velden.filter((v) => v.id !== "ontwerp_bestand")
          .map((v) => `${v.label || v.id}: ${v.waarde}`).join("\n");
        notitie = notitie.replace(/\s*\[ontwerp:[A-Za-z0-9_-]+\]/g, " (ontwerp: open het bij Aanvragen op je computer)");
        const dienst = String(k.dienst || "").toLowerCase();
        let aanbod = null;
        for (const [p, t] of Object.entries(inst.pakketteksten || {})) {
          if (p && dienst && (dienst.includes(p.toLowerCase()) || p.toLowerCase().includes(dienst.split(" ")[0]))) { aanbod = t; break; }
        }
        let regel = { omschrijving: "", aantal: 1, prijs_cent: 0 };
        const pk = gekozenPakket(inst, k.dienst, k.pakket);
        if (pk) {
          regel = { omschrijving: `${pk.dienst}: pakket ${pk.naam}`.slice(0, 200), aantal: 1, prijs_cent: pk.prijs_cent || 0 };
          notitie = `Pakket gekozen op je website: ${pk.naam} (${pk.dienst}), ${pk.prijs || "zonder prijs"}.`
            + (pk.vanaf ? " Op je website staat 'vanaf': controleer de prijs." : "") + (pk.prijs_cent ? "" : " Er staat geen bedrag bij: vul de prijs zelf in.")
            + "\n\n" + notitie;
        } else if (k.pakket) notitie = `Gekozen pakket: ${k.pakket} (staat niet meer op je website; vul de prijs zelf in).\n\n` + notitie;
        if (k.referentie) notitie = `Kenmerk of inkoopnummer van de klant: ${k.referentie} (zet het op de factuur als ze daarom vragen).\n\n` + notitie;
        const b = { soort: "offerte", regels: [regel], onderwerp: k.dienst || "", locatie: String(k.locatie || "").slice(0, 200),
          datum_opdracht: /^\d{4}-\d{2}-\d{2}$/.test(k.datum || "") ? k.datum : "", aanbod_tekst: aanbod || "", notities: notitie.slice(0, 4000),
          klant: { naam: bedrijf || k.naam || k.email || "Onbekend", contactpersoon: bedrijf && k.naam ? k.naam : "", email: k.email || "",
            telefoon: k.telefoon || "", adres, kvk: k.kvk || "", btw_nummer: k.btw || "" } };
        const uit = await conceptWijz(st, null, b);
        uit.wijz[AV_TEL] = await zetTel(st, id, { status: "behandeld", document_uuid: uit.resultaat.id });
        return { wijz: uit.wijz, resultaat: { uuid: uit.resultaat.id, id: uit.resultaat.id } };
      }, "Offerte uit aanvraag (telefoon)");
    }
    // -- (2.0.5) Bonnetjes zonder computer: in bonnen/nieuw/ in je repository. Je computer zet ze bij Kosten (de nieuwe
    // bonnetjes) zodra hij weer aan staat, en haalt ze dan hier weg. --
    const BON_MAP = "bonnen/nieuw/";
    async function bonnenOnline() {
      const st = await laad(true);
      const namen = [...st.boom.keys()].filter((p) => p.startsWith(BON_MAP)).map((p) => p.slice(BON_MAP.length)).sort().reverse();
      return { te_verwerken: namen.length, laatste: namen.slice(0, 10).map((naam) => ({ naam })), online: true };
    }
    async function bonErbij(naam, bytes) {
      if (!/^[^/\\]{1,140}\.(jpg|png|pdf|webp|heic)$/.test(naam)) throw new Error("Onbekend soort bestand.");
      const nu = await laad();
      if (nu.inst && nu.inst.actief === false) throw new Error("Je computer werkt niet meer via GitHub. Stuur het bonnetje als je computer aan staat.");
      return transactie(async (st) => {
        let pad = BON_MAP + naam;
        for (let n = 2; st.boom.has(pad); n++) pad = BON_MAP + naam.replace(/(\.\w+)$/, ` (${n})$1`);
        return { wijz: { [pad]: bytes }, resultaat: { ok: true, naam: pad.slice(BON_MAP.length) } };
      }, "Bonnetje van de telefoon");
    }
    // -- (2.0.8) Foto's voor je website zonder computer: in websitefotos/nieuw/ (of websitefotos/nieuw/<pagina>/). Je computer
    // zet ze in 10 Website › Pagina's - van telefoon zodra hij weer aan staat, en haalt ze dan hier weg. --
    const WEBFOTO_MAP = "websitefotos/nieuw/";
    async function webfotosOnline() {
      const st = await laad(true);
      const paden = [...st.boom.keys()].filter((p) => p.startsWith(WEBFOTO_MAP)).map((p) => p.slice(WEBFOTO_MAP.length)).sort().reverse();
      return { te_verwerken: paden.length, online: true, paginas: ((st.inst || {}).website_paginas || []).filter((x) => typeof x === "string"),
               laatste: paden.slice(0, 10).map((p) => { const d = p.split("/"); return d.length > 1 ? { naam: d[1], pagina: d[0] } : { naam: d[0], pagina: "" }; }) };
    }
    async function webfotoErbij(naam, pagina, bytes) {
      if (!/^[^/\\]{1,120}\.(jpg|png|webp)$/.test(naam)) throw new Error("Alleen foto's in jpg, png of webp.");
      if (pagina && (!/^[^/\\]{1,60}$/.test(pagina) || /^[_.]/.test(pagina))) pagina = "";
      const nu = await laad();
      if (nu.inst && nu.inst.actief === false) throw new Error("Je computer werkt niet meer via GitHub. Stuur de foto's als je computer aan staat.");
      return transactie(async (st) => {
        const map = WEBFOTO_MAP + (pagina ? `${pagina}/` : "");
        let pad = map + naam;
        for (let n = 2; st.boom.has(pad); n++) pad = map + naam.replace(/(\.\w+)$/, ` (${n})$1`);
        return { wijz: { [pad]: bytes }, resultaat: { ok: true, naam: pad.slice(map.length), pagina } };
      }, "Foto voor de website van de telefoon");
    }
    const BON_ROUTES = [["GET", /^\/api\/bonnen$/, () => bonnenOnline()], ["GET", /^\/api\/websitefotos$/, () => webfotosOnline()]];

    const AANVRAAG_ROUTES = [
      ["GET", /^\/api\/aanvragen$/, () => aanvragenLijst()],
      ["GET", /^\/api\/teller$/, () => aanvragenTeller()],
      ["POST", /^\/api\/aanvragen\/gezien$/, () => ({ ok: true })],
      ["POST", /^\/api\/aanvraag\/(\d+)\/status$/, (m, q, b) => aanvraagStatus(m[1], (b || {}).status)],
      ["POST", /^\/api\/aanvraag\/(\d+)\/offerte$/, (m) => aanvraagOfferte(m[1])],
    ];

    // de adressen die de app gebruikt, met dezelfde antwoorden als je computer
    const ROUTES = [
      ["GET", /^\/api\/gegevens$/, () => gegevens()],
      ["GET", /^\/api\/documenten$/, (m, q) => documenten(q.get("soort"), q.get("jaar"))],
      ["GET", /^\/api\/document\/([0-9a-f-]{36})$/, (m) => document(m[1])],
      ["POST", /^\/api\/document\/([0-9a-f-]{36})\/status$/, (m, q, b) => zetStatus(m[1], (b || {}).status)],
      ["POST", /^\/api\/document\/([0-9a-f-]{36})\/naar-factuur$/, (m) => naarFactuur(m[1])],
      ["GET", /^\/api\/document\/([0-9a-f-]{36})\/mail$/, (m) => mail(m[1])],
      ["POST", /^\/api\/document\/([0-9a-f-]{36})\/verzonden$/, (m, q, b) => verzonden(m[1], b || {})],
      ["POST", /^\/api\/concept$/, (m, q, b) => conceptBewaar(null, b || {})],
      ["GET", /^\/api\/concept\/([0-9a-f-]{36})$/, (m) => conceptLees(m[1])],
      ["POST", /^\/api\/concept\/([0-9a-f-]{36})$/, (m, q, b) => conceptBewaar(m[1], b || {})],
      ["DELETE", /^\/api\/concept\/([0-9a-f-]{36})$/, (m) => conceptWeg(m[1])],
      ["GET", /^\/api\/concept\/([0-9a-f-]{36})\/controle$/, (m) => controle(m[1])],
      ["POST", /^\/api\/concept\/([0-9a-f-]{36})\/definitief$/, (m) => definitief(m[1])],
    ];
    function vind(pad, methode, routes = ROUTES) {
      const [p, qs = ""] = String(pad).split("?");
      for (const [m, re, f] of routes) { const g = re.exec(p); if (m === methode && g) return { f, g, q: new URLSearchParams(qs) }; }
      return null;
    }
    return {
      repo: `${cfg.eigenaar}/${cfg.repo}`,
      hoortErbij: (pad, methode = "GET") => !!vind(pad, methode),
      api: (pad, { methode = "GET", body } = {}) => { const r = vind(pad, methode); if (!r) throw new Error("Onbekend."); return r.f(r.g, r.q, body); },
      // (2.0.4) aanvragen en (2.0.5) bonnetjes zonder computer (alleen als je computer niet bereikbaar is)
      aanvragenAan: !!AV,
      hoortBijAanvragen: (pad, methode = "GET") => !!vind(pad, methode, [...(AV ? AANVRAAG_ROUTES : []), ...BON_ROUTES]),
      aanvraagApi: (pad, { methode = "GET", body } = {}) => {
        const r = vind(pad, methode, [...(AV ? AANVRAAG_ROUTES : []), ...BON_ROUTES]);
        if (!r) throw new Error("Onbekend.");
        return r.f(r.g, r.q, body);
      },
      bonErbij, webfotoErbij,
      gegevens, pdf, wachtOpPdf, laad,
    };
  }
  wereld.DBMGitHub = { maak, _test: { bereken, deel, regimeOp, vulIn, waardenVoor, zoekKlant, normaliseer, dump } };
})(window);

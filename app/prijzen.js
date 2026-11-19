/* Prijsberekening: precies dezelfde als in DBM Suite op je computer (dbm/prijzen.py).
   Alle bedragen in hele centen; afronden half naar boven, zoals op de computer. */
(function (wereld) {
  "use strict";
  const STANDAARD = {
    uur_foto: 50.0, uur_film: 75.0, nacht_toeslag: 25.0, app_foto: 100.0, app_film: 150.0, bewerk_foto: 150.0,
    montage_film: 350.0, app_gala: 100.0, booth_kort: 200.0, booth_lang: 250.0, uur_bruiloft: 150.0, bruiloft_usb: 200.0,
    bruiloft_boek: 200.0, km_prijs: 0.23, min_prijs: 0.58, achtergronddoek: 0.0,
  };
  const LABELS = {
    uur_foto: "Fotografie per uur", uur_film: "Film per uur", nacht_toeslag: "Nachttoeslag per uur (00-10 u)",
    app_foto: "Apparatuur fotografie", app_film: "Apparatuur film", bewerk_foto: "Fotobewerking", montage_film: "Montage film",
    app_gala: "Apparatuur gala", booth_kort: "Photobooth t/m 3 uur", booth_lang: "Photobooth langer dan 3 uur",
    uur_bruiloft: "Bruiloft per uur", bruiloft_usb: "Bruiloft USB/digitaal", bruiloft_boek: "Fotoboek",
    km_prijs: "Reiskosten per km (enkele reis)", min_prijs: "Reistijd per minuut (enkele reis)",
    achtergronddoek: "Achtergronddoek met opstelling (per keer)",
  };
  const PAKKETTEN = ["Fotografie", "Film", "Photobooth", "Gala", "Achtergronddoek", "Bruiloft"];

  // Een decimaal getal (als tekst of getal) exact als breuk: { n: BigInt, d: BigInt }
  function breuk(waarde, ongeldig = { n: 0n, d: 1n }) {
    let t = String(waarde ?? "").trim().replace(",", ".");
    if (!/^[-+]?\d*(\.\d*)?$/.test(t) || !/\d/.test(t)) return ongeldig;
    if (t.startsWith("+")) t = t.slice(1);
    const neg = t.startsWith("-"); if (neg) t = t.slice(1);
    const [heel, frac = ""] = t.split(".");
    const d = 10n ** BigInt(frac.length);
    const n = BigInt((heel || "0") + frac) * (neg ? -1n : 1n);
    return { n, d };
  }
  // a / b afgerond half naar boven (zoals Decimal ROUND_HALF_UP), voor BigInt
  function deelRond(a, b) {
    if (b < 0n) { a = -a; b = -b; }
    const neg = a < 0n; const abs = neg ? -a : a;
    const q = (2n * abs + b) / (2n * b);
    return neg ? -q : q;
  }
  // tarief in euro's -> centen (naar_centen van een float via str())
  function centen(tarief) {
    const { n, d } = breuk(String(tarief));
    return Number(deelRond(n * 100n, d));
  }
  // deel(centen, teller, noemer=1)
  function deel(c, teller) {
    const { n, d } = teller;
    return Number(deelRond(BigInt(c) * n, d));
  }
  function euro(c) {
    const neg = c < 0; c = Math.abs(Math.trunc(c));
    const heel = Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    const t = `€ ${heel},${String(c % 100).padStart(2, "0")}`;
    return neg ? `- ${t}` : t;
  }
  // Decimal.normalize() als tekst, met komma
  function getalTekst({ n, d }) {
    let s = (Number(n) / Number(d)).toString();
    if (d !== 1n) {
      // exacte weergave zonder afrondingsfouten
      const neg = n < 0n; const abs = neg ? -n : n;
      const heel = abs / d; let rest = (abs % d).toString().padStart(d.toString().length - 1, "0").replace(/0+$/, "");
      s = (neg ? "-" : "") + heel.toString() + (rest ? "." + rest : "");
    }
    return s.replace(".", ",");
  }
  function urenTekst(u) { return `${getalTekst(u)} uur`; }

  // Totaal aantal uren en nachturen (00:00-10:00), elk als breuk met noemer 100
  function berekenUren(start, eind) {
    const lees = (t) => {
      const m = /^\s*(\d{1,2}):(\d{1,2})\s*$/.exec(t || "");
      if (!m) return null;
      const u = +m[1], mi = +m[2];
      return u <= 23 && mi <= 59 ? u * 60 + mi : null;
    };
    const s = lees(start), e0 = lees(eind);
    if (s === null || e0 === null) return { uren: { n: 0n, d: 100n }, nacht: { n: 0n, d: 100n } };
    const e = e0 <= s ? e0 + 1440 : e0;
    const minuten = e - s;
    const uren = { n: deelRond(BigInt(minuten) * 100n, 60n), d: 100n };   // quantize 0,01
    let kwartieren = 0;
    for (let t = s; t < e; t += 15) { const uur = Math.floor((t % 1440) / 60); if (uur < 10) kwartieren += 1; }
    return { uren, nacht: { n: BigInt(kwartieren) * 25n, d: 100n } };
  }
  const isNul = (b) => b.n === 0n;
  const kleinerGelijk = (b, x) => b.n <= BigInt(x) * b.d;
  const keer = (b, x) => ({ n: b.n * BigInt(x), d: b.d });

  function bereken(pakketten, tarieven, start = "", eind = "", km = 0, minuten = 0, pakketteksten = {}) {
    const t = { ...STANDAARD, ...(tarieven || {}) };
    const { uren, nacht } = berekenUren(start, eind);
    const regels = [], teksten = [], waarschuwingen = [];
    const tijden = start && eind ? `${start} - ${eind}` : "[TIJDEN]";
    const bron = { Achtergronddoek: "Voor portretten en groepsfoto's zet ik een fotoachtergrond (doek) met studiobelichting op, zodat iedereen er strak en professioneel op staat." };
    for (const [k, v] of Object.entries(pakketteksten || {})) if (v) bron[k] = v;
    const c = (k) => centen(t[k]);
    const regel = (omschrijving, cent, uitleg = "") => regels.push({ omschrijving, aantal: 1, prijs_cent: cent, uitleg });
    const vast = (k) => `vast tarief: ${LABELS[k]}`;
    const perUur = (k, aantal) => `${getalTekst(aantal)} uur × ${euro(c(k))}`;

    for (const pakket of pakketten) {
      if (!PAKKETTEN.includes(pakket)) continue;
      if (bron[pakket]) teksten.push(bron[pakket].split("[TIJDEN]").join(tijden));
      if (pakket === "Fotografie") {
        regel("Camera + Lens apparatuurvergoeding", c("app_foto"), vast("app_foto"));
        regel(`Fotografie werkzaamheden (${urenTekst(uren)})`, deel(c("uur_foto"), uren), perUur("uur_foto", uren));
        regel("Fotobewerking en lichtcorrectie", c("bewerk_foto"), vast("bewerk_foto"));
        if (!isNul(nacht)) regel(`Nachttoeslag fotografie (${urenTekst(nacht)})`, deel(c("nacht_toeslag"), nacht),
          perUur("nacht_toeslag", nacht) + " (uren tussen 00:00 en 10:00)");
      } else if (pakket === "Film") {
        regel("Video-apparatuur vergoeding", c("app_film"), vast("app_film"));
        regel(`Film werkzaamheden (${urenTekst(uren)})`, deel(c("uur_film"), uren), perUur("uur_film", uren));
        regel("Montage en kleurcorrectie", c("montage_film"), vast("montage_film"));
        if (!isNul(nacht)) regel(`Nachttoeslag film (${urenTekst(nacht)})`, deel(c("nacht_toeslag"), nacht),
          perUur("nacht_toeslag", nacht) + " (uren tussen 00:00 en 10:00)");
      } else if (pakket === "Gala") {
        regel("Apparatuurvergoeding gala", c("app_gala"), vast("app_gala"));
        regel(`Fotografie werkzaamheden (${urenTekst(uren)})`, deel(c("uur_foto"), uren), perUur("uur_foto", uren));
      } else if (pakket === "Achtergronddoek") {
        regel("Achtergronddoek met studiobelichting (opbouw en afbouw)", c("achtergronddoek"), vast("achtergronddoek"));
        if (!c("achtergronddoek")) waarschuwingen.push("Het achtergronddoek heeft nog geen prijs. Vul die in bij Instellingen > Tarieven, of typ hem nu in de regel.");
      } else if (pakket === "Photobooth") {
        const k = kleinerGelijk(uren, 3) ? "booth_kort" : "booth_lang";
        regel(!isNul(uren) ? `Photobooth huur (${urenTekst(uren)})` : "Photobooth huur", c(k), vast(k));
      } else if (pakket === "Bruiloft") {
        regel(`Bruiloft verslaglegging, pakket (${urenTekst(uren)})`, deel(c("uur_bruiloft"), uren), perUur("uur_bruiloft", uren));
        regel("Luxe digitale aanlevering of USB-levering", c("bruiloft_usb"), vast("bruiloft_usb"));
        regel("Fotoboek", c("bruiloft_boek"), vast("bruiloft_boek"));
      }
    }
    // Zoals op de computer: is één van beide geen getal, dan tellen beide als 0.
    let kmB = breuk(km || 0, null), minB = breuk(minuten || 0, null);
    if (kmB === null || minB === null) { kmB = { n: 0n, d: 1n }; minB = { n: 0n, d: 1n }; }
    const kmDeel = deel(c("km_prijs"), keer(kmB, 2)), minDeel = deel(c("min_prijs"), keer(minB, 2));
    if (kmDeel + minDeel > 0) {
      const stukken = [...(!isNul(kmB) ? [`${getalTekst(kmB)} km`] : []), ...(!isNul(minB) ? [`${getalTekst(minB)} min reistijd`] : [])];
      const uitleg = [...(!isNul(kmB) ? [`2 × ${getalTekst(kmB)} km × ${euro(c("km_prijs"))} = ${euro(kmDeel)}`] : []),
        ...(!isNul(minB) ? [`2 × ${getalTekst(minB)} min × ${euro(c("min_prijs"))} = ${euro(minDeel)}`] : [])].join(" + ");
      regel(`Reiskosten heen en terug (${stukken.join(" en ")} per rit)`, kmDeel + minDeel, uitleg);
    }
    return { regels, aanbod: teksten.join("\n\n"), uren: Number(uren.n) / 100, nachturen: Number(nacht.n) / 100, waarschuwingen };
  }

  const api = { bereken, euro, centen, PAKKETTEN, STANDAARD, LABELS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else wereld.DBMPrijzen = api;
})(typeof window !== "undefined" ? window : globalThis);

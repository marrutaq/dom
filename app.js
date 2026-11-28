"use strict";
/* Dom – Józefów: najbliższy wywóz odpadów, wyłączenia prądu (PGE), ostrzeżenia IMGW i pogoda.
   Wszystko liczy się w telefonie. Ustawienia (sektor, ulica) są tylko w localStorage tego telefonu. */

const JOZEFOW = { lat: 52.136, lon: 21.235, terytGminy: "141701", terytPowiatu: "1417" };
const FRAKCJE = {
  zmieszane:   { nazwa: "Zmieszane",                     emoji: "🗑️", kolor: "#4b5563" },
  bio:         { nazwa: "Bio (kuchenne)",                emoji: "🍂", kolor: "#8b5a2b" },
  zielone:     { nazwa: "Zielone",                       emoji: "🌿", kolor: "#2f855a", opis: "czarne worki" },
  segregowane: { nazwa: "Plastik i metal, papier, szkło", emoji: "♻️", kolor: "#d69e2e" },
  gabaryty:    { nazwa: "Gabaryty i elektronika",        emoji: "🛋️", kolor: "#6b46c1", opis: "wystaw przed posesję" },
  choinki:     { nazwa: "Choinki",                       emoji: "🎄", kolor: "#276749" },
  tekstylia:   { nazwa: "Tekstylia",                     emoji: "👕", kolor: "#9f7aea", opis: "fioletowe worki" },
};
const KOLEJNOSC = Object.keys(FRAKCJE);
const DNI = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
const MIES = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września",
              "października", "listopada", "grudnia"];

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").toLowerCase().replace(/ł/g, "l").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/^ul\.?\s*/, "").trim();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const zIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const dodajDni = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function store(klucz, wartosc) {
  try {
    if (wartosc === undefined) return JSON.parse(localStorage.getItem(klucz) || "null");
    localStorage.setItem(klucz, JSON.stringify(wartosc));
  } catch { return null; }
}

/* ---------- ustawienia ---------- */
function wczytajUstawienia() {
  // link konfiguracyjny: ...#sektor=1&ulica=Nazwa&numer=12&nazwa=Dom (zapisuje się i znika z paska adresu)
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("sektor")) {
    store("ustawienia", { sektor: h.get("sektor"), ulica: h.get("ulica") || "", numer: h.get("numer") || "", nazwa: h.get("nazwa") || "Dom" });
    history.replaceState(null, "", location.pathname + location.search);
  }
  return store("ustawienia") || {};
}

function pokazUstawienia(u) {
  const f = $("#form-ustawien");
  for (const k of ["nazwa", "sektor", "ulica", "numer"]) f.elements[k].value = u[k] || "";
  $("#ekran-glowny").hidden = true;
  $("#ekran-ustawien").hidden = false;
}

$("#form-ustawien").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target.elements;
  store("ustawienia", { nazwa: f.nazwa.value.trim() || "Dom", sektor: f.sektor.value, ulica: f.ulica.value.trim(), numer: f.numer.value.trim() });
  start();
});
$("#btn-ustawienia").addEventListener("click", () => {
  if ($("#ekran-ustawien").hidden) pokazUstawienia(wczytajUstawienia()); else start();
});

/* ---------- wywóz odpadów ---------- */
async function harmonogram() {
  try {
    const r = await fetch("harmonogram.json", { cache: "no-cache" });
    const j = await r.json();
    store("harmonogram", j);
    return j;
  } catch {
    return store("harmonogram");
  }
}

function dniWywozu(sektor, h) {
  const s = h?.sektory?.[sektor];
  if (!s) return [];
  const dni = {};
  for (const [frakcja, daty] of Object.entries(s.daty)) for (const d of daty) (dni[d] ||= []).push(frakcja);
  return Object.entries(dni).sort(([a], [b]) => a.localeCompare(b))
    .map(([d, f]) => ({ data: d, frakcje: f.sort((a, b) => KOLEJNOSC.indexOf(a) - KOLEJNOSC.indexOf(b)) }));
}

function kiedy(dataIso, teraz) {
  const roznica = Math.round((zIso(dataIso) - zIso(iso(teraz))) / 86400000);
  if (roznica === 0) return { tekst: "DZIŚ", dzis: true };
  if (roznica === 1) return { tekst: "JUTRO" };
  if (roznica === 2) return { tekst: "Pojutrze" };
  return { tekst: `Za ${roznica} dni` };
}

function opisDaty(dataIso) {
  const d = zIso(dataIso);
  return `${DNI[d.getDay()]}, ${d.getDate()} ${MIES[d.getMonth()]}`;
}

function rysujWywozy(u, h) {
  const teraz = new Date();
  const dzis = iso(teraz);
  const wszystkie = dniWywozu(u.sektor, h);
  // dziś pokazujemy do południa (odbiór od 7:00), potem następny termin
  const przyszle = wszystkie.filter((w) => w.data > dzis || (w.data === dzis && teraz.getHours() < 12));
  const karta = $("#karta-wywoz");
  if (!przyszle.length) {
    karta.innerHTML = `<h2>Najbliższy wywóz</h2><p>Brak terminów w harmonogramie. Sprawdź
      <a href="https://www.jozefow.pl/harmonogram_odpady/?p=1">stronę miasta</a>.</p>`;
    $("#lista-wywozow").innerHTML = "";
    return;
  }
  const [n, ...reszta] = przyszle;
  const k = kiedy(n.data, teraz);
  karta.innerHTML = `
    <h2>Najbliższy wywóz · sektor ${esc(u.sektor)}</h2>
    <div class="kiedy ${k.dzis ? "dzis" : ""}">${k.tekst}</div>
    <div class="data">${opisDaty(n.data)}</div>
    <div class="frakcje">${n.frakcje.map((f) => {
      const x = FRAKCJE[f] || { nazwa: f, emoji: "•", kolor: "#888" };
      return `<div class="frakcja" style="--kolor:${x.kolor}"><span class="emoji">${x.emoji}</span>
        <span>${esc(x.nazwa)}${x.opis ? `<small>${esc(x.opis)}</small>` : ""}</span></div>`;
    }).join("")}</div>
    <p class="wskazowka">Wystaw pojemniki i worki <strong>do 7:00</strong> przed posesję.</p>`;
  $("#lista-wywozow").innerHTML = reszta.slice(0, 8).map((w) => `
    <li><span class="d">${zIso(w.data).getDate()} ${MIES[zIso(w.data).getMonth()].slice(0, 3)} · ${DNI[zIso(w.data).getDay()].slice(0, 3)}</span>
    <span class="kropki">${w.frakcje.map((f) => `<span class="kropka" style="--kolor:${FRAKCJE[f]?.kolor || "#888"}">${esc(FRAKCJE[f]?.nazwa || f)}</span>`).join("")}</span></li>`).join("");

  const s = h.sektory[u.sektor];
  const doKonca = Math.round((zIso(s.do) - zIso(dzis)) / 86400000);
  $("#stopka").innerHTML = `Harmonogram miasta (sektor ${esc(u.sektor)}) ważny do ${esc(s.do)} ·
    <a href="${esc(s.pdf)}" target="_blank" rel="noopener">PDF</a>` +
    (doKonca < 30 ? ` · <strong>harmonogram wkrótce się kończy</strong>` : "");
}

/* ---------- prąd (PGE) i ostrzeżenia (IMGW) ---------- */
async function pobierz(url, klucz, ms = 20000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    store(klucz, { czas: Date.now(), j });
    return { j, swieze: true };
  } catch {
    const c = store(klucz);
    return c ? { j: c.j, swieze: false, czas: c.czas } : null;
  } finally { clearTimeout(t); }
}

function numerPasuje(numery, nasz) {
  if (!numery || !nasz) return true;
  const n = norm(nasz).replace(/\s/g, "");
  const baza = parseInt(n, 10);
  return numery.split(",").some((x) => {
    const y = norm(x).replace(/[\s"]/g, "");
    if (y === n) return true;
    const m = y.match(/^(\d+)-(\d+)$/);
    return m && baza >= +m[1] && baza <= +m[2];
  });
}

function fmtCzas(s) {
  const d = new Date(s.replace(" ", "T"));
  return `${DNI[d.getDay()].slice(0, 3)} ${d.getDate()} ${MIES[d.getMonth()].slice(0, 3)} ${s.slice(11, 16)}`;
}

async function rysujAlerty(u) {
  const [pge, imgw] = await Promise.all([
    pobierz("https://power-outage.gkpge.pl/api/power-outage", "pge", 30000),
    pobierz("https://danepubliczne.imgw.pl/api/data/warningsmeteo", "imgw"),
  ]);
  const html = [];
  const teraz = new Date();
  if (pge) {
    const ulica = norm(u.ulica);
    const wGminie = pge.j.filter((o) => !o.revoked && new Date(o.stopAt.replace(" ", "T")) > teraz &&
      (o.addresses || []).some((a) => (a.teryt?.communeCode || "").startsWith(JOZEFOW.terytGminy)));
    const nasze = ulica ? wGminie.filter((o) => o.addresses.some((a) =>
      (a.teryt?.communeCode || "").startsWith(JOZEFOW.terytGminy) && norm(a.teryt?.streetName).startsWith(ulica) &&
      numerPasuje(a.numbers, u.numer))) : [];
    for (const o of nasze) {
      const okresy = (o.dateRanges?.length ? o.dateRanges : [{ startAt: o.startAt, stopAt: o.stopAt }])
        .map((r) => `${fmtCzas(r.startAt)}–${r.stopAt.slice(11, 16)}`).join(", ");
      html.push(`<div class="alert pilne"><strong>⚡ Wyłączenie prądu na Twojej ulicy</strong>
        <p>${esc(okresy)}</p><p class="muted">${esc((o.description || "").slice(0, 300))}</p></div>`);
    }
    const inne = wGminie.filter((o) => !nasze.includes(o));
    if (!nasze.length) html.push(`<div class="alert ok"><strong>⚡ Prąd: brak planowanych wyłączeń${ulica ? " na Twojej ulicy" : ""}</strong>
      ${ulica ? "" : `<p>Wpisz ulicę w ustawieniach ⚙️, żeby widzieć wyłączenia dla swojego domu.</p>`}</div>`);
    if (inne.length) html.push(`<details><summary>Inne wyłączenia w Józefowie (${inne.length})</summary>${inne.map((o) =>
      `<div class="alert"><strong>${esc(fmtCzas(o.startAt))}–${esc(o.stopAt.slice(11, 16))}</strong><p>${esc((o.description || "").slice(0, 250))}</p></div>`).join("")}</details>`);
    if (!pge.swieze) html.push(`<p class="muted">Brak połączenia – dane o prądzie z ${new Date(pge.czas).toLocaleString("pl-PL")}.</p>`);
  } else {
    html.push(`<p class="muted">Nie udało się pobrać danych PGE. <a href="https://pgedystrybucja.pl/planowane-wylaczenia">Sprawdź na stronie PGE</a>.</p>`);
  }
  if (imgw) {
    const ostrz = imgw.j.filter((w) => (w.teryt || []).includes(JOZEFOW.terytPowiatu) && new Date(w.obowiazuje_do.replace(" ", "T")) > teraz);
    for (const w of ostrz) {
      const st = +w.stopien;
      html.push(`<div class="alert ${st >= 2 ? "pilne" : "ostrz"}"><strong>⚠️ ${esc(w.nazwa_zdarzenia)} – stopień ${st}</strong>
        <p>${esc(fmtCzas(w.obowiazuje_od))} → ${esc(fmtCzas(w.obowiazuje_do))}</p><p>${esc(w.tresc)}</p></div>`);
    }
    if (!ostrz.length) html.push(`<div class="alert ok"><strong>🌦️ Brak ostrzeżeń IMGW dla powiatu otwockiego</strong></div>`);
  }
  $("#alerty").innerHTML = html.join("");
}

/* ---------- pogoda (Open-Meteo, bez klucza) ---------- */
const POGODA = [[0, "☀️", "bezchmurnie"], [2, "🌤️", "małe zachmurzenie"], [3, "☁️", "pochmurno"], [48, "🌫️", "mgła"],
  [57, "🌦️", "mżawka"], [67, "🌧️", "deszcz"], [77, "🌨️", "śnieg"], [82, "🌧️", "przelotny deszcz"],
  [86, "🌨️", "przelotny śnieg"], [99, "⛈️", "burza"]];
const opisPogody = (kod) => POGODA.find(([k]) => kod <= k) || [0, "🌡️", ""];

async function rysujPogode() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${JOZEFOW.lat}&longitude=${JOZEFOW.lon}` +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&timezone=Europe%2FWarsaw&forecast_days=3";
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${JOZEFOW.lat}&longitude=${JOZEFOW.lon}&current=european_aqi`;
  const [p, aq] = await Promise.all([pobierz(url, "pogoda"), pobierz(aqUrl, "powietrze")]);
  if (!p) { $("#pogoda").innerHTML = `<p class="muted">Brak danych pogodowych.</p>`; return; }
  const d = p.j.daily;
  const nazwy = ["Dziś", "Jutro", "Pojutrze"];
  let html = `<div class="pogoda">${d.time.map((t, i) => {
    const [, ikona, opis] = opisPogody(d.weather_code[i]);
    return `<div><small>${nazwy[i]}</small><div class="ikonka" title="${opis}">${ikona}</div>
      <div class="t">${Math.round(d.temperature_2m_max[i])}° / ${Math.round(d.temperature_2m_min[i])}°</div>
      <small>${opis}${d.precipitation_sum[i] >= 0.5 ? `, ${d.precipitation_sum[i].toFixed(1)} mm` : ""}</small></div>`;
  }).join("")}</div>`;
  const aqi = aq?.j?.current?.european_aqi;
  if (aqi != null) {
    const [kat, cls] = aqi <= 20 ? ["bardzo dobra", "ok"] : aqi <= 40 ? ["dobra", "ok"] : aqi <= 60 ? ["umiarkowana", "ostrz"]
      : aqi <= 80 ? ["zła – ogranicz wietrzenie", "pilne"] : ["bardzo zła – nie wietrz", "pilne"];
    html += `<div class="alert ${cls}" style="margin-top:10px"><strong>Jakość powietrza: ${kat}</strong><p>Europejski indeks AQI: ${Math.round(aqi)}</p></div>`;
  }
  $("#pogoda").innerHTML = html;
}

/* ---------- instalacja na ekranie głównym ---------- */
let promptInstalacji = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptInstalacji = e;
  $("#btn-instaluj").hidden = false;
  $("#karta-instalacja").hidden = false;
  $("#instrukcja-instalacji").textContent = "Dotknij przycisku, a aplikacja pojawi się na ekranie telefonu jak każda inna.";
});
$("#btn-instaluj").addEventListener("click", async () => {
  if (!promptInstalacji) return;
  promptInstalacji.prompt();
  await promptInstalacji.userChoice;
  promptInstalacji = null;
  $("#karta-instalacja").hidden = true;
});
function podpowiedzInstalacji() {
  const zainstalowana = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (zainstalowana || store("ukryj-instalacje")) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $("#karta-instalacja").hidden = false;
  $("#instrukcja-instalacji").innerHTML = ios
    ? "W Safari dotknij <strong>Udostępnij</strong> (kwadrat ze strzałką) → <strong>Do ekranu początkowego</strong> → <strong>Dodaj</strong>."
    : "W Chrome dotknij <strong>⋮</strong> (prawy górny róg) → <strong>Dodaj do ekranu głównego</strong> albo <strong>Zainstaluj aplikację</strong>.";
}

/* ---------- start ---------- */
async function start() {
  const u = wczytajUstawienia();
  const t = new Date();
  $("#dzis").textContent = `${DNI[t.getDay()]}, ${t.getDate()} ${MIES[t.getMonth()]} ${t.getFullYear()}`;
  $("#nazwa").textContent = u.nazwa || "Dom";
  if (!u.sektor) { pokazUstawienia(u); return; }
  $("#ekran-ustawien").hidden = true;
  $("#ekran-glowny").hidden = false;
  podpowiedzInstalacji();
  const h = await harmonogram();
  if (h) rysujWywozy(u, h); else $("#karta-wywoz").innerHTML = `<p>Brak harmonogramu – połącz się z internetem.</p>`;
  rysujAlerty(u);
  rysujPogode();
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#ekran-glowny").hidden) start(); });
start();

"use strict";
/* Dom: najbliższy wywóz odpadów, wyłączenia prądu (PGE), ostrzeżenia IMGW i pogoda – dla kilku domów
   z szybkim przełączaniem. Wszystko liczy się w telefonie; lista domów jest tylko w localStorage tego telefonu. */

const JOZEFOW = { teryt: "141701", miejscowosc: "Józefów", lat: 52.136, lon: 21.235 };
const UUG = "https://services.gugik.gov.pl/uug/";
const FRAKCJE = {
  zmieszane:   { nazwa: "Zmieszane",                      emoji: "🗑️", kolor: "#4b5563" },
  bio:         { nazwa: "Bio (kuchenne)",                 emoji: "🍂", kolor: "#8b5a2b" },
  zielone:     { nazwa: "Zielone",                        emoji: "🌿", kolor: "#2f855a", opis: "czarne worki" },
  segregowane: { nazwa: "Plastik i metal, papier, szkło", emoji: "♻️", kolor: "#d69e2e" },
  metale:      { nazwa: "Metale i tworzywa sztuczne",     emoji: "🥫", kolor: "#d69e2e" },
  papier:      { nazwa: "Papier",                         emoji: "📰", kolor: "#2b6cb0" },
  szklo:       { nazwa: "Szkło",                          emoji: "🍾", kolor: "#38a169" },
  popiol:      { nazwa: "Popiół",                         emoji: "🔥", kolor: "#718096" },
  elektro:     { nazwa: "Elektroodpady",                  emoji: "🔌", kolor: "#c05621" },
  gabaryty:    { nazwa: "Gabaryty i elektronika",         emoji: "🛋️", kolor: "#6b46c1", opis: "wystaw przed posesję" },
  choinki:     { nazwa: "Choinki",                        emoji: "🎄", kolor: "#276749" },
  tekstylia:   { nazwa: "Tekstylia",                      emoji: "👕", kolor: "#9f7aea", opis: "fioletowe worki" },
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
const noweId = () => Math.random().toString(36).slice(2, 9);

function store(klucz, wartosc) {
  try {
    if (wartosc === undefined) return JSON.parse(localStorage.getItem(klucz) || "null");
    localStorage.setItem(klucz, JSON.stringify(wartosc));
  } catch { return null; }
}

/* ---------- domy (profile) ---------- */
function rozbijAdres(adres) {
  const a = String(adres || "").trim();
  if (/^\d+\S*$/.test(a)) return { ulica: "", numer: a };          // wieś bez ulic: sam numer
  const m = a.match(/^(.*?)\s+(\d+\S*)$/);
  return m ? { ulica: m[1], numer: m[2] } : { ulica: a, numer: "" };
}

/** Ulica i numer domu: zapisane przy dodawaniu (z GUGiK) albo odczytane z adresu (starsze wpisy, linki). */
function ulicaNumer(dom) {
  if ("ulica" in dom) return { ulica: dom.ulica || "", numer: dom.numer || "" };
  const r = rozbijAdres(dom.adres);
  if (r.ulica && norm(r.ulica) === norm(dom.miejscowosc)) r.ulica = "";  // „Cichy Młyn 1” w miejscowości Cichy Młyn
  return r;
}

function b64Dekoduj(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
}

function wczytajDomy() {
  let domy = store("domy");
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("domy")) {            // link konfiguracyjny z wieloma domami: #domy=<base64url(JSON)>
    try {
      domy = b64Dekoduj(h.get("domy")).map((d) => ({ id: noweId(), ...d }));
      store("domy", domy);
      store("aktywny", domy[0].id);
    } catch { /* uszkodzony link – zostawiamy obecne domy */ }
  } else if (h.get("sektor")) {   // stary link: jeden dom w Józefowie
    const d = { id: noweId(), nazwa: h.get("nazwa") || "Dom", adres: `${h.get("ulica") || ""} ${h.get("numer") || ""}`.trim(),
                miejscowosc: JOZEFOW.miejscowosc, teryt: JOZEFOW.teryt, lat: JOZEFOW.lat, lon: JOZEFOW.lon, sektor: h.get("sektor") };
    domy = [...(domy || []).filter((x) => norm(x.adres) !== norm(d.adres) || !d.adres), d];
    store("domy", domy);
    store("aktywny", d.id);
  }
  if (h.toString()) history.replaceState(null, "", location.pathname + location.search);
  if (!domy) {                    // migracja z wersji z jednym domem
    const u = store("ustawienia");
    if (u?.sektor) {
      domy = [{ id: noweId(), nazwa: u.nazwa || "Dom", adres: `${u.ulica || ""} ${u.numer || ""}`.trim(),
                miejscowosc: JOZEFOW.miejscowosc, teryt: JOZEFOW.teryt, lat: JOZEFOW.lat, lon: JOZEFOW.lon, sektor: u.sektor }];
      store("domy", domy);
    }
  }
  return domy || [];
}

function aktywnyDom(domy) {
  const id = store("aktywny");
  return domy.find((d) => d.id === id) || domy[0];
}

function ustawAktywny(id) {
  store("aktywny", id);
  start();
}

/* ---------- przełącznik ---------- */
function rysujPrzelacznik(domy, dom) {
  const nav = $("#przelacznik");
  nav.hidden = domy.length < 2;
  nav.innerHTML = domy.map((d) =>
    `<button type="button" class="pigulka${d.id === dom.id ? " aktywna" : ""}" data-id="${esc(d.id)}"
       aria-pressed="${d.id === dom.id}">${esc(d.nazwa)}</button>`).join("");
}
$("#przelacznik").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-id]");
  if (b) ustawAktywny(b.dataset.id);
});
// przesunięcie palcem w lewo/prawo na ekranie głównym = następny/poprzedni dom
let dotykX = null, dotykY = null;
$("#ekran-glowny").addEventListener("touchstart", (e) => { dotykX = e.touches[0].clientX; dotykY = e.touches[0].clientY; }, { passive: true });
$("#ekran-glowny").addEventListener("touchend", (e) => {
  if (dotykX === null) return;
  const dx = e.changedTouches[0].clientX - dotykX, dy = e.changedTouches[0].clientY - dotykY;
  dotykX = null;
  const domy = wczytajDomy();
  if (domy.length < 2 || Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
  const i = domy.findIndex((d) => d.id === aktywnyDom(domy).id);
  ustawAktywny(domy[(i + (dx < 0 ? 1 : domy.length - 1)) % domy.length].id);
}, { passive: true });

/* ---------- ustawienia: lista domów i formularz ---------- */
let edytowany = null;
let harmonogramCache = null;

/** Sektor domu: po nazwie wsi (gminy z listą miejscowości w sektorach) albo wybrany ręcznie (Józefów). */
function sektorDomu(g, dom) {
  if (!g) return "";
  const n = norm(dom.miejscowosc);
  const poWsi = Object.entries(g.sektory || {}).find(([, s]) => (s.miejscowosci || []).some((m) => norm(m) === n));
  return poWsi ? poWsi[0] : dom.sektor;
}

function gminaHarmonogramu(h, dom) {
  if (!h) return null;
  return h.gminy?.[dom.teryt] || (dom.teryt === JOZEFOW.teryt && h.sektory ? { nazwa: "Józefów", sektory: h.sektory } : null);
}

function gminaPoNazwie(h, miejscowosc) {
  const n = norm(miejscowosc);
  return Object.entries(h?.gminy || {}).find(([, g]) => norm(g.nazwa) === n) || null;
}

function pokazUstawienia() {
  const domy = wczytajDomy();
  $("#ekran-glowny").hidden = true;
  $("#przelacznik").hidden = true;
  $("#ekran-ustawien").hidden = false;
  $("#nazwa").textContent = "Ustawienia";
  $("#lista-domow").innerHTML = domy.length ? domy.map((d) => `
    <li><span class="d">${esc(d.nazwa)}</span><span class="opis-domu">${esc(d.adres)}${norm(d.adres).startsWith(norm(d.miejscowosc)) ? "" : `, ${esc(d.miejscowosc)}`}
      ${sektorDomu(gminaHarmonogramu(harmonogramCache, d), d) ? `· sektor ${esc(sektorDomu(gminaHarmonogramu(harmonogramCache, d), d))}` : ""}</span>
      <span class="akcje"><button type="button" class="maly" data-edytuj="${esc(d.id)}">Zmień</button>
      <button type="button" class="maly usun" data-usun="${esc(d.id)}" aria-label="Usuń ${esc(d.nazwa)}">Usuń</button></span></li>`).join("")
    : `<li class="muted">Nie masz jeszcze żadnego domu. Dodaj pierwszy.</li>`;
  $("#btn-gotowe").hidden = !domy.length;
  if (!domy.length) otworzFormularz(null);
  else $("#karta-formularz").hidden = true;
}

function otworzFormularz(dom) {
  edytowany = dom;
  const f = $("#form-domu");
  f.reset();
  f.elements.nazwa.value = dom?.nazwa || (wczytajDomy().length ? "" : "Dom");
  f.elements.adres.value = dom?.adres || "";
  f.elements.miejscowosc.value = dom?.miejscowosc || "";
  $("#formularz-tytul").textContent = dom ? `Zmień: ${dom.nazwa}` : "Nowy dom";
  $("#blad-formularza").hidden = true;
  $("#btn-anuluj").hidden = !wczytajDomy().length;
  $("#karta-formularz").hidden = false;
  odswiezPoleSektora(dom?.sektor);
  $("#karta-formularz").scrollIntoView({ behavior: "smooth", block: "start" });
}

function odswiezPoleSektora(wybrany) {
  const f = $("#form-domu");
  const g = gminaPoNazwie(harmonogramCache, f.elements.miejscowosc.value);
  $("#pole-sektor").hidden = !g;
  f.elements.sektor.required = !!g;
  if (g) {
    const [, gm] = g;
    const obecny = wybrany ?? f.elements.sektor.value;
    f.elements.sektor.innerHTML = `<option value="">– wybierz –</option>` +
      Object.keys(gm.sektory).map((s) => `<option value="${esc(s)}">Sektor ${esc(s)}</option>`).join("");
    f.elements.sektor.value = obecny || "";
    $("#link-sektor").href = gm.wyszukiwarka || "#";
    $("#info-gmina").textContent = "";
  } else {
    $("#info-gmina").textContent = f.elements.miejscowosc.value.trim()
      ? "Dla tej miejscowości aplikacja pokaże prąd, ostrzeżenia i pogodę. Harmonogramu odpadów jeszcze w niej nie ma." : "";
  }
}

$("#form-domu").elements.miejscowosc.addEventListener("input", () => odswiezPoleSektora());
$("#btn-dodaj").addEventListener("click", () => otworzFormularz(null));
$("#btn-anuluj").addEventListener("click", () => { $("#karta-formularz").hidden = true; });
$("#btn-gotowe").addEventListener("click", () => start());
$("#btn-ustawienia").addEventListener("click", () => {
  if ($("#ekran-ustawien").hidden) pokazUstawienia(); else if (wczytajDomy().length) start();
});
$("#lista-domow").addEventListener("click", (e) => {
  const domy = wczytajDomy();
  const ed = e.target.closest("[data-edytuj]"), us = e.target.closest("[data-usun]");
  if (ed) otworzFormularz(domy.find((d) => d.id === ed.dataset.edytuj));
  if (us) {
    const d = domy.find((x) => x.id === us.dataset.usun);
    if (d && confirm(`Usunąć „${d.nazwa}” z tego telefonu?`)) {
      store("domy", domy.filter((x) => x.id !== d.id));
      pokazUstawienia();
    }
  }
});

async function geokoduj(adres, miejscowosc) {
  // „Miasto, Ulica 1”; dla wsi bez ulic GUGiK chce „Cichy Młyn 1”. Ostatnia próba to sam adres (zapis pocztowy
  // „Cichy Młyn 1” + „Świętajno”) – przyjmujemy ją tylko, gdy wynik leży we wpisanej miejscowości lub gminie.
  const m = norm(miejscowosc);
  const wGminie = (w) => norm(w.city) === m || (w.jednostka || "").replace(/[{}]/g, "").split(",").some((j) => norm(j) === m);
  const warianty = [[`${miejscowosc}, ${adres}`, false],
    [norm(adres).startsWith(m) ? adres : `${miejscowosc} ${adres}`, false], [adres, true]];
  const zapytane = new Set();
  for (const [q, sprawdzGmine] of warianty) {
    if (zapytane.has(q)) continue;
    zapytane.add(q);
    const r = await fetch(`${UUG}?request=GetAddress&srid=4326&address=${encodeURIComponent(q)}`);
    const wyniki = Object.values((await r.json())?.results || {});
    const w = sprawdzGmine ? wyniki.find(wGminie) : wyniki[0];
    if (w) {
      return { teryt: w.teryt, simc: w.simc, lat: +(+w.y).toFixed(4), lon: +(+w.x).toFixed(4),
               miejscowosc: w.city || miejscowosc, ulica: w.street || "", numer: w.number || "",
               adres: w.street ? `${w.street} ${w.number}` : `${w.city} ${w.number}` };
    }
  }
  return null;
}

$("#form-domu").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const blad = $("#blad-formularza");
  blad.hidden = true;
  $("#btn-zapisz").disabled = true;
  $("#btn-zapisz").textContent = "Szukam adresu…";
  let geo = null, offline = false;
  try { geo = await geokoduj(f.adres.value.trim(), f.miejscowosc.value.trim()); } catch { offline = true; }
  $("#btn-zapisz").disabled = false;
  $("#btn-zapisz").textContent = "Zapisz";
  if (!geo && !offline) {
    blad.textContent = "Nie znaleziono takiego adresu. Sprawdź ulicę, numer i miejscowość.";
    blad.hidden = false;
    return;
  }
  const domy = wczytajDomy();
  const dom = {
    ...(edytowany || { id: noweId() }),
    nazwa: f.nazwa.value.trim() || "Dom",
    adres: geo?.adres || f.adres.value.trim(),
    miejscowosc: geo?.miejscowosc || f.miejscowosc.value.trim(),
    sektor: $("#pole-sektor").hidden ? "" : f.sektor.value,
    teryt: geo?.teryt || edytowany?.teryt || "",
    lat: geo?.lat ?? edytowany?.lat ?? null,
    lon: geo?.lon ?? edytowany?.lon ?? null,
  };
  if (geo) Object.assign(dom, { simc: geo.simc, ulica: geo.ulica, numer: geo.numer });
  else { delete dom.ulica; delete dom.numer; delete dom.simc; }  // bez GUGiK – odczytamy z wpisanego adresu
  const i = domy.findIndex((d) => d.id === dom.id);
  if (i >= 0) domy[i] = dom; else domy.push(dom);
  store("domy", domy);
  store("aktywny", dom.id);
  start();
});

/* ---------- wywóz odpadów ---------- */
async function harmonogram() {
  try {
    const r = await fetch("harmonogram.json", { cache: "no-cache" });
    harmonogramCache = await r.json();
    store("harmonogram", harmonogramCache);
  } catch {
    harmonogramCache = harmonogramCache || store("harmonogram");
  }
  return harmonogramCache;
}

function dniWywozu(s) {
  const dni = {};
  for (const [frakcja, daty] of Object.entries(s?.daty || {})) for (const d of daty) (dni[d] ||= []).push(frakcja);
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

const opisDaty = (dataIso) => { const d = zIso(dataIso); return `${DNI[d.getDay()]}, ${d.getDate()} ${MIES[d.getMonth()]}`; };

function rysujWywozy(dom, h) {
  const karta = $("#karta-wywoz");
  const g = gminaHarmonogramu(h, dom);
  const sek = sektorDomu(g, dom);
  const s = g?.sektory?.[sek];
  $("#karta-lista").hidden = !s;
  $("#stopka").innerHTML = "";
  if (!g) {
    karta.innerHTML = `<h2>Wywóz odpadów</h2><p>Harmonogramu dla miejscowości <strong>${esc(dom.miejscowosc)}</strong>
      nie ma jeszcze w aplikacji. Sprawdzaj go na stronie gminy.</p>`;
    return;
  }
  if (!s) {
    karta.innerHTML = `<h2>Wywóz odpadów</h2><p>Wybierz sektor tego domu w ustawieniach ⚙️.</p>`;
    return;
  }
  const teraz = new Date();
  const dzis = iso(teraz);
  // dziś pokazujemy do południa (odbiór od 7:00), potem następny termin
  const przyszle = dniWywozu(s).filter((w) => w.data > dzis || (w.data === dzis && teraz.getHours() < 12));
  if (!przyszle.length) {
    karta.innerHTML = `<h2>Najbliższy wywóz</h2><p>Brak terminów w harmonogramie. Sprawdź stronę gminy.</p>`;
    $("#lista-wywozow").innerHTML = "";
    return;
  }
  const [n, ...reszta] = przyszle;
  const k = kiedy(n.data, teraz);
  karta.innerHTML = `
    <h2>Najbliższy wywóz · sektor ${esc(sek)}</h2>
    <div class="kiedy ${k.dzis ? "dzis" : ""}">${k.tekst}</div>
    <div class="data">${opisDaty(n.data)}</div>
    <div class="frakcje">${n.frakcje.map((f) => {
      const x = FRAKCJE[f] || { nazwa: f, emoji: "•", kolor: "#888" };
      return `<div class="frakcja" style="--kolor:${x.kolor}"><span class="emoji">${x.emoji}</span>
        <span>${esc(x.nazwa)}${x.opis ? `<small>${esc(x.opis)}</small>` : ""}</span></div>`;
    }).join("")}</div>
    <p class="wskazowka">Wystaw pojemniki i worki przed posesję <strong>${esc(g.wystaw || "do 7:00")}</strong>.</p>`;
  $("#lista-wywozow").innerHTML = reszta.slice(0, 8).map((w) => `
    <li><span class="d">${zIso(w.data).getDate()} ${MIES[zIso(w.data).getMonth()].slice(0, 3)} · ${DNI[zIso(w.data).getDay()].slice(0, 3)}</span>
    <span class="kropki">${w.frakcje.map((f) => `<span class="kropka" style="--kolor:${FRAKCJE[f]?.kolor || "#888"}">${esc(FRAKCJE[f]?.nazwa || f)}</span>`).join("")}</span></li>`).join("");
  const doKonca = Math.round((zIso(s.do) - zIso(dzis)) / 86400000);
  $("#stopka").innerHTML = `Harmonogram ${esc(g.nazwa)} (sektor ${esc(sek)}) ważny do ${esc(s.do)} ·
    <a href="${esc(s.pdf)}" target="_blank" rel="noopener">źródło</a>` + (doKonca < 30 ? ` · <strong>harmonogram wkrótce się kończy</strong>` : "");
}

/* ---------- prąd (PGE) i ostrzeżenia (IMGW) ---------- */
const pamiec = {};  // dane pobrane w tej sesji – przełączanie domów nie pobiera ich ponownie
async function pobierz(url, klucz, ms = 20000, waznoscMin = 10) {
  if (pamiec[klucz] && Date.now() - pamiec[klucz].czas < waznoscMin * 60000) return pamiec[klucz];
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    pamiec[klucz] = { j, swieze: true, czas: Date.now() };
    try { if (JSON.stringify(j).length < 500000) store(klucz, { czas: Date.now(), j }); } catch { /* za duże */ }
    return pamiec[klucz];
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

function wGminie(a, dom) {
  const t = a.teryt || {};
  return dom.teryt ? (t.communeCode || "").startsWith(dom.teryt) : norm(t.cityName) === norm(dom.miejscowosc);
}

async function rysujAlerty(dom, czyAktualny) {
  const [pge, imgw] = await Promise.all([
    pobierz("https://power-outage.gkpge.pl/api/power-outage", "pge", 30000),
    pobierz("https://danepubliczne.imgw.pl/api/data/warningsmeteo", "imgw"),
  ]);
  if (!czyAktualny()) return;
  const html = [];
  const teraz = new Date();
  const { ulica, numer } = ulicaNumer(dom);
  if (pge) {
    const u = norm(ulica);
    const gmina = pge.j.filter((o) => !o.revoked && new Date(o.stopAt.replace(" ", "T")) > teraz &&
      (o.addresses || []).some((a) => wGminie(a, dom)));
    // ulica: dopasowanie po nazwie ulicy; wieś bez ulic: po miejscowości (kod SIMC albo nazwa)
    const naszAdres = (a) => wGminie(a, dom) && numerPasuje(a.numbers, numer) && (u
      ? norm(a.teryt?.streetName).startsWith(u)
      : !a.teryt?.streetName && (dom.simc ? a.teryt?.citySym === dom.simc : norm(a.teryt?.cityName) === norm(dom.miejscowosc)));
    const nasze = gmina.filter((o) => o.addresses.some(naszAdres));
    for (const o of nasze) {
      const okresy = (o.dateRanges?.length ? o.dateRanges : [{ startAt: o.startAt, stopAt: o.stopAt }])
        .map((r) => `${fmtCzas(r.startAt)}–${r.stopAt.slice(11, 16)}`).join(", ");
      html.push(`<div class="alert pilne"><strong>⚡ Wyłączenie prądu ${ulica ? "na Twojej ulicy" : "w Twojej miejscowości"}</strong>
        <p>${esc(okresy)}</p><p class="muted">${esc((o.description || "").slice(0, 300))}</p></div>`);
    }
    const inne = gmina.filter((o) => !nasze.includes(o));
    if (!nasze.length) html.push(`<div class="alert ok"><strong>⚡ Prąd: brak planowanych wyłączeń ${ulica ? `na ul. ${esc(ulica)}` : `w miejscowości ${esc(dom.miejscowosc)}`}</strong>
      <p class="muted">Dane PGE Dystrybucja. Jeśli dom zasila inny operator, sprawdzaj jego stronę.</p></div>`);
    if (inne.length) html.push(`<details><summary>Inne wyłączenia w gminie (${inne.length})</summary>${inne.map((o) =>
      `<div class="alert"><strong>${esc(fmtCzas(o.startAt))}–${esc(o.stopAt.slice(11, 16))}</strong><p>${esc((o.description || "").slice(0, 250))}</p></div>`).join("")}</details>`);
    if (!pge.swieze) html.push(`<p class="muted">Brak połączenia – dane o prądzie z ${new Date(pge.czas).toLocaleString("pl-PL")}.</p>`);
  } else {
    html.push(`<p class="muted">Nie udało się pobrać danych PGE. <a href="https://pgedystrybucja.pl/planowane-wylaczenia">Sprawdź na stronie PGE</a>.</p>`);
  }
  const powiat = (dom.teryt || "").slice(0, 4);
  if (imgw && powiat) {
    const ostrz = imgw.j.filter((w) => (w.teryt || []).includes(powiat) && new Date(w.obowiazuje_do.replace(" ", "T")) > teraz);
    for (const w of ostrz) {
      const st = +w.stopien;
      html.push(`<div class="alert ${st >= 2 ? "pilne" : "ostrz"}"><strong>⚠️ ${esc(w.nazwa_zdarzenia)} – stopień ${st}</strong>
        <p>${esc(fmtCzas(w.obowiazuje_od))} → ${esc(fmtCzas(w.obowiazuje_do))}</p><p>${esc(w.tresc)}</p></div>`);
    }
    if (!ostrz.length) html.push(`<div class="alert ok"><strong>🌦️ Brak ostrzeżeń IMGW dla powiatu</strong></div>`);
  }
  $("#alerty").innerHTML = html.join("");
}

/* ---------- pogoda (Open-Meteo, bez klucza) ---------- */
const POGODA = [[0, "☀️", "bezchmurnie"], [2, "🌤️", "małe zachmurzenie"], [3, "☁️", "pochmurno"], [48, "🌫️", "mgła"],
  [57, "🌦️", "mżawka"], [67, "🌧️", "deszcz"], [77, "🌨️", "śnieg"], [82, "🌧️", "przelotny deszcz"],
  [86, "🌨️", "przelotny śnieg"], [99, "⛈️", "burza"]];
const opisPogody = (kod) => POGODA.find(([k]) => kod <= k) || [0, "🌡️", ""];

async function rysujPogode(dom, czyAktualny) {
  // współrzędne zaokrąglone do ~1 km – do pogody dokładny adres nie jest potrzebny
  const lat = (dom.lat ?? JOZEFOW.lat).toFixed(2), lon = (dom.lon ?? JOZEFOW.lon).toFixed(2);
  $("#pogoda-tytul").textContent = `Pogoda – ${dom.miejscowosc}`;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&timezone=Europe%2FWarsaw&forecast_days=3";
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi`;
  const [p, aq] = await Promise.all([pobierz(url, `pogoda-${lat}-${lon}`, 20000, 30), pobierz(aqUrl, `powietrze-${lat}-${lon}`, 20000, 30)]);
  if (!czyAktualny()) return;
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
  if (zainstalowana) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $("#karta-instalacja").hidden = false;
  if (promptInstalacji) return;
  $("#instrukcja-instalacji").innerHTML = ios
    ? "W Safari dotknij <strong>Udostępnij</strong> (kwadrat ze strzałką) → <strong>Do ekranu początkowego</strong> → <strong>Dodaj</strong>."
    : "W Chrome dotknij <strong>⋮</strong> (prawy górny róg) → <strong>Dodaj do ekranu głównego</strong> albo <strong>Zainstaluj aplikację</strong>.";
}

/* ---------- start ---------- */
let numerRysowania = 0;
async function start() {
  const domy = wczytajDomy();
  const t = new Date();
  $("#dzis").textContent = `${DNI[t.getDay()]}, ${t.getDate()} ${MIES[t.getMonth()]} ${t.getFullYear()}`;
  const h = await harmonogram();
  if (!domy.length) { pokazUstawienia(); return; }
  const dom = aktywnyDom(domy);
  const moje = ++numerRysowania;
  const czyAktualny = () => moje === numerRysowania;  // po szybkim przełączeniu stare wyniki nie nadpiszą nowych
  $("#nazwa").textContent = dom.nazwa;
  document.title = `${dom.nazwa} – Dom`;
  $("#ekran-ustawien").hidden = true;
  $("#ekran-glowny").hidden = false;
  rysujPrzelacznik(domy, dom);
  podpowiedzInstalacji();
  $("#alerty").innerHTML = `<p class="muted">Sprawdzam…</p>`;
  $("#pogoda").innerHTML = `<p class="muted">Sprawdzam…</p>`;
  if (h) rysujWywozy(dom, h); else $("#karta-wywoz").innerHTML = `<p>Brak harmonogramu – połącz się z internetem.</p>`;
  rysujAlerty(dom, czyAktualny);
  rysujPogode(dom, czyAktualny);
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#ekran-glowny").hidden) start(); });
start();

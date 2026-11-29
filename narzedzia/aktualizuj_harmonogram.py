"""Pobiera harmonogramy odbioru odpadów i zapisuje harmonogram.json.

Gminy: Józefów (PDF-y „sektor 1–5”) i Świętajno, pow. olecki (tabele HTML „SEKTOR II – Cichy, …”).
Dane są publiczne. Plik nie zawiera żadnego adresu – dom wybiera użytkownik w aplikacji.
Uruchamiane co tydzień przez GitHub Actions w repozytorium aplikacji.
"""
from __future__ import annotations

import html
import io
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from pathlib import Path

import pdfplumber
import requests

STRONY = [
    "https://www.jozefow.pl/z-zabudowy-jednorodzinnej-6341",
    "https://jozefow.pl/nowe-harmonogramy-odbioru-odpadow-od-wrzesnia-2026-juz-dostepne-7366",
]
RSS = "https://www.jozefow.pl/rss/index.php?lang_id=1&id_group=0"
UA = {"User-Agent": "dom-jozefow-app/1.0 (aktualizacja harmonogramu raz w tygodniu)"}
MIESIACE = {"styczen": 1, "luty": 2, "marzec": 3, "kwiecien": 4, "maj": 5, "czerwiec": 6, "lipiec": 7,
            "sierpien": 8, "wrzesien": 9, "pazdziernik": 10, "listopad": 11, "grudzien": 12}
KOLUMNY = {"zmieszane": "zmieszane", "bio": "bio", "zielone": "zielone", "tworzywa": "segregowane",
           "gabaryty": "gabaryty", "choinki": "choinki", "tekstylia": "tekstylia"}

# Świętajno (pow. olecki, TERYT 281305): strony „Harmonogram odbioru odpadów 20XX” na liście „Gospodarka komunalna”
SWIETAJNO_LISTA = "https://swietajno.pl/wiadomosci/481/lista/5/10"
SWIETAJNO_STALE = ["https://swietajno.pl/wiadomosci/481/wiadomosc/241635/harmonogram_odbioru_odpadow_2026r_"]
FRAKCJE_TABELI = [("zmieszan", "zmieszane"), ("metal", "metale"), ("tworzyw", "metale"), ("bio", "bio"),
                  ("papier", "papier"), ("szklo", "szklo"), ("popiol", "popiol"), ("wielkogabaryt", "gabaryty"),
                  ("gabaryt", "gabaryty"), ("tekstyl", "tekstylia"), ("elektro", "elektro"), ("zielon", "zielone")]


def norm(s: str) -> str:
    s = s.replace("ł", "l").replace("Ł", "L")
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip().lower()


def _wiersze(words: list[dict], tol: float = 4.0) -> list[list[dict]]:
    """Grupuje słowa w wiersze z tolerancją wysokości (nazwa miesiąca i liczby bywają przesunięte o ułamek pt)."""
    rows: list[list[dict]] = []
    for w in sorted(words, key=lambda w: w["top"]):
        if rows and abs(w["top"] - rows[-1][0]["top"]) <= tol:
            rows[-1].append(w)
        else:
            rows.append([w])
    return [sorted(r, key=lambda w: w["x0"]) for r in rows]


def parsuj_pdf(dane: bytes) -> dict[str, list[str]]:
    wynik: dict[str, set[str]] = {}
    with pdfplumber.open(io.BytesIO(dane)) as pdf:
        for page in pdf.pages:
            rok, kolumny = None, {}
            for slowa in _wiersze(page.extract_words()):
                for w in slowa:
                    t = norm(w["text"]).strip("*,")
                    if re.fullmatch(r"20\d\d", t) and w["x0"] < 100:
                        rok = int(t)
                    if t in KOLUMNY:
                        kolumny[KOLUMNY[t]] = (w["x0"] + w["x1"]) / 2
                if not slowa or rok is None or norm(slowa[0]["text"]) not in MIESIACE or len(kolumny) < 3:
                    continue
                mies = MIESIACE[norm(slowa[0]["text"])]
                for w in slowa[1:]:
                    if not re.fullmatch(r"[\d,]+", w["text"]):
                        continue
                    srodek = (w["x0"] + w["x1"]) / 2
                    frakcja = min(kolumny, key=lambda f: abs(kolumny[f] - srodek))
                    for dzien in filter(None, w["text"].split(",")):
                        try:
                            wynik.setdefault(frakcja, set()).add(date(rok, mies, int(dzien)).isoformat())
                        except ValueError:
                            pass
    return {f: sorted(d) for f, d in wynik.items()}


def _tekst(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def _frakcja(naglowek: str) -> str:
    t = norm(naglowek)
    for klucz, nazwa in FRAKCJE_TABELI:
        if t.startswith(klucz) or f" {klucz}" in t:
            return nazwa
    return t[:30]


def parsuj_tabele(strona: str, rok: int) -> dict[str, dict]:
    """{sektor: {"miejscowosci": [...], "daty": {frakcja: [ISO]}}} z tabel HTML."""
    sektory = {}
    tresc = strona[strona.find("<body"):]  # bez <meta description>, które powtarza początek tekstu
    for m in re.finditer(r"<strong>\s*(SEKTOR\s+[IVX\d]+)\s*</strong>(.*?)<table(.*?)</table>", tresc, flags=re.S | re.I):
        nazwa = _tekst(m.group(1)).upper().replace("SEKTOR ", "")
        opis = re.sub(r"^[–\-—]\s*", "", _tekst(m.group(2)))
        miejsc = [x.strip(" .") for x in opis.split(",") if x.strip(" .")]
        wiersze = [[_tekst(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", w, flags=re.S | re.I)]
                   for w in re.findall(r"<tr[^>]*>(.*?)</tr>", m.group(3), flags=re.S | re.I)]
        if not wiersze:
            continue
        kol = [_frakcja(c) for c in wiersze[0][1:]]
        daty: dict[str, set] = {}
        for w in wiersze[1:]:
            mies = MIESIACE.get(norm(w[0]))
            if not mies:
                continue
            for f, kom in zip(kol, w[1:]):
                for d in re.findall(r"\d{1,2}", kom):
                    try:
                        daty.setdefault(f, set()).add(date(rok, mies, int(d)).isoformat())
                    except ValueError:
                        pass
        sektory[nazwa] = {"miejscowosci": miejsc, "daty": {f: sorted(v) for f, v in daty.items()}}
    return sektory


def swietajno(s: requests.Session) -> dict:
    strony = {u: int(re.search(r"(20\d\d)", u).group(1)) for u in SWIETAJNO_STALE}
    lista = s.get(SWIETAJNO_LISTA, timeout=40).text
    for href, tytul in re.findall(r'<a[^>]+href="([^"]*/wiadomosc/\d+/[^"]*)"[^>]*>(.*?)</a>', lista, flags=re.S):
        t = norm(_tekst(tytul))
        r = re.search(r"harmonogram\w* (?:odbioru|wywozu) odpadow.*?(20\d\d)", t)
        if r and "pszok" not in t:
            strony[href] = int(r.group(1))
    rok_teraz = datetime.now(timezone.utc).year
    sektory: dict[str, dict] = {}
    for url, rok in sorted(strony.items(), key=lambda x: x[1]):
        if rok < rok_teraz:
            continue
        for nazwa, sek in parsuj_tabele(s.get(url, timeout=40).text, rok).items():
            cel = sektory.setdefault(nazwa, {"daty": {}})
            cel["miejscowosci"], cel["pdf"] = sek["miejscowosci"], url
            for f, d in sek["daty"].items():
                cel["daty"][f] = sorted(set(cel["daty"].get(f, [])) | set(d))
    for sek in sektory.values():
        sek["do"] = max(d for v in sek["daty"].values() for d in v)
    if len(sektory) < 2:
        raise RuntimeError("nie odczytano sektorów")
    return {"nazwa": "Świętajno (pow. olecki)", "wyszukiwarka": SWIETAJNO_LISTA,
            "wystaw": "rano w dniu odbioru", "sektory": sektory}


def strony_z_rss(s: requests.Session) -> list[str]:
    try:
        root = ET.fromstring(s.get(RSS, timeout=40).content)
    except Exception:  # noqa: BLE001
        return []
    out = []
    for it in root.iter("item"):
        t = norm(it.findtext("title", ""))
        if "harmonogram" in t and "odpad" in t:
            out.append((it.findtext("link") or "").strip())
    return [u for u in out if u]


def main(cel: Path) -> int:
    s = requests.Session()
    s.headers.update(UA)
    pliki = []
    for strona in dict.fromkeys(STRONY + strony_z_rss(s)):
        try:
            html = s.get(strona, timeout=40).text
        except Exception:  # noqa: BLE001
            continue
        for href in re.findall(r'href="([^"]*id_plik=(\d+)[^"]*)"', html):
            pliki.append(int(href[1]))
    najlepsze: dict[str, tuple] = {}
    for pid in sorted(set(pliki)):
        r = s.get(f"https://www.jozefow.pl/files/?id_plik={pid}", timeout=60)
        nazwa = re.search(r'filename="?([^";]+)', r.headers.get("Content-Disposition", ""))
        m = re.search(r"sektor\s*(\d)", norm(nazwa.group(1) if nazwa else ""))
        if not m or not r.content.startswith(b"%PDF"):
            continue
        daty = parsuj_pdf(r.content)
        wszystkie = [d for v in daty.values() for d in v]
        if not wszystkie:
            continue
        klucz = (max(wszystkie), pid)
        if m.group(1) not in najlepsze or klucz > najlepsze[m.group(1)][0]:
            najlepsze[m.group(1)] = (klucz, daty, f"https://www.jozefow.pl/files/?id_plik={pid}")
    stary_plik = json.loads(cel.read_text(encoding="utf-8")) if cel.exists() else {}
    stare_gminy = stary_plik.get("gminy", {})
    # gminy obsługiwane przez aplikację (TERYT gminy -> harmonogram). Błąd jednej gminy zostawia jej stary harmonogram.
    gminy = {}
    if len(najlepsze) == 5:
        gminy["141701"] = {"nazwa": "Józefów", "wyszukiwarka": "https://www.jozefow.pl/harmonogram_odpady/?p=1",
                           "wystaw": "do 7:00",
                           "sektory": {k: {"do": v[0][0], "pdf": v[2], "daty": v[1]} for k, v in sorted(najlepsze.items())}}
    else:
        print(f"Józefów: znaleziono tylko sektory {sorted(najlepsze)} – zostawiam poprzedni harmonogram", file=sys.stderr)
        if "141701" in stare_gminy:
            gminy["141701"] = stare_gminy["141701"]
    try:
        gminy["281305"] = swietajno(s)
    except Exception as e:  # noqa: BLE001
        print(f"Świętajno: {e} – zostawiam poprzedni harmonogram", file=sys.stderr)
        if "281305" in stare_gminy:
            gminy["281305"] = stare_gminy["281305"]
    if not gminy:
        return 1
    dane = {
        "zaktualizowano": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "gminy": gminy,
        "sektory": gminy.get("141701", {}).get("sektory", {}),  # zgodność ze starszą wersją aplikacji (tylko Józefów)
    }
    nowy = json.dumps(dane, ensure_ascii=False, indent=1)
    stary = cel.read_text(encoding="utf-8") if cel.exists() else ""
    if stary and json.loads(stary).get("gminy") == dane["gminy"]:
        print("Harmonogram bez zmian")
        return 0
    cel.write_text(nowy, encoding="utf-8")
    print("Zapisano", cel, {t: {k: v["do"] for k, v in g["sektory"].items()} for t, g in gminy.items()})
    return 0


if __name__ == "__main__":
    raise SystemExit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "harmonogram.json")))

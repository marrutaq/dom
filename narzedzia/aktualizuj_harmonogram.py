"""Pobiera harmonogramy odbioru odpadów dla wszystkich sektorów Józefowa i zapisuje harmonogram.json.

Dane są publiczne (jozefow.pl). Plik nie zawiera żadnego adresu – sektor wybiera użytkownik w aplikacji.
Uruchamiane co tydzień przez GitHub Actions w repozytorium aplikacji.
"""
from __future__ import annotations

import io
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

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
    if len(najlepsze) < 5:
        print(f"Znaleziono tylko sektory {sorted(najlepsze)} – nie nadpisuję pliku", file=sys.stderr)
        return 1
    sektory = {k: {"do": v[0][0], "pdf": v[2], "daty": v[1]} for k, v in sorted(najlepsze.items())}
    dane = {
        "zaktualizowano": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        # gminy obsługiwane przez aplikację (TERYT gminy -> harmonogram). Kolejne gminy dopisuje się tutaj.
        "gminy": {"141701": {"nazwa": "Józefów", "wyszukiwarka": "https://www.jozefow.pl/harmonogram_odpady/?p=1",
                             "sektory": sektory}},
        "sektory": sektory,  # zgodność ze starszą wersją aplikacji (tylko Józefów)
    }
    nowy = json.dumps(dane, ensure_ascii=False, indent=1)
    stary = cel.read_text(encoding="utf-8") if cel.exists() else ""
    if stary and json.loads(stary).get("gminy") == dane["gminy"]:
        print("Harmonogram bez zmian")
        return 0
    cel.write_text(nowy, encoding="utf-8")
    print("Zapisano", cel, {k: v["do"] for k, v in dane["sektory"].items()})
    return 0


if __name__ == "__main__":
    raise SystemExit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "harmonogram.json")))

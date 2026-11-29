# Dom 🏠

Prosta aplikacja na telefon – także dla kilku domów naraz:

- 🗑️ **najbliższy wywóz odpadów** i lista kolejnych terminów (Józefów i gmina Świętajno, pow. olecki),
- ⚡ **planowane wyłączenia prądu** (PGE Dystrybucja) dla wpisanej ulicy,
- ⚠️ **ostrzeżenia IMGW** dla powiatu,
- 🌦️ pogoda na 3 dni i jakość powietrza (Open-Meteo),
- 🏠 **kilka domów**: przełączanie przyciskami u góry albo przesunięciem palca w lewo/prawo.

Dom dodajesz w ⚙️ (ulica, numer, miejscowość). Gminę i położenie aplikacja ustala sama przez wyszukiwarkę adresów
GUGiK. W gminie Świętajno sektor ustala się sam po nazwie wsi, w Józefowie wybierasz go z listy. W innych
miejscowościach działają prąd, ostrzeżenia i pogoda.

Działa w przeglądarce, można ją dodać do ekranu głównego i działa offline. Nie ma kont ani reklam
i niczego nie śledzi. Ustawienia (sektor, ulica) zapisują się tylko w pamięci telefonu.

## Skąd dane

| Dane | Źródło | Jak często |
|---|---|---|
| Harmonogram odpadów | Józefów: PDF-y „sektor 1–5” z [jozefow.pl](https://www.jozefow.pl/harmonogram_odpady/?p=1); Świętajno: tabele na [swietajno.pl](https://swietajno.pl/) | robot sprawdza co poniedziałek (`harmonogram.json`) |
| Wyłączenia prądu | publiczne API PGE Dystrybucja | na żywo przy otwarciu |
| Ostrzeżenia | [IMGW-PIB](https://danepubliczne.imgw.pl/) | na żywo |
| Pogoda, powietrze | [Open-Meteo](https://open-meteo.com/) | na żywo |

Harmonogram zawsze sprawdzaj też na stronie gminy. Aplikacja nie jest oficjalnym serwisem żadnego urzędu.

## Przypomnienia dzień przed wywozem

Strona sama nie wyśle powiadomienia, kiedy jest zamknięta. Przypomnienia o 18:00 dzień przed wywozem przychodzą przez
darmową aplikację [ntfy](https://ntfy.sh/). Wysyła je osobny, prywatny automat.

## Szybka konfiguracja linkiem

- jeden dom w Józefowie: `https://<adres-aplikacji>/#sektor=3&ulica=Nazwa&numer=12&nazwa=Dom`
- kilka domów: `https://<adres-aplikacji>/#domy=<base64url z listy JSON>`, gdzie każdy dom ma pola `nazwa`, `adres`,
  `miejscowosc`, `teryt`, `lat`, `lon` i `sektor`.

Link zapisuje domy w telefonie i znika z paska adresu.

# RS Helper

`vicky_y.json` zawiera ostatni udany odczyt danych postaci `Vicky_y` z RuneScape 3. Pole `updatedAtUtc` podaje czas pobrania. `playerData` zawiera poziomy, XP, statusy questów i punkty questowe. `playerEvents` zawiera ostatnie publiczne zdarzenia z dziennika przygód.

## Strona profilu

[Profil postaci w GitHub Pages](https://zeth888.github.io/rs-helper/) korzysta z [opublikowanego JSON-a](https://zeth888.github.io/rs-helper/vicky_y.json). Otwarta karta sprawdza go co minutę. Plik w repozytorium jest zapasowym odczytem do pierwszej publikacji.

## Odświeżanie danych

GitHub Actions uruchamia skrypt przy zmianach na `main` oraz co cztery godziny. Aby odświeżyć dane na żądanie, w zakładce **Actions** wybierz **Publikuj profil Vicky_y**, a następnie **Run workflow**.

Skrypt pobiera dane z dwóch endpointów [Jagex RuneScape Platform API](https://developer.runescape.com/platform/modules/adventurers-log/index.html). `playerData` otrzymuje parametry `includeSkills=true` i `includeQuests=true`, a `playerEvents` zwraca publiczny dziennik. Nick w obu adresach to `Vicky%20y`, a Jagex zwraca nazwę `Vicky_y`.

Skrypt zapisuje nowy JSON po poprawnym odczycie obu odpowiedzi. Jeśli zaplanowany odczyt się nie powiedzie, poprzednia wersja strony pozostaje dostępna.

## Porównanie postaci

Sekcja [Compare 😈](https://zeth888.github.io/rs-helper/#compare) zestawia dwóch lub trzech graczy. Pola z różnicą pokazują wartość danej postaci pomniejszoną o wartość gracza odniesienia. W widokach 7 i 30 dni porównywane są przyrosty. Tabela questów pokazuje aktualny stan, niezależnie od okresu.

- Poziom rzeczywisty pochodzi z pola `level` API. Poziom wirtualny wynika z XP i kończy się na 120, a dla Invention na 150 według osobnej krzywej. Nazwy i ikony 29 umiejętności pochodzą z [listy umiejętności RS3](https://runescape.wiki/w/Skills), progi z [tabeli XP](https://runescape.wiki/w/Experience/Table). Grafiki gry należą do Jagex. Plik `site/skill-icons.png` zawiera ikony z tej listy w porządku alfabetycznym.
- Odpowiedź wyszukiwarki obejmuje `playerData`, `playerEvents`, `updatedAtUtc` i `history`. Jednostki sprawdzono 6 grudnia 2026 na odczycie Vicky_y. Bieżące `Attack.fine_xp = 54364650` odpowiadało historycznemu `skills.Attack = 5436465` w tym samym momencie. Historię XP interpretuje się bez dodatkowego dzielenia. [Format Jagex Player Data](https://developer.runescape.com/platform/modules/adventurers-log/player-data.html)
- Dla każdej miary aplikacja wybiera najbliższy godzinowo dostępny odczyt z dnia UTC sprzed 7 lub 30 dni względem daty profilu. Pokazuje wykorzystane daty w czasie polskim. Z XP historycznego można wyliczyć poziom wirtualny. Historia API nie zawiera rzeczywistych poziomów ani liczby ukończonych questów. Przeglądarka zachowuje ostatni odczyt dnia dla każdej postaci, do 45 dni z odczytami. Brak danych początkowych lub końcowych pozostawia miarę bez wyniku.
- Rekordy questów są łączone po ID Jagex. Licznik zlicza statusy COMPLETED z tej samej listy, także miniquesty i podquesty. Angielskie nazwy są zachowane w brzmieniu Jagex. Część tytułów na Wiki posiada dodatkowy prefiks serii. [Lista questów](https://runescape.wiki/w/List_of_quests) · [Miniquesty](https://runescape.wiki/w/Miniquests)

Testy interfejsu korzystają z kontrolowanych odpowiedzi API. Uruchom `python tests/compare_ui.py` z zainstalowanymi Python Playwright i Chromium. Zmienna `CHROMIUM` pozwala wskazać plik wykonywalny przeglądarki.

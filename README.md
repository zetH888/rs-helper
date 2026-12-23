# RS Helper

`vicky_y.json` zawiera ostatni udany odczyt danych postaci `Vicky_y` z RuneScape 3. Pole `updatedAtUtc` podaje czas pobrania. `playerData` zawiera poziomy, XP, statusy questów i punkty questowe. `playerEvents` zawiera ostatnie publiczne zdarzenia z dziennika przygód.

## Strona profilu

[Profil postaci w GitHub Pages](https://zeth888.github.io/rs-helper/) korzysta z [opublikowanego JSON-a](https://zeth888.github.io/rs-helper/vicky_y.json). Otwarta karta sprawdza go co 10 minut (karta w tle nie pobiera danych). Plik w repozytorium jest zapasowym odczytem do pierwszej publikacji.

## Odświeżanie danych i trwała historia

Co cztery godziny GitHub Actions pobiera profile postaci zapisanych w `data/tracked-players.json`. Każdy udany odczyt dopisuje datę UTC, XP, poziomy i liczbę ukończonych questów do `data/history/<nick>.json`. Jagex zwraca tylko 20 ostatnich wpisów dziennika przygód, dlatego wpisy Vicky_y są dodatkowo dopisywane do `data/events/vicky_y.json` (tylko dla postaci z listy `EVENT_ARCHIVE` w skrypcie). Strona tego pliku jeszcze nie pokazuje. Najnowszy profil trafia do `data/profiles/<nick>.json`. Dla Vicky_y nadal służy do tego `vicky_y.json`. GitHub Pages publikuje pliki, więc historia jest dostępna po wyczyszczeniu przeglądarki.

Lista jest inicjalizowana nickiem Vicky_y, jedyną postacią z rzeczywistym odczytem w repozytorium. Publiczne wyszukiwanie działa przez istniejący endpoint. Dostępny publiczny odczyt postaci nie daje przeglądarce uprawnienia do zapisania nicku w GitHub.

W zakładce **Actions → Archiwizuj i publikuj profile RS3 → Run workflow** można uruchomić odczyt z `main`. Opcjonalne pole `nick` dodaje jedną postać po potwierdzonym odczycie Jagex. Zmiany kodu publikują ostatnie zapisane dane. Błąd odczytu jednej postaci pozostawia jej poprzednie dane i pozwala zapisać udane odczyty pozostałych. Zadanie zapisu używa tokenu GitHub Actions z uprawnieniem `contents: write` ograniczonym do tego zadania.

## Porównanie postaci

Sekcja [Compare 😈](https://zeth888.github.io/rs-helper/#compare) zestawia dwóch lub trzech graczy. Pola z różnicą pokazują wartość danej postaci pomniejszoną o wartość gracza odniesienia. W widokach 7 i 30 dni porównywane są przyrosty. Tabela questów pokazuje aktualny stan, niezależnie od okresu.

- Poziom rzeczywisty pochodzi z pola `level` API. Poziom wirtualny wynika z XP i kończy się na 120, a dla Invention na 150 według osobnej krzywej. Nazwy i ikony 29 umiejętności pochodzą z [listy umiejętności RS3](https://runescape.wiki/w/Skills), progi z [tabeli XP](https://runescape.wiki/w/Experience/Table). Grafiki gry należą do Jagex. Plik `site/skill-icons.png` zawiera ikony z tej listy w porządku alfabetycznym.
- Odpowiedź wyszukiwarki obejmuje `playerData`, `playerEvents`, `updatedAtUtc` i `history`. Jednostki sprawdzono 6 grudnia 2026 na odczycie Vicky_y. Bieżące `Attack.fine_xp = 54364650` odpowiadało historycznemu `skills.Attack = 5436465` w tym samym momencie. Historię XP interpretuje się bez dodatkowego dzielenia. [Format Jagex Player Data](https://developer.runescape.com/platform/modules/adventurers-log/player-data.html)
- Dla każdej miary aplikacja wybiera odczyt najbliższy 7 lub 30 dniom wstecz od daty profilu, z tolerancją 1 lub 3 dni, bo archiwum miewa przerwy. Bez takiego odczytu nie ma wyniku ani obrazka do udostępnienia. Pokazuje wykorzystane daty w czasie polskim. Z XP historycznego można wyliczyć poziom wirtualny. Historia API nie zawiera rzeczywistych poziomów ani liczby ukończonych questów. Przeglądarka zachowuje ostatni odczyt dnia dla każdej postaci, do 45 dni z odczytami. Brak danych początkowych lub końcowych pozostawia miarę bez wyniku.
- Rekordy questów są łączone po ID Jagex. Licznik zlicza statusy COMPLETED z tej samej listy, także miniquesty i podquesty. Angielskie nazwy są zachowane w brzmieniu Jagex. Część tytułów na Wiki posiada dodatkowy prefiks serii. [Lista questów](https://runescape.wiki/w/List_of_quests) · [Miniquesty](https://runescape.wiki/w/Miniquests)

- **Pojedynek z linkiem.** Adres `?vs=Nick1,Nick2[,Nick3]#compare` otwiera gotowe porównanie, a pasek adresu aktualizuje się po każdym porównaniu. Na górze stoi tablica wyniku (liczba umiejętności z przewagą XP po każdej stronie, remisy, atuty), pod nią ustawienia. Umiejętności są domyślnie posortowane od największej różnicy XP, a remisy są zwinięte w jednej linijce. Przełącznik „Jak w grze” przywraca kolejność z zakładki statystyk.
- **Poziom bojowy, rangi i minigry.** Poziom bojowy wylicza strona z poziomów według [wzoru RS3](https://runescape.wiki/w/Combat_level) (maks. 152). Rangi umiejętności, rangę ogólną i wyniki minigier dodaje Worker z `index_lite.json` HiScores (pole `rank` w `playerData.skills` i obiekt `hiscores`). Strona działa także ze starszą odpowiedzią bez tych pól: wtedy rang i panelu minigier po prostu nie ma.
- **Udostępnianie.** Przycisk „Udostępnij” na profilu i pod wynikiem pojedynku rysuje w przeglądarce obrazek 1200 × 630 w barwach aktywnego stylu i motywu, i podaje link do skopiowania. Na telefonie przycisk „Wyślij…” otwiera systemowe udostępnianie z obrazkiem.

Testy interfejsu korzystają z kontrolowanych odpowiedzi API. Uruchom `python tests/compare_ui.py` z zainstalowanymi Python Playwright i Chromium. Zmienna `CHROMIUM` pozwala wskazać plik wykonywalny przeglądarki.

## Brakujące wymagania questów

Szczegóły questa porównują rzeczywiste poziomy, punkty questowe i statusy gracza z katalogiem `data/quest-requirements.json` pobieranym po rozwinięciu szczegółów. Dla nieukończonych questów poprzedzających widok podaje ich własne braki. Warunki niedostępne w publicznym profilu, przedmioty i wymagania o bardziej złożonych zasadach pojawiają się pod „Sprawdź w grze”. Status gotowości i filtr wciąż korzystają z pola `eligible` Jagex, z wyjątkiem questów sezonowych, które zaczyna się tylko w czasie wydarzenia. Dziennik domyślnie pokazuje questy do zrobienia w kolejności gotowości: rozpoczęte, gotowe do startu, bez danych, zablokowane. Na telefonie stan wymagań i QP są widoczne pod nazwą questa.

Katalog powstał z szablonów `Quest details` na stronach questów i z [Module:Questreq/data](https://runescape.wiki/w/Module:Questreq/data). Zawiera przetworzone dane autorów RuneScape Wiki na licencji [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). Pole `rev` wskazuje rewizję strony Wiki, a `retrievedOn` datę odczytu. W katalogu stosujemy ID Jagex oraz warianty tytułów dla pozycji bez ID.

## Przewodnik, cel i szlak do Quest Cape

Wszystko poniżej jest liczone w przeglądarce z odczytu postaci i z historii odczytów (`site/planner.js`).

- **Przewodnik** pod kartą postaci daje 1–3 rady. Ton zależy od etapu postaci: świeża (poziom całkowity poniżej 500), w drodze albo zmaksowana.
- **Cel** to domyślnie najbliższe 99 albo prawdziwy limit umiejętności powyżej 99, a przy niskich poziomach najbliższa dziesiątka. Własny cel zapisuje się w przeglądarce. Data wynika z tempa z ostatnich 14 dni historii. Przy historii krótszej niż 2 dni albo bez przyrostu karta mówi, że daty nie da się jeszcze podać.
- **Najbliższe awanse**: najpierw umiejętności z co najmniej 75% drogi do następnego poziomu, od najwyższego poziomu. Resztę miejsc dopełnia najwyższy procent. Umiejętności na prawdziwym limicie (99, 110 albo 120, tabela `raisedCaps` w `site/data.js`) są pominięte.
- **Droga do Max Cape** liczy XP do 99 w każdej umiejętności, także w Invention ([wymagania](https://runescape.wiki/w/Max_cape)).
- **Szlak do Quest Cape** liczy brakujące QP i wszystkie questy, także te za 0 QP. Miniquesty i questy sezonowe nie są wymagane, więc nie trafiają do rad (`questKind` w `site/data.js`; nowy quest sezonowy trzeba tam dopisać). „Odblokowuje N” to liczba nieukończonych questów, które wymagają danego questa bezpośrednio lub przez inne questy, według katalogu wymagań Wiki. Świeża postać dostaje questy od najłatwiejszych.
- **Przyrosty** to trzeci widok umiejętności: XP dziś (od ostatniego odczytu sprzed północy czasu polskiego), w 7 i w 30 dni. Gdy historia jest krótsza od okresu, tabela podaje datę początku.

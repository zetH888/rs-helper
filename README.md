# RS Helper

`vicky_y.json` zawiera ostatni udany odczyt danych postaci `Vicky_y` z RuneScape 3. Pole `updatedAtUtc` podaje czas pobrania. `playerData` zawiera poziomy, XP, statusy questów i punkty questowe. `playerEvents` zawiera ostatnie publiczne zdarzenia z dziennika przygód.

## Strona profilu

[Profil postaci w GitHub Pages](https://zeth888.github.io/rs-helper/) korzysta z [opublikowanego JSON-a](https://zeth888.github.io/rs-helper/vicky_y.json). Otwarta karta sprawdza go co 10 minut (karta w tle nie pobiera danych). Plik w repozytorium jest zapasowym odczytem do pierwszej publikacji.

## Odświeżanie danych i trwała historia

Co cztery godziny GitHub Actions pobiera profile postaci zapisanych w `data/tracked-players.json`. Każdy udany odczyt dopisuje datę UTC, XP, poziomy i liczbę ukończonych questów do `data/history/<nick>.json`. Jagex zwraca tylko 20 ostatnich wpisów dziennika przygód, dlatego wpisy śledzonych postaci są dodatkowo dopisywane do `data/events/<nick>.json` (tylko dla postaci z listy `EVENT_ARCHIVE` w skrypcie). Kronika na stronie łączy je z bieżącymi wpisami. Najnowszy profil trafia do `data/profiles/<nick>.json`. Dla Vicky_y nadal służy do tego `vicky_y.json`. GitHub Pages publikuje pliki, więc historia jest dostępna po wyczyszczeniu przeglądarki.

Lista obejmuje postacie Vicky_y i xdeadmou5. Historię pozostałych postaci zapamiętuje tylko przeglądarka. Publiczne wyszukiwanie działa przez istniejący endpoint. Dostępny publiczny odczyt postaci nie daje przeglądarce uprawnienia do zapisania nicku w GitHub.

W zakładce **Actions → Archiwizuj i publikuj profile RS3 → Run workflow** można uruchomić odczyt z `main`. Opcjonalne pole `nick` dodaje jedną postać po potwierdzonym odczycie Jagex. Zmiany kodu publikują ostatnie zapisane dane. Błąd odczytu jednej postaci pozostawia jej poprzednie dane i pozwala zapisać udane odczyty pozostałych. Zadanie zapisu używa tokenu GitHub Actions z uprawnieniem `contents: write` ograniczonym do tego zadania.

## Porównanie postaci

Sekcja [Compare 😈](https://zeth888.github.io/rs-helper/#compare) zestawia dwóch lub trzech graczy. Podsumowanie pokazuje różnice względem lewego gracza z wybranej pary, a umiejętności są narysowane jak przeciąganie liny. Przy trzech graczach pole „Kto przeciąga linę” wybiera parę. Długość paska to XP albo procent drogi do limitu. W widokach 7 i 30 dni porównywane są przyrosty. Tabela questów pokazuje aktualny stan, niezależnie od okresu.

- Poziom rzeczywisty pochodzi z pola `level` API. Poziom wirtualny wynika z XP i kończy się na 120, a dla Invention na 150 według osobnej krzywej. Nazwy i ikony 29 umiejętności pochodzą z [listy umiejętności RS3](https://runescape.wiki/w/Skills), progi z [tabeli XP](https://runescape.wiki/w/Experience/Table). Grafiki gry należą do Jagex. Plik `site/skill-icons.png` zawiera ikony z tej listy w porządku alfabetycznym.
- Odpowiedź wyszukiwarki obejmuje `playerData`, `playerEvents`, `updatedAtUtc` i `history`. Jednostki sprawdzono 6 grudnia 2026 na odczycie Vicky_y. Bieżące `Attack.fine_xp = 54364650` odpowiadało historycznemu `skills.Attack = 5436465` w tym samym momencie. Historię XP interpretuje się bez dodatkowego dzielenia. [Format Jagex Player Data](https://developer.runescape.com/platform/modules/adventurers-log/player-data.html)
- Dla każdej miary aplikacja wybiera odczyt najbliższy 7 lub 30 dniom wstecz od daty profilu, z tolerancją 1 lub 3 dni, bo archiwum miewa przerwy. Bez takiego odczytu nie ma wyniku ani obrazka do udostępnienia. Pokazuje wykorzystane daty w czasie polskim. Z XP historycznego można wyliczyć poziom wirtualny. Historia API nie zawiera rzeczywistych poziomów ani liczby ukończonych questów. Przeglądarka zachowuje ostatni odczyt dnia dla każdej postaci, do 45 dni z odczytami. Brak danych początkowych lub końcowych pozostawia miarę bez wyniku.
- Rekordy questów są łączone po ID Jagex. Licznik zlicza statusy COMPLETED z tej samej listy, także miniquesty i podquesty. Angielskie nazwy są zachowane w brzmieniu Jagex. Część tytułów na Wiki posiada dodatkowy prefiks serii. [Lista questów](https://runescape.wiki/w/List_of_quests) · [Miniquesty](https://runescape.wiki/w/Miniquests)

- **Pojedynek z linkiem.** Adres `?vs=Nick1,Nick2[,Nick3]#compare` otwiera gotowe porównanie, a pasek adresu aktualizuje się po każdym porównaniu. Na górze stoi tablica wyniku (liczba umiejętności z przewagą XP po każdej stronie, remisy, atuty), pod nią ustawienia. Umiejętności są domyślnie posortowane od największej różnicy XP, a remisy są zwinięte w jednej linijce. Przełącznik „Jak w grze” przywraca kolejność z zakładki statystyk.
- **Combat level, rangi i minigry.** Combat level wylicza strona z poziomów według [wzoru RS3](https://runescape.wiki/w/Combat_level) (maks. 152). Rangi umiejętności, rangę ogólną i wyniki minigier dodaje Worker z `index_lite.json` HiScores (pole `rank` w `playerData.skills` i obiekt `hiscores`). Strona działa także ze starszą odpowiedzią bez tych pól: wtedy rang i panelu minigier po prostu nie ma.
- **Udostępnianie.** Przycisk „Udostępnij” na profilu i pod wynikiem pojedynku rysuje w przeglądarce obrazek 1200 × 630 w barwach aktywnego motywu, i podaje link do skopiowania. Na telefonie przycisk „Wyślij…” otwiera systemowe udostępnianie z obrazkiem.

Testy interfejsu korzystają z kontrolowanych odpowiedzi API. Uruchom `python tests/compare_ui.py` z zainstalowanymi Python Playwright i Chromium. Zmienna `CHROMIUM` pozwala wskazać plik wykonywalny przeglądarki.

## Members czy F2P

API Jagexu nie podaje, czy postać ma teraz Members. Dokumentacja mówi, że wpisy w dzienniku gry powstają [tylko z aktywnym Members](https://developer.runescape.com/platform/modules/adventurers-log/player-events.html), ale sprawdzenie klanów F2P 26.12.2026 pokazało świeże wpisy także u kont grających za darmo. Dlatego `site/membership.js` patrzy na skille i questy dla Members:

- **Members:** w ostatnich 30 dniach awans lub XP w skillu dla Members ponad [limit darmowych kont](https://rs.runescape.com/news/19771-what-happens-at-the-end-of-the-free-membership-trial) (poziom 5, a w Construction, Archaeology i Necromancy 20) albo ukończony quest dla Members.
- **raczej Members:** postać ma takie skille lub questy i niedawno grała, ale robiła tylko rzeczy dostępne dla każdego.
- **raczej F2P:** wszystkie skille dla Members mieszczą się w darmowym limicie i żaden quest dla Members nie jest ukończony.
- **nie wiadomo:** postać miała kiedyś Members, ale dawno nie grała.

Postępy z darmowego okresu próbnego (2–12.12.2026) nie liczą się jako dowód. Świeżo kupionego Members nie widać, dopóki postać nie zrobi czegoś tylko dla Members.

Lista questów ma filtr „Tylko F2P”. U postaci „raczej F2P” włącza się sam, a wybór gracza zostaje zapamiętany w przeglądarce dla każdego nicku.

## Brakujące wymagania questów

Kliknięcie questa na liście otwiera kartę questa (`site/quest-card.js`): jedno okno bez rozwijanych sekcji. Porównuje ona rzeczywiste poziomy, punkty questowe i statusy gracza z katalogiem `data/quest-requirements.json` i rysuje całą drogę do questa: jako gwiazdozbiór. Zielone gwiazdy można robić od razu, liczba przy gwieździe mówi, ilu poziomów brakuje, a cel stoi na górze. Pod mapą są wybrany krok i brakujące poziomy z dopiskiem, który quest ich wymaga. Quest z drogi otwiera się w tym samym oknie, z powrotem do poprzedniego. Warunki niedostępne w publicznym profilu i wymagania o bardziej złożonych zasadach pojawiają się pod „Sprawdź w grze”. Status gotowości i filtr wciąż korzystają z pola `eligible` Jagex, z wyjątkiem questów sezonowych, które zaczyna się tylko w czasie wydarzenia. Dziennik domyślnie pokazuje questy do zrobienia w kolejności gotowości: rozpoczęte, gotowe do startu, bez danych, zablokowane. Na telefonie stan wymagań i QP są widoczne pod nazwą questa.

Katalog powstał z szablonów `Quest details` na stronach questów i z [Module:Questreq/data](https://runescape.wiki/w/Module:Questreq/data). Zawiera przetworzone dane autorów RuneScape Wiki na licencji [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). Pole `rev` wskazuje rewizję strony Wiki, a `retrievedOn` datę odczytu. Listy przedmiotów i questy poprzedzające odświeża `python scripts/refresh_quest_catalog.py`; poziomy i warunki opisowe zostają bez zmian, a skrypt tylko wypisuje różnice. Warunki, które profil rozstrzyga (np. ukończony Priest in Peril przy wejściu do Morytanii), strona pomija (`conditionMet`).

Jagex cofa status Dimension of Disaster, gdy gracz ją powtarza. Strona rozpoznaje to po nadwyżce Quest Points nad sumą z ukończonych questów (`playerQuests` w `site/data.js`). W katalogu stosujemy ID Jagex oraz warianty tytułów dla pozycji bez ID.

## Menu i wygląd

Zakładki profilu i sekcje na stronie mają tę samą kolejność: Profil, Wyprawa, Questy, Skille, Historia XP, Kronika, Minigry. Nowa sekcja musi trafić w to samo miejsce w `index.html` (menu i treść) i w `order` w `skin-rs3.css`. Przycisk „Wygląd” otwiera okno z motywem kolorów i ramą karty postaci (`openLook` w `app.js`).

## Wyprawa, karty umiejętności, Kronika i Gablota

Wszystko poniżej jest liczone w przeglądarce z odczytu postaci, z historii odczytów i z katalogu questów.

- **Wyprawa** (`site/expeditions.js`): gracz wybiera cel, a strona pokazuje jeden następny krok, brakujące poziomy i drogę do celu. Cele questowe są w `questExpeditions`; każdy ma quest końcowy (`root`) i nagrodę sprawdzoną na Wiki. Wyprawę zleca postać (`patrons`) tylko wtedy, gdy gracz ukończył jej questa. Dowolny poziom ustawia się w karcie umiejętności.
- **Plecak** (część karty questa, `site/quest-card.js`): lista przedmiotów na questa do odhaczania na telefonie. Listy pochodzą z katalogu wymagań, a niejednoznaczne wpisy mają ręczne poprawki w `packFixes`.
- **Karta umiejętności** (`site/skill-card.js`): dotknięcie umiejętności otwiera drogę do 99 i prawdziwego limitu (tabela `raisedCaps` w `site/data.js`), questy, które ten poziom blokuje, i przycisk ustawiający wyprawę.
- **Animacje** (`site/motion.js`, `site/motion.css`): płynne przejścia między widokami, liczby i paski rosnące od zera oraz rysowany wykres. Każdą część wyłącza się osobno w `motionParts`. Przy systemowym ograniczeniu ruchu strona ich nie uruchamia.
- **Kronika** (`site/chronicle.js`): „Gdy Cię nie było…” porównuje odczyt z ostatnią wizytą w tej przeglądarce (przerwa co najmniej 30 minut). Rozdziały powstają z wpisów dziennika: polowania, Daemonheim, questy, serie i okrągłe poziomy. Dla Vicky_y dochodzą wpisy z `data/events/`. Pełny dziennik jest pod spodem.
- **Gablota peleryn i metal** (`site/capes.js`): zdobyte peleryny i jedna następna. Peleryny (99, master cape, Max Cape, Quest Cape) mają grafiki z gry pobrane z [RuneScape Wiki](https://runescape.wiki/w/Cape_of_Accomplishment) i zmniejszone do `site/capes/`; należą do Jagex. Gdy grafiki brakuje, strona pokazuje własny rysunek SVG. Max Cape to 99 w każdej umiejętności, także w Invention ([wymagania](https://runescape.wiki/w/Max_cape)). Rama karty postaci ma metal według średniego poziomu umiejętności; przycisk na karcie ją wyłącza. Portret postaci pochodzi z serwera Jagex, a gdy się nie wczyta, zostaje inicjał.
- **Ty kontra Ty i lina** (`site/rope.js`): „Ty kontra Ty” porównuje XP z ostatnich 7 albo 30 dni z poprzednim, równie długim okresem tej samej postaci. Przycisk pojawia się, gdy historia obejmuje oba okresy. Tak samo narysowany jest pojedynek graczy: jeden wiersz na umiejętność, dokładne liczby po dotknięciu.
- **Najbliższe awanse**: najpierw umiejętności z co najmniej 75% drogi do następnego poziomu, od najwyższego poziomu. Resztę miejsc dopełnia najwyższy procent. Umiejętności na prawdziwym limicie są pominięte.
- **Szlak do Quest Cape** liczy brakujące QP i wszystkie questy, także te za 0 QP. Miniquesty i questy sezonowe nie są wymagane (`questKind` w `site/data.js`; nowy quest sezonowy trzeba tam dopisać). „Odblokowuje N” to liczba nieukończonych questów, które wymagają danego questa bezpośrednio lub przez inne questy.
- **Przyrosty** to drugi widok umiejętności: XP dziś (od ostatniego odczytu sprzed północy czasu polskiego), w 7 i w 30 dni. Gdy historia jest krótsza od okresu, tabela podaje datę początku.

- **Ostatnio sprawdzane postacie** (`site/recent.js`): do 8 postaci, których profil się wczytał, od najnowszej. Lista stoi pod wyszukiwarką i w formularzu pojedynku. Zapisuje ją tylko przeglądarka (`rs-helper:recent`).

Wybrana wyprawa, odhaczone przedmioty, ostatnia wizyta i wyłącznik metalu są zapisane tylko w przeglądarce (`rs-helper:expedition|pack|visit:<nick>`, `rs-helper:metal`).

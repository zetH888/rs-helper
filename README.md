# RS Helper

`vicky_y.json` zawiera ostatni udany odczyt danych postaci `Vicky_y` z RuneScape 3. Pole `updatedAtUtc` podaje czas pobrania. `playerData` zawiera poziomy, XP, statusy questów i punkty questowe. `playerEvents` zawiera ostatnie publiczne zdarzenia z dziennika przygód.

## Strona profilu

[Profil postaci w GitHub Pages](https://zeth888.github.io/rs-helper/) korzysta z [opublikowanego JSON-a](https://zeth888.github.io/rs-helper/vicky_y.json). Otwarta karta sprawdza go co minutę. Plik w repozytorium jest zapasowym odczytem do pierwszej publikacji.

## Odświeżanie danych

GitHub Actions uruchamia skrypt przy zmianach na `main` oraz co cztery godziny. Aby odświeżyć dane na żądanie, w zakładce **Actions** wybierz **Publikuj profil Vicky_y**, a następnie **Run workflow**.

Skrypt pobiera dane z dwóch endpointów [Jagex RuneScape Platform API](https://developer.runescape.com/platform/modules/adventurers-log/index.html). `playerData` otrzymuje parametry `includeSkills=true` i `includeQuests=true`, a `playerEvents` zwraca publiczny dziennik. Nick w obu adresach to `Vicky%20y`, a Jagex zwraca nazwę `Vicky_y`.

Skrypt zapisuje nowy JSON po poprawnym odczycie obu odpowiedzi. Jeśli zaplanowany odczyt się nie powiedzie, poprzednia wersja strony pozostaje dostępna.

# Worker RS Helper

Worker obsługuje `GET /api/player?nick=Vicky_y`. Zwraca `playerData`, `playerEvents`, `hiscores` i datę `updatedAtUtc` w ISO 8601. Umiejętności w `playerData.skills` mają `level`, `fine_xp` i, gdy Jagex ją podaje, `rank`. Obiekt `hiscores` zawiera `overall` (`rank`, `level`, `xp`) i listę `activities` (`id`, `name`, `rank`, `score`); brak rangi to `null`. Klucz cache to `player-v2`, więc po wdrożeniu nie wracają odpowiedzi bez tych pól. Statystyki pochodzą z Jagex Hiscores, a questy i zdarzenia z Adventurer’s Log. Gdy postaci nie ma w HiScores, skille też pochodzą z Adventurer’s Log, a `hiscores` to `null`. Trwałe archiwum XP publikuje GitHub Pages w `data/history/`.

## Uruchomienie lokalne

```sh
cd worker
node --test
npm exec --yes --package=wrangler@4.171.0 -- wrangler dev --var ALLOW_LOCALHOST:true
```

```sh
curl -i -H 'Origin: https://zeth888.github.io' 'http://localhost:8787/api/player?nick=Vicky_y'
curl -i -X OPTIONS -H 'Origin: http://localhost:8000' 'http://localhost:8787/api/player'
```

Do testów jednostkowych wystarcza Node.js 24. Testy korzystają z dwóch skróconych, zanonimizowanych próbek odpowiedzi oraz z atrap serwerów Jagex, Cache API i Rate Limiting. Workflow dodatkowo uruchamia lokalny proces Wranglera i sprawdza jego odpowiedzi HTTP.

## Kontrakt

| HTTP | `error` | Znaczenie |
| --- | --- | --- |
| 400 | `invalid_name` | Nick musi zawierać 1–12 znaków z dozwolonego zestawu i co najmniej jedną literę lub cyfrę. |
| 404 | `player_not_found` | Hiscores nie znajduje postaci lub jej statystyki nie wykazują jeszcze XP. |
| 403 | `profile_private` | Jagex jawnie oznaczył profil jako prywatny. |
| 429 | `rate_limited` | Limit Workera lub Jagex został przekroczony. |
| 502 | `upstream_error` | Jagex zwrócił błąd albo nieczytelną odpowiedź. |
| 504 | `upstream_timeout` | Odczyt Jagex przekroczył limit czasu. |

Hiscores rozstrzyga dostępność publicznych statystyk. Jagex używa `PLAYER_NOT_FOUND` także dla danych dziennika ukrytych przed publicznym odczytem. Gdy Hiscores nadal zwraca statystyki, Worker może udostępnić je bez questów lub bez zdarzeń. [Kody odpowiedzi Jagex](https://developer.runescape.com/platform/modules/adventurers-log/index.html#error-codes)

Trzy niezależne żądania mają wspólny limit ośmiu sekund. Cache API przechowuje sukcesy przez pięć minut, a błędy Jagex przez 45 sekund w danej lokalizacji Cloudflare. `X-Cache` informuje o wyniku `HIT`, `MISS` lub `BYPASS`. Odpowiedź do przeglądarki używa `Cache-Control: no-store`, żeby aktualność kontrolował cache Workera.

Produkcyjny CORS dopuszcza `https://zeth888.github.io`. `ALLOW_LOCALHOST=true` służy wyłącznie do lokalnych testów. Binding `PLAYER_LIMIT` ustawia 30 żądań na minutę na adres IP w danej lokalizacji Cloudflare. Numer `namespace_id` powinien być unikalny w obrębie konta. Obserwowalność jest wyłączona w konfiguracji i kod nie loguje nicków. [Rate Limiting API](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Wdrożenie

Po zalogowaniu do Cloudflare przez `wrangler login` uruchom `npm exec --yes --package=wrangler@4.171.0 -- wrangler deploy` w katalogu `worker`. Sprawdź adres `workers.dev` z nagłówkiem `Origin`, kod odpowiedzi i przejście `X-Cache` z `MISS` na `HIT`. Skonfiguruj frontend dopiero po tych próbach.

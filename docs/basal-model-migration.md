# Klasyfikator Basal

## Aktualny wybór: oficjalny Basal 2.0 Mini 1,5B Q5_K_M

Domyślny model to oficjalny artefakt
`Remek/basal-2.0-mini-GGUF/basal-2.0-mini-Q5_K_M.gguf`, rewizja
`9926cd8a62e7e65cba57aaab51d56c18b38f0a6b`. Rozmiar: 1 168 136 320 bajtów,
SHA-256: `9865d535e7497f5195a17292808d50969757ab390a5e8fbda5e9c17a3361f0b5`.
Lokalna referencja DMR: `zglosto/basal-2.0-mini:q5_k_m`, kontekst 4096 tokenów.

`scripts/prepare-basal-dmr.sh` pobiera ten plik bez przeliczania wag, sprawdza SHA-256
i rozmiar oraz pakuje go lokalnie. Nie wymaga Pythona, BF16, konwertera ani własnej
kwantyzacji. Zweryfikowany plik jest zachowany w `.local-models/`. Bazowy profil
LLM nadal jest wyłączony; profil lokalny i przykłady środowiska wskazują Mini Q5.

Adapter nadal odczytuje decyzję z opcji A/B i zwraca `confidence: null` — nie
utożsamiamy surowego rozkładu z pewnością skalibrowaną na zgłoszeniach mieszkańców.
Oficjalny status pliku Q5 nie jest certyfikacją naszego zastosowania.

### Weryfikacja Mini Q5

Test 2026-11-14, DMR 1.2.9 / llama.cpp b9879, CPU na Apple M4 Pro, ten sam zestaw
30 syntetycznych polskich zgłoszeń. Obie kolejności opcji: łącznie 60 wywołań.
Wynik: **30/30 w każdej kolejności**, bez fallbacków, fałszywych alarmów,
pominiętych alarmów i różnic po zamianie opcji. W kolejności aplikacji p50 wyniosło
153 ms, p95 164 ms. Model był rozgrzany, pomiar sekwencyjny; nie jest to estymacja
jakości produkcyjnej ani test przepustowości.

Dla Mini zwiększono okno `logprobs` z 20 do 100. W próbie z 20 słabsza opcja wypadła
poza okno w dwóch odwróconych przypadkach (zaobserwowano pozycję 26), co słusznie
uruchamiało ścisły fallback. Odczyt 100 rozwiązał oba przypadki bez zmiany logitów,
próbkowania ani wymogu obecności obu kodów. Nadal nie zgadujemy brakującej opcji.

Rzeczywisty adapter aplikacji przeszedł 5 próbek z maksymalnym czasem 371 ms
przy limicie 5000 ms. Pierwsza próba przed rozgrzaniem modelu również przeszła
(max 1519 ms). Przeszło 60 testów gatewaya, typecheck gatewaya, integracji i skryptów,
build gatewaya, lint oraz walidacja Compose i konfiguracji klastra.
Pełnego stosu HTTP/mTLS/Redis nie uruchamiano ponownie.

[Dowód Mini Q5](evidence/basal-mini-q5-2026-11-14.json).

```bash
./scripts/prepare-basal-dmr.sh
BASAL_BENCHMARK_MODEL=zglosto/basal-2.0-mini:q5_k_m \
BASAL_BENCHMARK_VARIANT=basal-2.0-mini \
BASAL_BENCHMARK_URL=http://127.0.0.1:12434/engines/llama.cpp/v1 \
BASAL_BENCHMARK_TIMEOUT_MS=5000 \
BASAL_BENCHMARK_OUTPUT=/tmp/basal-mini-q5.json \
bun scripts/benchmark-basal.ts
```

[Oficjalny plik i walidacja autora](https://huggingface.co/Remek/basal-2.0-mini-GGUF).

## Protokół aplikacji

Basal odczytuje decyzję z logitów kodów opcji po dokładnym szablonie modelu i prefillu
`{"answer": "`. DMR otrzymuje `POST /v1/completions`, pojedynczy token oraz logprobs.
Gateway wybiera pomiędzy kodami A/B, niezależnie od wylosowanego tekstu. Brak obu
kodów lub niepoprawne liczby oznaczają `invalid_response`. Opis mieszkańca stanowi
dane; adres i miasto nie są wysyłane do modelu.

Zewnętrzny adapter OpenAI używa kontraktu JSON. Backend i klienci otrzymują w obu
przypadkach `municipal`, `emergency` albo kontrolowany fallback.

Źródła:

- [modele i wydania Basal](https://github.com/rkinas/basal/tree/v2.8.0);
- [protokół FORMAT2](https://github.com/rkinas/basal/blob/v2.8.0/docs/FORMAT2.md);
- [oficjalne pliki Basal 2.0 Mini](https://huggingface.co/Remek/basal-2.0-mini-GGUF).

## Prywatna diagnostyka klasyfikacji

Gateway zapisuje surowy rozkład odczytany z kodów A/B jako diagnostykę wewnętrzną.
`confidence` pozostaje `null` (brak kalibracji dla naszych zgłoszeń). Pola bazy:

| Kolumna                   | Znaczenie                                                               |
| ------------------------- | ----------------------------------------------------------------------- |
| `llm_confidence_raw`      | Większa z dwóch surowych wartości po softmax A/B                        |
| `llm_p_emergency_raw`     | Surowy wynik opcji `emergency`, niezależnie od wybranej klasy           |
| `llm_model_id`            | Referencja modelu podana w żądaniu DMR                                  |
| `llm_model_revision`      | Digest SHA-256 faktycznie obsłużonego pakietu OCI DMR                   |
| `llm_prompt_version`      | Wersja pytania, opcji i sposobu budowania promptu                       |
| `llm_latency_ms`          | Czas od rozpoczęcia klasyfikacji w gatewayu do odczytu odpowiedzi, w ms |
| `llm_calibration_version` | Wersja zastosowanej kalibracji; obecnie `NULL`                          |

Digest pakietu pochodzi z odpowiedzi DMR (`model`, ścieżka bundle), a nie z nazwy
tagu ani założenia o zawartości lokalnego magazynu. Nie jest tym samym identyfikatorem
co SHA-256 pliku GGUF. Jeśli serwer nie podaje rozpoznawalnego digestu, rewizja jest
`NULL`. Wersję promptu `municipal-emergency-v1` należy zmienić wraz ze zmianą pytania,
znaczenia opcji, ich kolejności lub szablonu. Sama zmiana modelu jest identyfikowana
osobno przez jego referencję i digest.

Wynik backendu rozdziela publiczny kontrakt klasyfikacji od prywatnej diagnostyki.
Pola są zapisywane przy `INSERT INTO incydenty`; nie są dodawane do DTO odpowiedzi
ani endpointów listowania, także administracyjnych. Frontend pozostaje bez zmian.
Nie wprowadzono progów confidence ani zmiany decyzji klasyfikatora. Niepoprawna
opcjonalna diagnostyka jest pomijana bez odrzucenia prawidłowej klasyfikacji.

Przy fallbacku oba surowe wyniki są `NULL`. Jeśli gateway zdołał ustalić czas i znaną
konfigurację, te metadane mogą pozostać zapisane; przy awarii transportu do gatewaya
cała diagnostyka jest `NULL`. Starsze rekordy i zewnętrzne modele bez tego protokołu
również mają `NULL`, a nie wymyślone wartości historyczne.

Aktualny schemat od zera zawiera te kolumny i ograniczenia w
`database/init-scripts/03-create-dbtables.sql`. Aplikacja nie jest jeszcze wdrożona,
więc usunięto wszystkie historyczne migracje schematu. Inicjalizacja pustej bazy
tworzy od razu docelową tabelę, trigger provisioningu i uprawnienia runtime.
Wyniki muszą należeć do [0,1], tworzyć spójną
parę i nie mogą występować dla fallbacków; czas nie może być ujemny.

Surowy wynik nie jest miarą trafności. Do sprawdzania jakości potrzebna jest także
próbka zgłoszeń z prawidłową klasą potwierdzoną przez człowieka; workflow zbierania
etykiet oraz dopasowanie kalibracji pozostają kolejnym etapem. Obecna zmiana dostarcza
prywatny materiał diagnostyczny bez wpływu na mieszkańca.

### Weryfikacja prywatnego zapisu

[Dowód aktualnej inicjalizacji od zera](evidence/database-fresh-init-2026-11-14.json)
potwierdza także provisioning kont oraz uprawnienia runtime przez PgBouncera.

Przeszło 75 testów kontraktów, 66 gatewaya, 136 backendu (3 pominięte) oraz
3 testy rzeczywistego PostgreSQL uruchamianego od zera: automatyczna inicjalizacja
schematu bez migracji, zapis diagnostyki, zakresy wartości, fallbacki, niepoprawne metadane
oraz zapis przez rolę backendu i odmowa odczytu przez rolę auth. Typecheck i build tych trzech
workspace również przeszły. Testy HTTP backendu uruchomiono z dostępem do lokalnych
portów testowych.

Osobny test ręczny wykonał rzeczywistą inferencję DMR dla obu klas, serializację
wyniku gatewaya, normalizację backendu i `PostgresIncidentAdapter.createIncident`
z rzeczywistym klientem `pg`. Zapytania `INSERT` i `SELECT` wykonywały się w
jednorazowym PostgreSQL. Sprawdzono zapis siedmiu pól oraz brak diagnostyki w
odpowiedziach create/list. Po teście kontener usunięto. Transport HTTP/mTLS/Redis
między usługami w tym teście nie był uruchamiany; dotychczasowych baz nie zmieniano.

[Dowód rzeczywistego zapisu](evidence/basal-private-diagnostics-2026-11-14.json).
Przykłady zapytań analitycznych są w [README bazy](../database/README_DATABASE.md).

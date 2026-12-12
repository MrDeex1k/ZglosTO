# Faza 12 — runbook wykonania i dowodów

## Bezpieczne poziomy

Kontrole statyczne i odczyt hosta:

```bash
bun run phase12:static
PHASE12_HOST_KIND=local-development bun run phase12:host
bun run phase12:dmr
```

Prawdziwy DNS, zaufany certyfikat publiczny, HSTS, hybrydową wymianę kluczy `X25519MLKEM768`
(dla CDN/public, opcjonalnego hosta uploadu i bezpośredniego originu) oraz publiczne sondy
sprawdza:

```bash
PHASE12_PUBLIC_BASE_URL=https://zglosto.example.org \
PHASE12_UPLOAD_ORIGIN=https://uploads.zglosto.example.org \
PHASE12_ORIGIN_CONNECT_HOST=203.0.113.20 \
PHASE12_REQUIRE_PQC=1 bun run phase12:edge
```

Dla wewnętrznych odcinków TLS 1.3 (PgBouncer przez STARTTLS, PostgreSQL, RabbitMQ, RustFS,
Backend, Frontend, Authorization mTLS i LLM Gateway) wykonaj odczytową weryfikację bez zmiany
wdrożenia:

```bash
PHASE12_TRANSPORT_TARGETS_FILE=/etc/zglosto/pqc-transport-targets.json \
  bun run phase12:pqc:transport
```

Testy integracyjne usuwają wyłącznie izolowane projekty i wolumeny o nazwach Fazy 12,
ale celowo niszczą dane wewnątrz nich. Wymagają jawnej zgody:

```bash
PHASE12_ALLOW_DESTRUCTIVE=1 bun run phase12:integration:recommended
PHASE12_ALLOW_DESTRUCTIVE=1 bun run phase12:load
PHASE12_ALLOW_DESTRUCTIVE=1 bun run phase12:observability
```

Brama `phase12:integration:minimal` wymaga osobnego wariantu testowego z wyłączonym LLM.
`local-all` pomija tę bramę i uruchamia wariant z Redisem oraz test obciążeniowy.

Lokalny pomiar zasobów uruchamia izolowane scenariusze i próbkuje `docker stats`.
Pomiar używa lokalnego Redisa, którego wymaga wspólna ochrona przed replay aktywnego
gatewaya. Profil `minimal` dodatkowo mierzy rzeczywisty Docker Model Runner. Wszystkie
profile pomijają statystyki `model_runner_stub`. Wynik wymaga poprawnego zakończenia
monitora po przebiegu oraz raportu `resources.json` z próbkami tego projektu.

```bash
PHASE12_ALLOW_DESTRUCTIVE=1 bun run phase12:resources:minimal
PHASE12_ALLOW_DESTRUCTIVE=1 bun run phase12:resources:recommended
PHASE12_ALLOW_DESTRUCTIVE=1 bun run phase12:resources:observability
```

Raporty trafiają do `.state/phase-12/resources/`. Są podstawą wstępnego sizingu, ale wynik
macOS/ARM64 z OrbStack nie zastępuje certyfikacji Ubuntu/AMD64 i nie obejmuje narzutu demona
Dockera, cache systemu plików ani hosta. Izolowany sizing podnosi limity zapisu wyłącznie
wewnątrz projektu testowego, aby mierzyć przepustowość zamiast ponownie testować osobną
bramkę rate limitingu.

`phase12:load` wysyła zdjęcie z każdym zgłoszeniem. Raport `load-incident-write.json`
zawiera identyfikatory zgłoszeń i zdjęć użyte do sprawdzenia zakończenia odpowiadających
im zadań, zapisu WebP i usunięcia oryginałów.

`phase12:dmr` sprawdza klasy obu rodzajów zgłoszeń bezpośrednio na adapterze DMR.
Do osobnego pomiaru prywatnego transportu uruchom
`PHASE12_LOAD_SCENARIO=llm bun scripts/phase12-load-test.ts` z sieci, która ma dostęp
do gatewaya, z tymi samymi zmiennymi `LLM_GATEWAY_*` i plikami mTLS/HMAC co backend
oraz po zbudowaniu jego pakietów workspace. Test wymaga odpowiedzi modelu z oczekiwaną
klasą i zalicza fallback jako nieudaną próbę.

Aktualny wynik, wymagania per konfiguracja oraz reguły interpretacji zawiera
[raport lokalnego sizingu](phase-12-local-resource-sizing.md).

Godzinny soak wykonuje się przeciwko już działającemu wdrożeniu akceptacyjnemu:

```bash
PHASE12_BASE_URL=https://zglosto.example.org bun run phase12:soak
```

Dowody trafiają do prywatnego `.state/phase-12/<UTC>/`. Nie zawierają sekretów i nie są
commitowane.

## Produkcyjny host akceptacyjny

Na natywnym Ubuntu Server:

```bash
PHASE12_HOST_KIND=ubuntu-production \
PHASE12_EVIDENCE_FILE=/var/lib/zglosto-compose/evidence/host.json \
  node scripts/phase12-host-audit.ts
```

Następnie, na czystym zatwierdzonym tagu:

```bash
bun run build:production --version <tag>
PRODUCTION_ENV_FILE=/etc/zglosto/production.env \
  ./scripts/production-compose.sh validate

PHASE12_ALLOW_DESTRUCTIVE=1 \
PHASE12_HOST_KIND=ubuntu-production \
PRODUCTION_GATE_RESTORE=1 \
  bun run phase12:production
```

Ostatnie polecenie może wykonać restore i wolno je uruchamiać wyłącznie na stagingu albo
w zatwierdzonym oknie utrzymaniowym.

## Dowody wymagane do zamknięcia

- raport hosta Ubuntu;
- dokładny tag/revision i manifest ośmiu obrazów;
- wynik kontroli źródeł, zależności i kontraktów docelowych obrazów;
- log instalacji obu profili;
- publiczny certyfikat oraz test DNS/HTTPS bez prywatnego klucza w raporcie;
- wynik DMR z Basal 2.0 Mini 1,5B Q5_K_M;
- backup przechowywany poza hostem oraz udany restore;
- pomiary RPO i RTO;
- test upgrade, błędu kandydata i restartu hosta;
- testy awarii zależności i transportu;
- raport public-read, distributed incident-write, media backlog i 60-minutowy soak; realny
  DMR jest mierzony na prywatnej granicy, ponieważ klasyfikator nie ma publicznego endpointu;
- zaakceptowane wartości PgBouncera i limitów kontenerów;
- podpis operatora z datą.

## Interpretacja awarii

Redis może dać kontrolowany stan `degraded`, ale publiczny odczyt i lokalny rate limiting
muszą działać. LLM może zwrócić fallback, ale zgłoszenie musi zostać przyjęte. Niedostępny
RabbitMQ zatrzymuje publikację outboxa bez utraty rekordu, a po powrocie kolejki rekord jest
publikowany. Niedostępny RustFS może zablokować zapis zdjęcia, lecz nie może uszkodzić już
przechowywanych metadanych. Awaria PostgreSQL/PgBouncera powoduje `not ready` i nie może
prowadzić do potwierdzenia niezapisanego zgłoszenia.

Wewnętrzne certyfikaty są krótkotrwałe. Odwołanie awaryjne jest realizowane przez wymianę
CA/certyfikatów i kontrolowany recreate, ponieważ usługi Node nie polegają na zewnętrznym
OCSP. Test musi potwierdzić odrzucenie starej CA po rotacji.

## K3s

K3s rozpoczynamy dopiero po podpisaniu certyfikacji Compose. Import lokalnych obrazów opisuje
`docs/k3s-local-images-handoff.md`. Rozbudowany Kubernetes pozostaje zamrożony.

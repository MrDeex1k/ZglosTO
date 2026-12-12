# Bezpieczeństwo transportu między usługami i PostgreSQL

## Status decyzji

Kontrakt został zaakceptowany 2026-07-18 jako ADR-029. Kroki 6-10 Fazy 5 wdrożyły lokalną
hierarchię certyfikatów, jedyny listener Authorization mTLS na porcie `9956`, osobnych
klientów backendu i Nginx oraz healthcheck mTLS. Listener HTTP `9955` nie istnieje.
Kroki 11-14 wdrożyły TLS 1.3 na obu odcinkach PgBouncera, `verify-full` dla bezpośrednich
operacji bazodanowych, negatywne testy certyfikatów i pełną integrację. Produkcyjne zarządzanie
certyfikatami oraz powtórzenie testów w profilach Compose, Kubernetes i K3s pozostają
w Fazach 9 i 12.

## Hybrydowa wymiana kluczy TLS i gotowość PQC

Wszystkie produkcyjne odcinki TLS 1.3 obsługują i preferują hybrydową wymianę kluczy
`X25519MLKEM768` (IETF RFC 10024, łączącą klasyczne X25519 z NIST FIPS 203 ML-KEM-768)
z zachowaniem klasycznego fallbacku (`X25519`, `P-256`) dla starszych klientów (w tym
starszych urządzeń mobilnych):

- **Brzeg publiczny i za ingressem:** produkcyjny Nginx (`nginx:1.31.10`, OpenSSL 3.5.9)
  używa `TLSv1.3` i `X25519MLKEM768` na listenerze publicznym (`8443`), hoście `uploads.*`
  oraz wewnętrznym listenerze K8s (`1235 ssl`). Traefik w K8s/K3s wymusza `VersionTLS13`
  zarówno na publicznym `TLSOption/public-tls13`, jak i na odcinku `Traefik -> Nginx`
  przez `ServersTransport/nginx-internal-tls13` z weryfikacją certyfikatu serwera `nginx`
  (`insecureSkipVerify: false`, `rootCAs: zglosto-nginx-server-tls`), dziedzicząc hybrydowe
  grupy Go.
- **Proxy -> aplikacja i magazyn mediów (profil produkcyjny):**
  - `nginx -> backend:3000` (NestJS HTTPS `TLSv1.3`, `X25519MLKEM768`, certyfikat
    `backend-server` z Service CA, zweryfikowany healthcheck `dist/nest/health/healthcheck.js`);
  - `nginx -> frontend:8080` (statyczny Nginx `TLSv1.3`, `X25519MLKEM768`, certyfikat
    `frontend-server` z Service CA);
  - `nginx (uploads.*) -> rustfs:9000` (zweryfikowany `TLSv1.3` + `X25519MLKEM768`,
    `proxy_ssl_name rustfs` przy zachowaniu nagłówka `Host` dla podpisów SigV4);
  - `backend / media_worker / storage_provision -> rustfs:9000` (`https://rustfs:9000` z
    `S3_TLS_CA_PATH`, `rc --ca-bundle` oraz healthcheck `curl --cacert`; w `NODE_ENV=production`
    `S3_ENDPOINT` i `S3_PUBLIC_ENDPOINT` zawsze wymagają `https://`).
- **Usługi wewnętrzne i dane:** `authorization` mTLS, `llm_gateway` mTLS, KEDA HTTP
  Interceptor (`TLSv1.3`), RabbitMQ `4.4.1` (Erlang/OTP 29 + OpenSSL 3.5.10, `x25519mlkem768`
  jako pierwsza grupa w `ssl:groups()`), PgBouncer `1.26.1` (OpenSSL 3.5.8) oraz
  PostgreSQL `19.0` (`ssl_min_protocol_version=TLSv1.3`, `ssl_groups=X25519MLKEM768:...`).

### Egzekwowalna weryfikacja na stagingu (bez zmiany wdrożenia)

Na środowisku akceptacyjnym uruchom wyłącznie odczytowe sondy dla brzegu
(użytkownik/CDN, host uploadu i bezpośredni origin) oraz dla PgBouncera i usług wewnętrznych:

```bash
PHASE12_PUBLIC_BASE_URL=https://zglosto.example.org \
PHASE12_UPLOAD_ORIGIN=https://uploads.zglosto.example.org \
PHASE12_ORIGIN_CONNECT_HOST=203.0.113.20 \
PHASE12_REQUIRE_PQC=1 bun run phase12:edge

PHASE12_TRANSPORT_TARGETS_FILE=/etc/zglosto/pqc-transport-targets.json \
  bun run phase12:pqc:transport
```

`phase12:edge` weryfikuje zaufany łańcuch i ważność certyfikatów, faktyczną grupę negocjowaną
przez zwykłego klienta (przez OpenSSL 3.5+ `s_client`), akceptację klienta wyłącznie
hybrydowego (`X25519MLKEM768`) oraz kompatybilność klasycznego fallbacku (`X25519:P-256`)
dla każdego wskazanego odcinka (CDN/public, upload, direct origin). `phase12:pqc:transport`
powtarza ten sam dowód (z pełną weryfikacją CA i nazwy hosta, bez zmian w konfiguracji)
dla PgBouncera (`-starttls postgres`), PostgreSQL, RabbitMQ, RustFS, Backendu, Frontendu,
Authorization mTLS i LLM Gateway. Sam zapis konfiguracji w repozytorium ani lokalny test
nie zastępują certyfikacji na żywym stagingu/produkcji.

Każdy cel w pliku `PHASE12_TRANSPORT_TARGETS_FILE` może mieć opcjonalne `foreignCaFile`
(łańcuch CA niezwiązany z usługą). Sonda wymaga wtedy, aby uzgodnienie z tym zaufaniem zostało
odrzucone; brak odrzucenia oblewa cel (`foreignCaRejected: false`). Przy `requirePqc` oba
skrypty oblewają cel także wtedy, gdy wynegocjowanej grupy nie da się zaobserwować (klient
starszy niż OpenSSL 3.5), zamiast zakładać `X25519MLKEM768`.

### Wynik weryfikacji przedwdrożeniowej (efemeryczny Compose, 2026-12-08)

Bez stagingu weryfikację wykonano na izolowanym stacku produkcyjnym Compose z danymi
syntetycznymi i osobnymi CA testowymi:

- brzeg Nginx (public, upload, origin): domyślnie `X25519MLKEM768` w TLS 1.3; klient
  wyłącznie hybrydowy i klasyczny fallback przechodzą, obcy CA jest odrzucany;
- odcinki serwerowe PgBouncer (`-starttls postgres`), PostgreSQL, RabbitMQ, RustFS, Backend,
  Frontend, Authorization i LLM Gateway: to samo, plus odrzucenie obcego CA;
- odcinki klienckie potwierdzone w przechwyceniu ServerHello (grupa `0x11EC`): PgBouncer →
  PostgreSQL (`verify-full`), Authorization/Backend/worker → PgBouncer, Backend/worker →
  RabbitMQ, Backend/worker/Nginx → RustFS, Nginx → Frontend/Backend/Authorization/LLM Gateway;
- mTLS Authorization i LLM Gateway: brak lub wygasły certyfikat klienta zrywa uzgodnienie,
  tożsamość spoza allowlisty dostaje `403`.

Rzeczywistej infrastruktury nadal wymagają: CDN i publiczny WebPKI przed originem (grupa
negocjowana przez CDN do użytkownika i od CDN do originu), Traefik `ServersTransport` →
Nginx i `TLSOption` w K3s/K8s, wystawianie przez cert-manager, KEDA HTTP add-on oraz
zewnętrzne S3/R2/Redis/OTLP dostawców.

### Pilot ML-DSA (osobny łańcuch testowy)

`scripts/pqc-mldsa-pilot.sh` (OpenSSL 3.5+) tworzy tymczasowy łańcuch ML-DSA-87 → ML-DSA-65
(FIPS 204, X.509 wg RFC 9881) obok klasycznego ECDSA P-256 i uruchamia jeden endpoint TLS 1.3
z dwoma certyfikatami. Klient oferujący `mldsa65` dostaje łańcuch ML-DSA, klient klasyczny
nadal ECDSA, obce CA są odrzucane, a skrypt usuwa wszystkie klucze po zakończeniu. Wynik
dla runtime'ów projektu:

| Runtime                                      | Certyfikat wyłącznie ML-DSA                    | Endpoint z dwoma certyfikatami |
| -------------------------------------------- | ---------------------------------------------- | ------------------------------ |
| OpenSSL 3.5 `s_client`/`s_server`            | działa (`mldsa65`)                             | działa                         |
| Nginx (OpenSSL 3.5.9, dwa `ssl_certificate`) | serwuje ML-DSA klientom `mldsa65`              | działa                         |
| Bun 1.4.5 (BoringSSL)                        | **blokada:** `EPROTO`, brak weryfikacji ML-DSA | działa (fallback ECDSA)        |
| Go 1.27.4 `crypto/tls` (Traefik)             | **blokada:** `handshake failure`               | działa (fallback ECDSA)        |

Konkretna blokada: klientami TLS PgBouncera, RabbitMQ, RustFS i usług wewnętrznych są procesy
Bun (Authorization, Backend, worker, LLM Gateway), a w K8s/K3s także Traefik (Go). Żaden z nich
nie weryfikuje certyfikatów ML-DSA, a przypięty cert-manager `v1.21.0` nie wystawia ich w GA.
Wewnętrzna PKI pozostaje więc przy ECDSA P-256. Do czasu wsparcia w Bun i Go oraz GA w
cert-managerze dopuszczalny jest wyłącznie wariant z dwoma certyfikatami na Nginx.

### Rozróżnienie KEX, szyfrowania danych, uwierzytelniania i podpisów (ocena i plan przejściowy)

| Warstwa                                   | Mechanizm w ZgłosTO                                                                                                           | Status PQC                                                    | Krok przejściowy i ograniczenia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wymiana kluczy TLS (KEX)**              | TLS 1.3 `X25519MLKEM768` (RFC 10024 / FIPS 203) + klasyczny fallback                                                          | **Wdrożone** w konfiguracji produkcyjnej (Compose i K8s/K3s)  | Zewnętrzne CDN/S3/R2/Redis/LLM/OTLP zależą od wsparcia dostawcy; potwierdź sondami na stagingu.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Klienci mobilni (Expo / RN)**           | Systemowy TLS 1.3 (iOS `URLSession`, Android Conscrypt/BoringSSL)                                                             | **Zależne od OS**                                             | iOS `URLSession` negocjuje `X25519MLKEM768` domyślnie; Android zależy od wersji Conscrypt/Mainline. Publiczny Nginx zachowuje klasyczny fallback `X25519`/`P-256`.                                                                                                                                                                                                                                                                                                                                                        |
| **Szyfrowanie danych i kopii**            | `age` PQ (`age1pq1...`, ML-KEM-768+X25519), pgBackRest `AES-256-CBC`, LUKS2/KMS `AES-256`                                     | **Wdrożone** w skryptach kopii; wolumeny po stronie hosta/CSI | Symetryczne AES-256 i ChaCha20-Poly1305 zachowują odporność kwantową wg NIST IR 8547 i NSA CNSA 2.0. Szczegóły: [backup-restore.md](backup-restore.md).                                                                                                                                                                                                                                                                                                                                                                   |
| **Sesje, tokeny, HMAC (bez JWT)**         | Better Auth nieprzezroczyste sesje DB + cookie HMAC-SHA256; workload auth HMAC-SHA256; S3 SigV4 HMAC-SHA256; SCRAM-SHA-256    | **Odporne (symetryczne >=256 bit)**                           | Aplikacja nie wystawia asymetrycznych JWT (`RS256`/`ES256`). Nie projektujemy własnego protokołu; przy ewentualnym dodaniu zewnętrznego OIDC/JWT śledź standardy IETF JOSE ML-DSA dopiero po wsparciu obu stron.                                                                                                                                                                                                                                                                                                          |
| **Własna PKI (X.509) i publiczny WebPKI** | ECDSA P-256, krótkie certyfikaty liści (`720h` w K8s, `rotationPolicy: Always`), oddzielne Service CA i Database CA           | **Klasyczne podpisy (krypto-agility gotowe)**                 | Podpisy uwierzytelniające TLS online nie podlegają atakowi HNDL. Przypięty `cert-manager` `v1.21.0` nie ma jeszcze GA ML-DSA (`MLDSAPrivateKeys` to alpha od `v1.22`), a nie wszystkie runtime'y weryfikujące (Bun, `rustls`, OpenSSL, Erlang, przeglądarki/WebPKI) zapewniają pełną zgodność RFC 9881. Migracja wewnętrznej PKI do ML-DSA (FIPS 204 / RFC 9881) po GA cert-managera i pełnej weryfikacji w każdym runtime; WebPKI zgodnie z CA/B Forum i harmonogramem NIST IR 8547 (deprekacja po 2030, zakaz po 2035). |
| **Wydania i integralność artefaktów**     | Dokładny tag Git, natywny build ze źródeł, sumy SHA-256 w `manifest.json` i manifeście plików                                 | **SHA-256 (odporny na preobraz)**                             | Brak centralnego registry i CI w obecnym modelu. Po uruchomieniu podpisywania wydań wdrażać standardowe podpisy (Sigstore/Cosign lub Git z ML-DSA/SLH-DSA wg FIPS 204/205 i CNSA 2.0), gdy podpisujący i weryfikatory hosta potwierdzą wsparcie.                                                                                                                                                                                                                                                                          |
| **SSH i VPN (administracja hosta)**       | Szablon OpenSSH `deploy/compose/sshd-pqc.conf` (`mlkem768x25519-sha256` + `sntrup761x25519-sha512`) oraz audyt `phase12:host` | **Gotowy drop-in dla KEX SSH**                                | Zainstaluj na hoście Ubuntu z OpenSSH 9.9+/10.0+ (10.0 używa `mlkem768x25519-sha256` domyślnie). Klucze tożsamości SSH pozostają Ed25519 do standaryzacji kluczy PQC w OpenSSH. Dla VPN administracyjnego użyj IKEv2 z RFC 9370 lub WireGuard + Rosenpass.                                                                                                                                                                                                                                                                |
| **Lokalny Redis i Docker Model Runner**   | Lokalny Redis (brak PII, brak dysku) i DMR (lokalna sieć `llm-runtime-net`)                                                   | **Ograniczenia architektoniczne**                             | `redis:8.12.1-alpine3.23` obsługuje TLS 1.3 + `X25519MLKEM768` (zewnętrzny tryb wymusza `rediss://`; tryb lokalny zachowuje zgodność testów dla danych nieosobowych). DMR udostępnia obecnie HTTP na prywatnej sieci — włączyć TLS, gdy runtime DMR udostępni natywny listener TLS.                                                                                                                                                                                                                                       |

## Decyzja

- Synchroniczna komunikacja domenowa pozostaje REST/JSON. Nie wprowadzamy teraz gRPC.
- Hono RPC może być użyte wyłącznie jako typowany klient HTTP, nie jako osobny protokół
  transportowy i nie jako zamiennik niezależnych kontraktów w `@zglosto/contracts`.
- Backend komunikuje się z authorization przez mTLS.
- Nginx również przedstawia własny certyfikat kliencki authorization, ponieważ przekazuje do
  niego publiczne `/api/auth/*` po zakończeniu zewnętrznego TLS użytkownika.
- Przeglądarka i aplikacja Expo nie otrzymują certyfikatów klienckich. Używają HTTPS i sesji
  Better Auth.
- Backend, authorization i `media_worker` łączą się z PostgreSQL wyłącznie przez PgBouncera z TLS oraz
  weryfikacją serwera. Uwierzytelnianie bazy pozostaje oparte na SCRAM-SHA-256, bez mTLS.
- PgBouncer łączy się z PostgreSQL drugim, niezależnym połączeniem TLS z weryfikacją serwera.
- Migracje, backup/restore i kontrolowana administracja omijają PgBouncera, ale również muszą
  używać TLS z pełną weryfikacją serwera.
- Komunikacja asynchroniczna używa RabbitMQ/AMQP wyłącznie przez AMQPS/TLS 1.3 i nie jest
  zastępowana przez REST ani RPC. RabbitMQ weryfikuje serwer przez Service CA; na tym etapie
  broker nie wymaga certyfikatu klienckiego, a aplikacja uwierzytelnia się osobnym loginem,
  hasłem i vhostem.

## Topologia

```text
Przeglądarka / Expo (HTTPS TLS 1.3 + X25519MLKEM768, fallback X25519/P-256)
        │
        ▼
Traefik (K8s/K3s: ServersTransport TLS 1.3 + Service CA)
        │
        ▼
Nginx (Compose prod: 8443 TLS 1.3; K8s: 1235 TLS 1.3)
        ├── mTLS jako nginx-client (TLS 1.3 + X25519MLKEM768) ──► authorization:9956
        ├── TLS 1.3 + X25519MLKEM768 (Service CA) ──────────────► backend:3000
        ├── TLS 1.3 + X25519MLKEM768 (Service CA) ──────────────► frontend:8080
        ├── TLS 1.3 + X25519MLKEM768 (uploads.*, Service CA) ───► rustfs:9000
        └── mTLS jako nginx-client (/llm/health) ───────────────► llm_gateway:8130

backend ── mTLS jako backend-client ────────────────────────────► authorization:9956
backend ── mTLS + HMAC-SHA256 ──────────────────────────────────► llm_gateway:8130
backend / media_worker / storage_provision ── HTTPS TLS 1.3 ────► rustfs:9000 / S3

backend ──────────┐
authorization ────┼── PostgreSQL TLS 1.3 + X25519MLKEM768 + SCRAM ──► PgBouncer:6432
media_worker ─────┘                                                     │
                                                                      └── TLS 1.3 + X25519MLKEM768
                                                                          + verify-full + SCRAM
                                                                          ──► PostgreSQL:54325

backend ───────────────► RabbitMQ:5671 ◄────────────── media_worker
                 AMQPS/TLS 1.3 + x25519mlkem768
```

Authorization nie wywołuje obecnie backendu. Jeżeli taki kierunek pojawi się później, backend
otrzyma osobny wewnętrzny listener mTLS. Nie wolno wymagać certyfikatu klienta na publicznym
API backendu, z którego korzystają przeglądarka i Expo.

## mTLS: backend i Nginx do authorization

### Tożsamości

Minimalny zestaw certyfikatów wystawianych przez wewnętrzne Service CA:

| Tożsamość                          | Zastosowanie                        | Wymagany SAN / identyfikator                                    |
| ---------------------------------- | ----------------------------------- | --------------------------------------------------------------- |
| `authorization-server`             | serwer TLS authorization            | DNS `authorization`                                             |
| `backend-client`                   | klient mTLS dla weryfikacji sesji   | URI `spiffe://zglosto.local/workload/backend`                   |
| `nginx-client`                     | klient mTLS dla proxy `/api/auth/*` | URI `spiffe://zglosto.local/workload/nginx`                     |
| `authorization-healthcheck-client` | readiness Authorization             | URI `spiffe://zglosto.local/workload/authorization-healthcheck` |

Backend i Nginx nie współdzielą certyfikatu ani klucza. Authorization ufa wyłącznie Service CA
i odrzuca połączenia bez poprawnego certyfikatu klienta. Dopuszczone tożsamości są ograniczone
do wymaganych endpointów; sam certyfikat nie nadaje roli użytkownika.

mTLS uwierzytelnia usługę, ale nie zastępuje sesji. Backend nadal przekazuje pełny nagłówek
`Cookie`, authorization nadal waliduje sesję przez Better Auth, a role pochodzą z typowanego
kontraktu sesji.

Healthcheck Authorization używa dedykowanego certyfikatu klienta i tego samego portu `9956`;
tożsamość healthchecka ma dostęp wyłącznie do `/health`, `/health/live` i `/health/ready`.
Healthcheck Nginx wywołuje `/api/auth/get-session`, dzięki czemu sprawdza jego własny kanał
mTLS do Authorization. Nie istnieje lokalny listener HTTP omijający uwierzytelnienie.

## TLS: usługi, PgBouncer i PostgreSQL

PgBouncer kończy połączenie klienta i otwiera osobne połączenie upstream. TLS musi być
weryfikowany na obu odcinkach:

1. `backend` / `authorization` / `media_worker` -> `pgbouncer`;
2. `pgbouncer` -> `database`.

Wdrożone wymagania Compose:

- certyfikat PgBouncera zawiera DNS SAN `pgbouncer`;
- certyfikat PostgreSQL zawiera DNS SAN `database`;
- klienci używają odpowiedniej Database CA i pełnej weryfikacji nazwy hosta;
- połączenia bez TLS są odrzucane;
- SCRAM-SHA-256 pozostaje wymagane niezależnie od szyfrowania;
- backend, authorization i worker używają osobnych ról DB `NOSUPERUSER NOCREATEDB
  NOCREATEROLE NOBYPASSRLS`; PgBouncer zachowuje tożsamość klienta i nie ma poświadczeń admina;
- `DATABASE_DIRECT_URL` używa TLS w provisioningu ról, backupie i administracji;
- aplikacje nadal nie otrzymują `DATABASE_DIRECT_URL`.

Bieżąca konfiguracja PgBouncera odpowiada następującej polityce:

```ini
client_tls_sslmode = require
client_tls_protocols = tlsv1.3
client_tls_cert_file = /var/run/pgbouncer/tls/server.crt
client_tls_key_file = /var/run/pgbouncer/tls/server.key

server_tls_sslmode = verify-full
server_tls_protocols = tlsv1.3
server_tls_ca_file = /var/run/pgbouncer/tls/ca.crt
```

Po stronie aplikacji `require` nie jest wystarczającą polityką weryfikacji. Klient `pg` musi
ufać Database CA i zweryfikować DNS `pgbouncer`. PostgreSQL uruchamia `ssl=on`, używa
certyfikatu dla `database`, dopuszcza zdalne reguły `hostssl` z SCRAM i odrzuca odpowiedniki
`hostnossl`.

## REST, RPC i LLM

Backend -> authorization oraz backend -> `llm_gateway` pozostają REST/JSON z
kontraktami Zod. Koszt inference modelu dominuje koszt serializacji JSON, a Docker Model Runner
udostępnia API zgodne z OpenAI przez HTTP. gRPC można ponownie ocenić wyłącznie po pomiarach,
jeżeli pojawi się intensywny streaming, bardzo duża liczba małych wywołań albo wymagani będą
klienci wielojęzykowi.

Docker Model Runner nie może być publicznie dostępny. Dostęp otrzymuje tylko `llm_gateway`
przez prywatną sieć/NetworkPolicy. Połączenie TCP do model runnera używa TLS, jeśli runtime i
wybrane środowisko udostępniają taki tryb.

## Zarządzanie certyfikatami

- Prywatnych kluczy, certyfikatów środowiskowych ani haseł do kluczy nie zapisujemy w Git,
  White-Label YAML, obrazach ani ConfigMap.
- Lokalne certyfikaty developerskie powstają ze skryptu w katalogu `.certs/`, który przed
  wygenerowaniem plików musi zostać objęty `.gitignore`, i są montowane read-only. Nie są
  zaufane poza lokalnym środowiskiem.
- Produkcyjne Kubernetes/K3s używa cert-managera lub równoważnej automatyzacji oraz
  Kubernetes Secrets/CSI.
- Produkcyjny Compose używa automatyzacji hostowej ACME/PKI albo zewnętrznego menedżera
  certyfikatów. Montuje klucze read-only i wykonuje kontrolowany reload bez przebudowy
  obrazów.
- W żadnym profilu nie wdrażamy ręcznie długowiecznych certyfikatów.
- Service CA dla komunikacji workloadów jest oddzielone od Database CA dla PgBouncera i
  PostgreSQL, aby ograniczyć zakres zaufania.
- Certyfikaty mają krótki okres ważności, automatyczną rotację i jawnie sprawdzane SAN-y.
- Rotacja nie może wymagać przebudowy obrazu. Usługi muszą w kontrolowany sposób przeładować
  certyfikat albo wykonać bezpieczny rollout.
- Uprawnienia do kluczy prywatnych są ograniczone do użytkownika procesu; wolumeny z sekretami
  są read-only.

Lokalne certyfikaty tworzy `bun run certs:dev`. Authorization waliduje przy starcie komplet
`AUTHORIZATION_MTLS_*`, rozdzielenie tożsamości backendu/Nginx i ścieżki montowane pod
`/run/secrets/service`. Backend waliduje komplet `AUTH_SERVICE_*`, używa wyłącznie HTTPS,
sprawdza Service CA i nazwę serwera oraz ma dostęp tylko do własnego klucza klienta. Katalog
`.certs/` jest ignorowany przez Git i Docker build context. Backend i Authorization wymagają
`DATABASE_TLS_CA_PATH`, a parametry `ssl*` w `DATABASE_URL` są odrzucane, aby URL nie mógł
nadpisać zarządzanej konfiguracji TLS klienta `pg`.

## Kolejność wdrożenia

1. Faza 5: po migracji authorization do Hono dodać wewnętrzny serwer mTLS, klientów
   backendu i Nginx, walidację certyfikatów oraz testy negatywne.
2. Faza 5: zachować publiczny HTTPS na Nginx/Ingress oraz potwierdzić, że przeglądarka i Expo
   nie potrzebują certyfikatu klienckiego.
3. Faza 5 lub bezpośrednio po niej: włączyć TLS aplikacje -> PgBouncer -> PostgreSQL oraz TLS
   dla `DATABASE_DIRECT_URL`.
4. Faza 9: kandydat Compose ma plikowe certyfikaty, izolowane sieci i procedurę ich
   rotacji. Kubernetes/K3s używają cert-managera, oddzielnych Service/Database CA,
   Stakater Reloader i default-deny NetworkPolicy. Domena i publiczny ClusterIssuer
   pozostają konfiguracją operatora.
5. Faza 12: powtórzyć testy negatywne osobno w Compose, Kubernetes i K3s oraz dodać test
   odwołania, rotacji certyfikatu i awarii pojedynczego odcinka TLS.

## Kryteria akceptacji

- Backend bez certyfikatu klienta nie połączy się z authorization.
- Backend z certyfikatem spoza Service CA lub z niedozwoloną tożsamością zostanie odrzucony.
- Nginx może obsługiwać publiczne Better Auth bez certyfikatu po stronie użytkownika, ale sam
  przedstawia własny certyfikat authorization.
- Niepoprawny SAN lub obca CA serwera authorization powoduje błąd po stronie backendu/Nginx.
- Backend, authorization i `media_worker` odrzucają PgBouncera z niepoprawnym certyfikatem albo SAN-em.
- Backend i `media_worker` odrzucają RabbitMQ bez TLS, z obcą CA albo błędnym SAN-em.
- PgBouncer odrzuca PostgreSQL z niepoprawnym certyfikatem albo SAN-em.
- PostgreSQL i PgBouncer odrzucają wymagane połączenia plaintext.
- SCRAM pozostaje wymagane; posiadanie dostępu sieciowego lub CA nie wystarcza do logowania.
- Migracje i backup przechodzą po TLS przez `DATABASE_DIRECT_URL`.
- Rotacja certyfikatów przechodzi bez utraty danych i bez konieczności przebudowy obrazów.
- Test integracyjny potwierdza cały przepływ Nginx -> authorization, backend -> authorization,
  backend/authorization/media_worker -> PgBouncer -> PostgreSQL oraz
  backend/media_worker -> RabbitMQ po AMQPS.

Lokalny test integracyjny automatycznie pokrywa brak certyfikatu, obcą CA klienta i serwera,
wygasły certyfikat z poprawnym URI SAN, zaufany lecz niedozwolony workload, niezgodną nazwę
serwera oraz plaintext. K8s/K3s mają już cert-manager i rollout Secretów przez Reloader;
odwołanie i bezprzerwowa rotacja na żywym klastrze pozostają końcową bramką
infrastrukturalną Fazy 12.

## Źródła techniczne

- [IETF RFC 10024](https://www.rfc-editor.org/rfc/rfc10024) — hybrydowa wymiana kluczy PQ/T dla TLS 1.3 (`X25519MLKEM768`).
- [IETF RFC 9881](https://www.rfc-editor.org/rfc/rfc9881) — kodowanie ML-DSA w certyfikatach X.509.
- [IETF RFC 9370](https://www.rfc-editor.org/rfc/rfc9370) — wielokrotna wymiana kluczy (hybrydowa PQC) w IKEv2.
- [NIST FIPS 203 / 204 / 205 oraz NIST IR 8547](https://csrc.nist.gov/projects/post-quantum-cryptography) — standardy ML-KEM, ML-DSA, SLH-DSA i harmonogram migracji (deprekacja klasycznych kluczy publicznych po 2030, zakaz po 2035).
- [NSA CNSA 2.0 i CISA PQC](https://www.cisa.gov/quantum) — zalecenia dla infrastruktury krytycznej i rozróżnienie KEX, szyfrowania symetrycznego i podpisów.
- [Hono RPC](https://hono.dev/docs/guides/rpc) — typowany klient nadal używa HTTP/fetch.
- [TLS PgBouncera](https://www.pgbouncer.org/config.html) — niezależne ustawienia klienta i
  połączenia upstream.
- [TLS PostgreSQL 19](https://www.postgresql.org/docs/current/libpq-ssl.html) — tryby weryfikacji
  certyfikatu, `ssl_groups` i nazwy serwera.
- [Traefik ServersTransport](https://doc.traefik.io/traefik/routing/services/#serverstransport) — weryfikacja TLS 1.3 za ingressem (`rootCAs`).
- [API Docker Model Runner](https://docs.docker.com/ai/model-runner/api-reference/) — API
  zgodne z OpenAI przez HTTP.

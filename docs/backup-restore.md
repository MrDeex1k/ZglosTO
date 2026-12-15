# Backup, restore i lifecycle danych

## Zakres

Backup jednej instalacji jest jedną spójną parą:

- logiczny dump PostgreSQL wykonany przez `DATABASE_DIRECT_URL`;
- provider-neutralne archiwum wszystkich obiektów pod aktywnym `S3_OBJECT_PREFIX`;
- raport zgodności referencji bazy z bucketem;
- metadane formatu i sumy SHA-256 wszystkich artefaktów.

Archiwum Object Storage korzysta wyłącznie z API S3 przez `S3_*`. Ten sam kod obsługuje
lokalny RustFS, AWS S3, Cloudflare R2 i zgodnego providera. Nie kopiuje surowego wolumenu
RustFS i nie zapisuje poświadczeń w backupie.

Wszystkie operacje PostgreSQL wykonywane przez `DATABASE_DIRECT_URL` używają TLS 1.3,
`PGSSLMODE=verify-full` i Database CA. Omijanie PgBouncera nie oznacza omijania szyfrowania
ani weryfikacji DNS `database`.

## Tworzenie backupu

Pełny lokalny stack Compose:

```bash
./scripts/backup-compose.sh backups/$(date -u +%Y%m%dT%H%M%SZ)
```

Wariant NoRustFS z zewnętrznym bucketem:

```bash
./scripts/backup-compose.sh backups/manual \
  --env-file .env \
  --file docker-compose.no-rustfs.yml
```

Skrypt zatrzymuje kolejno Nginx, Authorization, backend i wszystkie repliki workera mediów.
Dla instrukcji backupu i restore Compose rozwiązuje bazową konfigurację z przekazanych
opcji, `COMPOSE_FILE` albo domyślnych plików projektu. Skrypty dodają profil poświadczeń
operacyjnych do kontenerów audytu i archiwizacji. Obie konfiguracje oraz stan usług
muszą przejść sprawdzenie przed zatrzymaniem pierwszego procesu zapisującego dane.
Daje każdej usłudze 120 sekund na zakończenie pracy; SIGKILL przerywa backup przed dumpem.
Auth także zapisuje dane (przypisanie anonimowych zgłoszeń), a worker aktualizuje referencje
i usuwa oryginały. Izolowane kontenery `run --rm --no-deps` wykonują audyt i eksport S3,
bez uruchamiania serwera API. PgBouncer i baza pozostają dostępne dla narzędzi backupu.
Skrypt następnie wznawia wyłącznie wcześniej działające usługi przez `compose start`,
zachowując istniejące repliki i uruchamiając Nginx jako ostatni. Wznawia je również po błędzie
backupu. Zewnętrzni klienci z bezpośrednim dostępem do DB/S3 muszą w tym czasie wstrzymać zapisy.

Cały eksport nadal jest oknem utrzymaniowym. Skrócenie tego okna wymaga oddzielnego
mechanizmu spójnego snapshotu bazy i wersjonowanych obiektów; samo pozostawienie workera
aktywnego nie jest bezpieczną optymalizacją.

Katalog backupu zawiera:

- `database.dump`;
- `object-storage.ndjson.gz`;
- `object-storage-audit.json`;
- `metadata.txt`;
- `SHA256SUMS`.

Kod wyjścia audytu `2` oznacza wykryte braki lub obiekty osierocone. Backup nadal powstaje,
aby nie utracić materiału diagnostycznego, ale wymaga sprawdzenia raportu.

W produkcyjnym profilu Compose ten sam kontrakt backupu musi działać przez automatyzację
hostową, zapisywać kopię poza failure domain hosta i nie zakładać dostępu operatora do
lokalnego katalogu repozytorium. Kubernetes/K3s realizują równoważny kontrakt przez
kontrolowany Job/CronJob i docelowy mechanizm snapshotów/PVC. Format logicznego dumpu,
archiwum S3, audytu i sum pozostaje identyczny we wszystkich trzech profilach.

### Szyfrowanie kopii Compose

Zainstaluj na hoście `age` w wersji obsługującej natywne klucze PQ, co najmniej 1.3.
W środowisku odzyskiwania wygeneruj parę przez `age-keygen -pq -o identity.txt`.
Na host wykonujący kopie skopiuj wyłącznie plik odbiorcy wygenerowany przez
`age-keygen -y identity.txt` i wskaż go przez `ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE`.
Skrypt przyjmuje pojedynczy publiczny klucz `age1pq1…` dla hybrydy ML-KEM-768 i X25519.
Ustaw `ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION=1` w `/etc/zglosto/compose-host.env`, aby skrypt
zakończył się błędem (fail-closed) w przypadku braku `ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE`,
zamiast zapisać kopię jawną.
Konfiguracja obejmuje również automatyczne kopie wykonywane przed wdrożeniem, jeśli
proces `production-compose.sh` dziedziczy te zmienne.

Dump, zdjęcia, metadane, raport audytu i manifest sum trafiają do plików `.age`.
Katalog zaszyfrowanej kopii zawiera szyfrogramy od początku zapisu. Brak lub błąd
klucza skonfigurowanego w trybie szyfrowania kończy backup błędem.

Przy odtwarzaniu ustaw `ZGLOSTO_BACKUP_AGE_IDENTITY_FILE`. Wskaż prywatny,
szyfrowany wolumen roboczy przez `ZGLOSTO_BACKUP_RESTORE_STAGING_ROOT` i zapewnij
miejsce na kopię szyfrogramów. Skrypt weryfikuje klucz na manifeście `SHA256SUMS.age`
przed kopiowaniem dużych archiwów, liczy sumy w trakcie kopiowania i sprawdza pełne
strumienie przed zatrzymaniem usług. Podczas odtwarzania odszyfrowuje dump i media
bezpośrednio do procesów restore. Końcowy raport audytu nie jest zapisywany jawnie
w zaszyfrowanym katalogu kopii; przy niezgodności skrypt wypisuje jego treść na
`stderr`, a po zakończeniu usuwa katalog roboczy. Przy wymianie klucza
przechowuj aktualną i poprzednie tożsamości tak długo, jak odpowiadające im kopie.
Starsze katalogi bez rozszerzeń `.age` nadal obsługuje zwykły restore.

Uprawnieniami magazynu kopii ogranicz także możliwość podmiany plików przez osoby
trzecie. Każdy posiadacz publicznego klucza odbiorcy może zaszyfrować nim dane.
Ochronę danych roboczych PostgreSQL, fizycznych kopii pgBackRest i snapshotów
klastra konfiguruj niezależnie od szyfrowania eksportu Compose.

## Odtwarzanie

Restore jest operacją utrzymaniową i zastępuje bieżący stan PostgreSQL stanem z dumpu:

```bash
./scripts/restore-compose.sh backups/manual
```

Skrypt przed zmianą danych sprawdza format oraz SHA-256. Następnie zatrzymuje Nginx,
Authorization, backend, wszystkie repliki workera mediów i PgBouncer. Odtwarza bazę przez
bezpośredni URL i przywraca obiekty przez adapter S3. Włącza PgBouncer na potrzeby izolowanego
audytu; dopiero po poprawnym audycie wznawia aplikację, z Nginx jako ostatnim.
Błąd odtworzenia lub audytu pozostawia procesy zapisujące i Nginx zatrzymane. Należy naprawić
przyczynę, dokończyć odtworzenie i audyt przed ręcznym wznowieniem usług. Przy ponowieniu po
błędzie pierwotnie działające usługi są już zatrzymane, więc trzeba uruchomić je jawnie.

Restore obiektów jest idempotentny i nadpisuje klucze obecne w archiwum, ale celowo nie usuwa
dodatkowych kluczy. Dzięki temu uszkodzone archiwum nie może skasować działającego bucketu.
Dla odtworzenia disaster recovery należy użyć pustego bucketu lub osobnego prefiksu. Końcowy
audyt zgłosi każdą nadmiarową albo brakującą zawartość.

## pgBackRest

pgBackRest jest drugą, fizyczną warstwą ochrony PostgreSQL (pełna historia zgłoszeń, kont i
metadanych zdjęć):

- WAL jest wysyłany przez `archive_command`;
- przy pierwszym starcie powstaje stanza i pierwszy pełny backup;
- pełny backup jest wykonywany w niedzielę o 02:00;
- backup różnicowy jest wykonywany codziennie o 03:00;
- retencja wynosi cztery pełne i czternaście różnicowych backupów;
- w profilach produkcyjnych (Compose przez `/run/secrets/pgbackrest_cipher_pass`,
  Kubernetes/K3s przez klucz `PGBACKREST_REPO1_CIPHER_PASS` w `zglosto-database-credentials`)
  `database/start_db.sh` czyta hasło ze ścieżki `ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE` i włącza
  szyfrowanie repozytorium `repo1-cipher-type=aes-256-cbc` przez prywatny plik w tmpfs
  `/run/postgresql/pgbackrest.d/cipher.conf` (mode `0600`, poza trwałym dyskiem). Obraz
  linkuje ten katalog jako domyślny `/etc/pgbackrest/conf.d`, więc plik czytają wszystkie
  wywołania pgBackRest, łącznie z `archive_command`. Zmienna celowo nie ma prefiksu
  `PGBACKREST_`, bo pgBackRest interpretuje takie zmienne jako własne opcje. Wymagane jest
  jednoliniowe hasło o wysokiej entropii (>=32 znaki), przechowywane osobno od repozytorium
  kopii. Symetryczny AES-256 pozostaje odporny kwantowo zgodnie z NIST IR 8547 i NSA CNSA 2.0.

Repozytorium pgBackRest musi być przechowywane na trwałym nośniku innym niż podstawowy dysk
PostgreSQL w środowisku produkcyjnym (a przy replikacji do zewnętrznego S3/R2 — wyłącznie
po HTTPS TLS 1.3). Faza 12 wymaga osobnego restore drill oraz pomiaru RTO/RPO dla Compose,
Kubernetes i K3s w docelowej infrastrukturze.

### Świeża instalacja z zaszyfrowanym repozytorium

1. Wygeneruj hasło (np. `openssl rand -base64 48 | tr -d '\n'`) i zapisz je w menedżerze
   sekretów oraz jako sekret `pgbackrest_cipher_pass` (Compose) lub klucz
   `PGBACKREST_REPO1_CIPHER_PASS` (K8s/K3s). Utrata hasła oznacza utratę wszystkich kopii
   fizycznych.
2. Uruchom bazę na pustych wolumenach `postgres-data` i `pgbackrest-data`. Start tworzy stanzę,
   sprawdza archiwizację WAL (`check`) i wykonuje pierwszy pełny backup. Kolejne starty nie
   tworzą stanzy ani pełnego backupu ponownie, jeśli repozytorium już je zawiera.
3. Potwierdź szyfrowanie na nośniku, a nie tylko w konfiguracji: pliki
   `backup/zglosto_db/backup.info` i `archive/zglosto_db/archive.info` muszą zaczynać się
   nagłówkiem `Salted__` (np. `head -c 8`). Pole `cipher` w `pgbackrest info` opisuje jedynie
   bieżącą konfigurację.

Start jest fail-closed: jeśli repozytorium nie daje się odczytać skonfigurowanym szyfrem
(`pgbackrest info` zwraca status `99`, np. jawne repozytorium sprzed włączenia szyfrowania
albo inne hasło), `start_db.sh` zatrzymuje PostgreSQL i kończy się kodem `78`, nie tworząc
nowej stanzy i nie nadpisując repozytorium.

**Ograniczenie migracji:** pgBackRest nie szyfruje istniejącego repozytorium w miejscu.
Istniejącej jawnej stanzy nie należy ponownie używać z włączonym szyfrem. Trzeba utworzyć
nowe, puste repozytorium i nowy pełny backup, a stare repozytorium zachować osobno do końca
jego retencji, z kontrolą dostępu odpowiednią dla jawnych danych, lub bezpiecznie je usunąć.

### Odtwarzanie PITR

PITR wykonuje się do osobnego, pustego katalogu danych w izolowanym kontenerze, bez sieci i
z repozytorium zamontowanym tylko do odczytu, a dopiero po weryfikacji przełącza ruch:

```bash
# w kontenerze obrazu database, z cipher.conf jak w start_db.sh
pgbackrest --stanza=zglosto_db --pg1-path=/pitr --type=time \
  "--target=2026-12-08 20:15:08.443548+00" --target-action=promote restore
postgres -D /pitr -c archive_mode=off -c listen_addresses= ...
```

Log musi zawierać `recovery stopping before commit of transaction ...` z czasem po celu oraz
przejście na nową linię czasu. Przed przełączeniem porównaj dane sprzed i po celu (np. marker
zapisany tuż przed celem musi istnieć, a zmiany po celu nie). `archive_mode=off` zapobiega
zapisaniu nowej linii czasu do repozytorium produkcyjnego podczas weryfikacji.

## Kontrakt szyfrowania wolumenów roboczych

Nazwa StorageClass lub wolumenu nie jest dowodem szyfrowania. Kontrakt sprawdza
`scripts/verify-volume-encryption.ts` na działającej infrastrukturze i kończy się błędem,
gdy czegokolwiek nie da się udowodnić:

| Tryb                                   | Co jest dowodem                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `host --path PATH` (Linux, root)       | `findmnt` → `lsblk --inverse` musi zawierać warstwę `crypt`, a `cryptsetup status` musi pokazać `LUKS2`, `aes-xts-plain64` i klucz 512 bit (AES-256-XTS). Ścieżka `/dev/mapper/...` jest sprawdzana bezpośrednio.                                                                                                                                                                                                                                   |
| `compose --project NAME` (Linux, root) | Wymagany `NAME_postgres-data`, opcjonalny `NAME_rustfs-data` (lokalny RustFS); każdy sprawdzany jak w trybie `host`. Docker Desktop (maszyna wirtualna) nie jest akceptowany. Zewnętrzny S3/R2 wymaga SSE-KMS po stronie providera.                                                                                                                                                                                                                 |
| `kubernetes [--namespace zglosto]`     | Sprawdza powiązane PV dla `postgres-data-database-*` i `rustfs-data-rustfs-*`: Longhorn wymaga `encrypted=true` i `nodeStageSecretRef` na samym PV (zmiana klasy nie szyfruje istniejących PV) oraz pozostaje niekompletny (`FAIL`) do czasu atestacji rozmiaru klucza trybem `host` na węźle; `local-path` wymaga atestacji ścieżki PV trybem `host` na wskazanym węźle; inne provisionery są odrzucane, dopóki kontrakt nie zostanie rozszerzony. |

Profil `k3s-ha` używa `zglosto-ha` z Longhorn LUKS2 (`encrypted: 'true'`, sekret węzłowy
`longhorn-system/zglosto-volume-crypto`). Sekret musi ustawiać `CRYPTO_KEY_CIPHER=aes-xts-plain64`
i `CRYPTO_KEY_SIZE=512`, bo domyślne 256 bit w XTS oznacza AES-128. Rozmiar klucza potwierdza
tryb `host --path /dev/mapper/<pv>` na węźle z podłączonym wolumenem.

**Migracja istniejącej instalacji `k3s-ha`:** Kubernetes zabrania zmiany `parameters` w istniejącym
`StorageClass/zglosto-ha` (`updates to parameters are forbidden`). Ponieważ klasa ma
`reclaimPolicy: Retain`, przed ponownym uruchomieniem `./deploy.sh` usuń starą definicję klasy
(`kubectl delete storageclass zglosto-ha`) — operacja nie usuwa istniejących PV ani danych.
Następnie `./deploy.sh` utworzy nową zaszyfrowaną klasę dla nowych wolumenów. Istniejące PVC nie
zmieniają szyfrowania w miejscu; trzeba je odtworzyć z kopii na nowym wolumenie.

## Ochrona danych roboczych i eksportów w rzeczywistej architekturze

| Strumień / magazyn                                    | Zawartość                                                                                                                                              | Ochrona w spoczynku i transporcie                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PostgreSQL `/var/lib/postgresql`**                  | Historia zgłoszeń, konta, sesje, metadane zdjęć                                                                                                        | Transport: TLS 1.3 + `X25519MLKEM768`. Spoczynek: pełne szyfrowanie dysku/wolumenu hosta (`LUKS2` / `dm-crypt` `aes-xts-plain64`, 512-bit = AES-256-XTS) w Compose lub szyfrowana klasa wolumenów CSI (np. Longhorn LUKS2 AES-256-XTS) + szyfrowanie `etcd` w K8s/K3s.                                                                                                                                                                                                    |
| **pgBackRest `/var/lib/pgbackrest`**                  | Kopie fizyczne i archiwum WAL                                                                                                                          | Szyfrowanie repozytorium `AES-256-CBC` (`ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE`) + szyfrowany nośnik poza failure domain hosta.                                                                                                                                                                                                                                                                                                                                             |
| **Kopie logiczne Compose (`backup-compose.sh`)**      | `database.dump`, `object-storage.ndjson.gz`, audyt, manifest                                                                                           | Hybrydowe szyfrowanie `age` (`age1pq1...`, ML-KEM-768 + X25519 + ChaCha20-Poly1305) strumieniowane bez jawnych plików pośrednich + opcjonalna blokada `ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION=1`.                                                                                                                                                                                                                                                                              |
| **Magazyn mediów (lokalny RustFS `/data` lub S3/R2)** | Zdjęcia zgłoszeń i realizacji (oryginały i WebP)                                                                                                       | Transport: HTTPS TLS 1.3 + `X25519MLKEM768` (również dla lokalnego RustFS przez `RUSTFS_TLS_PATH` i `S3_TLS_CA_PATH`). Spoczynek: dla zewnętrznego S3/R2 włączyć SSE-S3/SSE-KMS (AES-256), wersjonowanie i Object Lock; dla lokalnego RustFS 1.0.7 wbudowane backendy KMS `local`/`static` są wyłącznie developerskie, więc produkcyjna ochrona `/data` opiera się na szyfrowaniu wolumenu hosta/CSI (`LUKS2` AES-256-XTS) lub zewnętrznym KMS (Vault Transit / AWS KMS). |
| **RabbitMQ `/var/lib/rabbitmq` i lokalny Redis**      | RabbitMQ: wyłącznie identyfikatory zadań (bez bajtów zdjęć); Redis: hashe HMAC rate-limitingu i publiczny cache (bez PII, `--appendonly no --save ""`) | RabbitMQ: AMQPS TLS 1.3 + `x25519mlkem768` + szyfrowany wolumen. Zewnętrzny Redis: `rediss://` TLS 1.3 + `X25519MLKEM768`.                                                                                                                                                                                                                                                                                                                                                |
| **Eksporty aplikacyjne**                              | Aplikacja nie wystawia publicznego endpointu masowego eksportu danych                                                                                  | Jedynymi eksportami historii i mediów są kontrolowane strumienie backupu opisane wyżej; dodanie eksportu w przyszłości wymaga transportu TLS 1.3 i braku jawnych plików tymczasowych na dysku.                                                                                                                                                                                                                                                                            |

## Lifecycle Object Storage

- aktywnego oryginału i WebP nie wolno usuwać, dopóki istnieje referencja w
  `incident_images`;
- aplikacja jedynie raportuje obiekty osierocone — nie usuwa ich automatycznie;
- usunięcie osieroconego obiektu wymaga osobnej, zatwierdzonej operacji po sprawdzeniu backupu;
- wersjonowanie, Object Lock i retencję kopii włącza się u aktywnego providera;
- rekomendowany punkt startowy to 30 dni backupów dziennych, 12 kopii miesięcznych i co
  najmniej jedna kopia w innym failure domain;
- skuteczność backupu potwierdza regularny restore drill, a nie samo istnienie pliku.

Ręczny audyt działającego stacku:

```bash
docker compose exec -T backend node dist/operations/object-storage-audit-cli.js
```

Kod `0` oznacza pełną zgodność, `2` — braki lub osierocone obiekty, a `1` — błąd techniczny.

## Automatyczna weryfikacja

`scripts/test-phase0-integration.sh` wykonuje pełny drill na izolowanych wolumenach:

1. tworzy zgłoszenia i obiekty;
2. wykonuje wspólny backup;
3. usuwa dane bazy i jeden obiekt;
4. odtwarza oba magazyny;
5. porównuje liczbę zgłoszeń, sprawdza odzyskany obiekt i uruchamia audyt spójności.

# Zgłoszenia i praca nad ZgłosTO

Dziękujemy za zainteresowanie ZgłosTO. Przyjmujemy zgłoszenia błędów, pomysły i pytania w
GitHub Issues oraz prywatne zgłoszenia podatności. Kod rozwija wyłącznie zespół projektu:
nie przyjmujemy zewnętrznych pull requestów.

## Licencja projektu

ZgłosTO jest oprogramowaniem source-available udostępnianym na warunkach
[PolyForm Internal Use License 1.0.0](LICENSE). Nie jest oprogramowaniem open source w
rozumieniu Open Source Initiative.

Licencja pozwala używać i modyfikować ZgłosTO oraz tworzyć na jego podstawie wewnętrzne
rozwiązania na potrzeby własnej organizacji. Nie pozwala rozpowszechniać programu,
sublicencjonować go, sprzedawać ani świadczyć na jego podstawie usług podmiotom trzecim.

## Jak zgłaszać

- Błędy, pomysły i pytania zgłaszaj przez
  [GitHub Issues](https://github.com/MrDeex1k/ZglosTO/issues/new/choose), korzystając z
  odpowiedniego szablonu.
- Podatności zgłaszaj wyłącznie prywatnie, w zakładce **Security**, zgodnie z
  [SECURITY.md](SECURITY.md).
- Jedno zgłoszenie powinno dotyczyć jednego problemu. Opisz problem i oczekiwany efekt;
  nie dołączaj gotowych zmian w kodzie.

Maintainer może odłożyć lub zamknąć zgłoszenie, które nie pasuje do kierunku produktu albo
nie zawiera informacji potrzebnych do analizy.

## Sekrety, dane i materiały zewnętrzne

Nigdy nie umieszczaj w issue, commitach, logach, przykładach ani zrzutach ekranu:

- prawdziwych plików `.env`, haseł, tokenów i kluczy API;
- kluczy prywatnych i produkcyjnych certyfikatów;
- danych mieszkańców, pracowników albo administratorów;
- rzeczywistych zgłoszeń, adresów, wiadomości e-mail i zdjęć;
- materiałów objętych cudzą licencją, poufnością lub tajemnicą przedsiębiorstwa.

Używaj wyłącznie sztucznych danych oraz wersjonowanych plików `*.example`.

## Zasady dla zespołu projektu

### Środowisko developerskie

Repozytorium wymaga Bun `1.5.0`; toolchain Expo dodatkowo wymaga Node.js `>=26.8.1`. Zależności JavaScript są
instalowane przez Socket Firewall i podlegają 24-godzinnej kwarantannie publikacji.

```bash
bun install --frozen-lockfile
bun run certs:dev
```

Po pierwszym bootstrapie używaj chronionych poleceń:

```bash
bun run deps:install
bun run deps:add <pakiet>
bun run deps:update
```

Instrukcje uruchomienia Docker Compose i pozostałych profili znajdują się w
[README](README.md).

### Kontrole jakości

Projekt nie używa GitHub Actions. Przed połączeniem zmiany z `main` uruchom lokalnie pełną
bramkę repozytorium:

```bash
bun run check
```

Jeśli zmiana dotyczy API, bazy, autoryzacji, brokera, Object Storage, zdjęć, LLM,
konfiguracji Compose albo komunikacji między usługami, uruchom również:

```bash
bun run test:integration
```

`bun run check` obejmuje polityki źródeł i wdrożeń, formatowanie, lint, kontrolę typów,
testy, testowe buildy White-Label i zadania zarządzane przez Turborepo. Zmiana zachowania,
konfiguracji, zmiennych środowiskowych lub procesu wdrożenia musi aktualizować właściwą
dokumentację razem z kodem.

### Commity

Commity muszą być zgodne z Conventional Commits. Format sprawdzają Husky i Commitlint.

```text
feat(frontend): improve incident form
fix(backend): validate image metadata
docs(security): clarify reporting policy
```

Każdy commit powinien być możliwie mały, logicznie spójny oraz pozbawiony niepowiązanych
zmian.

### Kod tworzony z pomocą AI

Narzędzia AI mogą wspierać pracę, ale autor zmiany odpowiada za jej poprawność,
bezpieczeństwo, testy i legalne pochodzenie.

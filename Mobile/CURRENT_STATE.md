# Aktualny stan ZgłosTO Mobile

Dokument opisuje bieżący zakres, wersje i ograniczenia aplikacji.

## Decyzja wydaniowa

**SOURCE READY / CLIENT-BUILT / NOT STORE-PUBLISHED.** Kod aplikacji, lokalne demo,
materiały, regresja aktywnej macierzy oraz handoff klienta są gotowe. ZgłosTO nie dostarcza
centralnych binariów App Store/Google Play: każdy licencjonowany klient buduje, podpisuje,
wdraża i utrzymuje własny wariant aplikacji połączony z własną instancją systemu.

Natywny panel administratora jest poza zakresem.

## Zakres ról

| Sesja               | Dozwolony obszar Mobile                                             |
| ------------------- | ------------------------------------------------------------------- |
| anonimowa           | publiczny feed, publiczne szczegóły i zgłoszenie według White-Label |
| mieszkaniec         | publiczny obszar oraz Panel Mieszkańca                              |
| pracownik służb     | wyłącznie Panel Służb                                               |
| administrator       | wyłącznie komunikat o wymaganym komputerze i wylogowanie            |
| rola nieobsługiwana | komunikat bez danych i wylogowanie                                  |

Administrator nie otrzymuje w aplikacji mobilnej linku do WEB ani dostępu do Panelu
Mieszkańca. Pracownik nie może otworzyć feedu publicznego, szczegółów ani formularza
mieszkańca. Polityka obejmuje root, deep linki, cold start i odtworzenie sesji.

## Aktualny stack i wersje

- Expo SDK `58.0.26`;
- React Native `0.88.1` i React `19.3.0`;
- Expo Router `58.0.32`, Expo UI `58.0.29` i Expo Symbols `58.0.5`;
- NativeWind `5.0.0-rc.0` i Tailwind CSS `4.3.5`;
- TanStack Query `5.108.4`;
- Better Auth oraz `@better-auth/expo` `1.7.28`;
- współdzielone `@zglosto/contracts` i `@zglosto/i18n`;
- lokalne development buildy, bez EAS i bez analityki.

Minimalne platformy pozostają bez zmian: iOS/iPadOS 17 oraz Android 12 / API 31.

## Licencja i zasady repozytorium

Mobile jest częścią jednego produktu i nie ma osobnych zasad prawnych ani procesu
zgłoszeń. Tak samo jak WEB i pozostałe komponenty podlega głównym plikom
[LICENSE](../LICENSE), [SECURITY.md](../SECURITY.md) i [CONTRIBUTING.md](../CONTRIBUTING.md).

Obowiązuje PolyForm Internal Use License 1.0.0, prywatne zgłaszanie podatności, wspólny
proces Issues bez zewnętrznych pull requestów, Conventional Commits, zasady użycia AI oraz wspólne bramki jakości i zależności. Pomysły i niewrażliwe propozycje są
zgłaszane w GitHub Issues; Mobile nie otrzyma kopii tych dokumentów, aby nie tworzyć
rozbieżnych źródeł prawdy.

Licencja pozwala na użycie wewnętrzne zgodnie z jej warunkami. Każdy klient odpowiada za
własne wdrożenie i nie otrzymuje prawa do redystrybucji, sublicencjonowania, sprzedaży ani
świadczenia ZgłosTO jako usługi podmiotom trzecim.

## Model dostarczenia klientowi

- repozytorium źródłowe jest wspólnym artefaktem produktu;
- jedna instalacja obsługuje jedno miasto i jeden wariant White-Label;
- każdy klient posiada własny backend, bazę, Object Storage, konfigurację i sekrety;
- klient wykonuje lokalne buildy Mobile oraz zarządza bundle ID/application ID i signingiem;
- konta Apple Developer/Google Play są wymagane wyłącznie wtedy, gdy klient wybierze
  publikację w odpowiednim sklepie;
- brak centralnych buildów i wspólnej instancji SaaS jest decyzją produktową, a nie brakiem
  implementacji Mobile.

## Weryfikacja

Bieżąca regresja używa e2e i przeszła 7/7 na iOS oraz 7/7 na Androidzie. Polecenia opisuje [regresja E2E Mobile](README.md#regresja-e2e-mobile).

## Następny etap

Mobile jest częścią wspólnego wydania 2.0.0 i nie ma osobnego release'u sklepowego. Dalsze
prace zaczynają się po wdrożeniu instancji konkretnego klienta i obejmują:

- obserwację stabilności, wydajności i błędów API bez danych osobowych;
- poprawki z opinii użytkowników i testów na fizycznych urządzeniach;
- przegląd retencji cache, prywatnych plików i uprawnień;
- decyzje o panelu administratora, push, mapie, trwałym szkicu i szerszym trybie offline,
  opisane w [rejestrze decyzji](RISKS_AND_DECISIONS.md);
- aktualizacje Expo i React Native jako osobne, testowane zmiany.

Najważniejsze pozostałe ograniczenia:

- brak stałej domeny i produkcyjnego hosta dla Universal Links/App Links;
- brak testów na fizycznych urządzeniach i iPadzie w bieżącej macierzy;
- brak kont i konfiguracji publikacyjnej Apple/Google, które zapewnia dopiero klient
  decydujący się na dystrybucję sklepową;
- brak zaakceptowanego crash reportingu i deklaracji prywatności sklepów;
- aplikacja nie przeszła pełnej macierzy produkcyjnej ani procesu beta.

Te ograniczenia dotyczą konkretnego wdrożenia klienta lub jego dystrybucji sklepowej. Nie
podważają bieżącej decyzji `SOURCE READY / CLIENT-BUILT / NOT STORE-PUBLISHED`.

## Dokumenty źródłowe

- [ARCHITECTURE.md](ARCHITECTURE.md) — nawigacja, role i struktura projektu;
- [CLIENT_HANDOFF.md](CLIENT_HANDOFF.md) — przekazanie i droga do produkcji;
- [DEPENDENCIES.tsv](DEPENDENCIES.tsv) — zatwierdzone zależności;
- [RISKS_AND_DECISIONS.md](RISKS_AND_DECISIONS.md) — otwarte ryzyka i decyzje.

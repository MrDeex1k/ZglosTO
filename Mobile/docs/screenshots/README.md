# Screenshoty Mobile

Wersjonowana galeria pokazuje lokalne demo wersji 2.0.0 uruchomione 2026-12-23: na iPhone 18
Pro Simulator z iOS 27.3 oraz na Pixel 9 Emulator z Androidem 17. Do wszystkich zrzutów użyto
`agent-device`.

## Galeria

| Platforma | Widok                                                         | Plik                                                   |
| --------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| Android   | publiczny feed rozwiązanych zgłoszeń                          | [public-feed.png](android/public-feed.png)             |
| Android   | kolejka i filtry Zarządu Dróg                                 | [service-dashboard.png](android/service-dashboard.png) |
| Android   | formularz zgłoszenia ze zdjęciem                              | [report-with-photo.png](android/report-with-photo.png) |
| iOS       | formularz zgłoszenia ze zdjęciem                              | [report-with-photo.png](ios/report-with-photo.png)     |
| iOS       | kolejka Zarządu Dróg                                          | [service-dashboard.png](ios/service-dashboard.png)     |
| iOS       | naprawiona sprawa mieszkanki, zdjęcia przed naprawą i po niej | [incident-details.png](ios/incident-details.png)       |
| iOS       | historia syntetycznej mieszkanki                              | [resident-dashboard.png](ios/resident-dashboard.png)   |
| iOS       | granica roli administratora Mobile                            | [admin-boundary.png](ios/admin-boundary.png)           |

## Zasady publikacji

- tylko dane syntetyczne i adresy w zastrzeżonej domenie `example.test`;
- bez tokenów, cookies, losowych haseł, logów, request ID i prywatnych danych urządzenia;
- bez przycisku Expo Tools, overlayów deweloperskich i nazw faz implementacyjnych;
- fotografie muszą mieć potwierdzone źródło i usunięte identyfikatory osób lub pojazdów;
- surowe ujęcia diagnostyczne pozostają w ignorowanym `output/` i nie trafiają do Git.

Zdjęcia jezdni na zrzutach wygenerował model AI; opisuje je
[README materiałów demo](../../demo/assets/README.md). Materiałów źródłowych z widoczną osobą
lub podkładem mapowym nie opublikowano.

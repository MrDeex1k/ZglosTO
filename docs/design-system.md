# Kontrakt wyglądu WEB

Dokument opisuje zasady kolorów i komponentów w `frontend/`. Podział odpowiedzialności
między WEB i API opisuje [granica domenowa](frontend-domain-boundary.md).

## Kolory

Tailwind CSS 4 odczytuje tokeny z `frontend/src/App.css` przez `@theme inline`. Każdy token
ma jedno zadanie:

- **podstawa interfejsu:** `background`, `foreground`, `card`, `primary`, `secondary`,
  `muted`, `accent`, `border` i `ring`;
- **stan:** `destructive`, `success` i `warning`, każdy z wariantem `*-foreground`;
- **marka miasta:** `brand-primary`, `brand-secondary` i `brand-accent` z konfiguracji
  White-Label.

Kolor marki nie oznacza stanu, a kolor stanu nie zależy od miasta. Do oznaczania stanów nie
używamy bezpośrednio palet `red-*`, `green-*` ani `amber-*`.

## Komponenty

Komponenty bazowe pochodzą z shadcn w stylu `base-nova` i korzystają z Base UI. Pakiet
Base UI importujemy wyłącznie w `frontend/src/components/ui`. Pozostałe widoki używają tych
lokalnych komponentów. Radix nie jest częścią projektu.

## Kontrola

`bun run check:source` uruchamia `scripts/check-frontend-design-system.sh`, który sprawdza
powyższe zasady. Przypadki poprawne i błędne zawiera
`scripts/test-frontend-design-system-policy.sh`.

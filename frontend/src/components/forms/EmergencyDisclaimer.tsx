import { Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * A quiet rule-and-text note: 112 is the only red on the form, so it needs no box. The compact
 * variant keeps the number visible in the report form without repeating the full legal wording.
 */
export function EmergencyDisclaimer({ compact = false }: Readonly<{ compact?: boolean }>) {
  const { t } = useTranslation();

  return (
    <div
      role="note"
      aria-labelledby="emergency-disclaimer-title"
      className="flex gap-3 border-l-2 border-destructive py-1 pl-4"
    >
      <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className={compact ? 'text-sm' : 'space-y-1 text-sm'}>
        <p
          id="emergency-disclaimer-title"
          className={compact ? 'inline font-bold text-foreground' : 'font-bold text-foreground'}
        >
          {t(($) => $.incidents.emergencyDisclaimer.title)}
        </p>
        {compact ? (
          <p className="inline text-muted-foreground">
            {' '}
            {t(($) => $.incidents.emergencyDisclaimer.short)}
          </p>
        ) : (
          <p className="text-muted-foreground">
            {t(($) => $.incidents.emergencyDisclaimer.message)}
          </p>
        )}
      </div>
    </div>
  );
}

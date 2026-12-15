import { Building2, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface UserSummaryCardProps {
  displayName: string;
  serviceLabel: string | null;
}

/** Signed-in identity line shown under a dashboard heading. */
export function UserSummaryCard({ displayName, serviceLabel }: Readonly<UserSummaryCardProps>) {
  const { t } = useTranslation();

  return (
    <dl className="mb-8 flex flex-col gap-2 text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-8">
      <div className="flex items-center gap-2">
        <UserRound aria-hidden="true" className="size-4 shrink-0" />
        <dt>{t(($) => $.dashboard.signedInAs)}</dt>
        <dd className="font-bold text-foreground">{displayName}</dd>
      </div>
      {serviceLabel === null ? null : (
        <div className="flex items-center gap-2">
          <Building2 aria-hidden="true" className="size-4 shrink-0" />
          <dt>{t(($) => $.dashboard.service)}</dt>
          <dd className="font-bold text-foreground">{serviceLabel}</dd>
        </div>
      )}
    </dl>
  );
}

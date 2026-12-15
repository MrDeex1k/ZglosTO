import { useTranslation } from 'react-i18next';

import { getLocalizedText, whiteLabelConfig } from '../config/white-label';
import { publicContact } from '../config/public-contact';
import { getCurrentLocale } from '../i18n';

export function Footer() {
  useTranslation();
  const locale = getCurrentLocale();
  const { contact, localContent } = whiteLabelConfig;
  const shown = publicContact({
    address: getLocalizedText(contact.address, locale),
    email: contact.email,
    phone: contact.phone,
    officeHours:
      contact.officeHours === null ? null : getLocalizedText(contact.officeHours, locale),
  });
  const hasContact = shown.address !== null || shown.email !== null || shown.phone !== null;
  const linkClassName =
    'rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50';

  return (
    <footer className="mt-auto border-t border-border bg-card">
      <div className="container mx-auto grid gap-6 px-4 py-8 text-sm text-muted-foreground md:grid-cols-[minmax(0,1fr)_auto] md:gap-12">
        <div className="max-w-prose space-y-2">
          <p className="text-foreground">{getLocalizedText(localContent.footerText, locale)}</p>
          <p className="text-xs">{getLocalizedText(localContent.legalNotice, locale)}</p>
        </div>
        {hasContact && (
          <address className="flex flex-col gap-1 not-italic md:text-right">
            {shown.address === null ? null : <span>{shown.address}</span>}
            {shown.email === null ? null : (
              <a className={linkClassName} href={`mailto:${shown.email}`}>
                {shown.email}
              </a>
            )}
            {shown.phone === null ? null : (
              <a className={linkClassName} href={`tel:${shown.phone.replace(/[^+\d]/g, '')}`}>
                {shown.phone}
              </a>
            )}
            {shown.officeHours === null ? null : <span>{shown.officeHours}</span>}
          </address>
        )}
      </div>
    </footer>
  );
}

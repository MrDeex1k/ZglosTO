import { Calendar, CheckCircle2, Image as ImageIcon, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Incident } from '../types/incident';
import { formatPolishDate } from '../utils/dateUtils';
import { cn } from '@/lib/utils';

import {
  INCIDENT_DIALOG_CONTENT_CLASS_NAME,
  INCIDENT_DIALOG_TWO_COLUMN_CLASS_NAME,
} from './incident-dialog-styles';
import { ServiceTag } from './ServiceTag';
import { StatusTrack } from './StatusTrack';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

interface IncidentDetailsDialogProps {
  incident: Incident | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Street-sign style plate: the address is what residents recognise first. */
function AddressPlate({ address }: Readonly<{ address: string }>) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-brand-primary px-4 py-3 text-primary-foreground shadow-sm">
      <MapPin aria-hidden="true" className="mt-1 size-5 shrink-0" />
      <span className="font-display text-lg leading-snug font-bold [font-stretch:112%]">
        {address}
      </span>
    </div>
  );
}

export function IncidentDetailsDialog({
  incident,
  open,
  onOpenChange,
}: IncidentDetailsDialogProps) {
  const { t } = useTranslation();
  if (!incident) return null;
  const hasPhotos = incident.imageUrl !== null || incident.resolvedImageUrl !== null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          INCIDENT_DIALOG_CONTENT_CLASS_NAME,
          !hasPhotos && 'sm:max-w-2xl lg:max-w-2xl',
        )}
      >
        <DialogHeader className="pr-10">
          <DialogTitle>{t(($) => $.incidents.details.title)}</DialogTitle>
          <DialogDescription>{t(($) => $.incidents.details.description)}</DialogDescription>
        </DialogHeader>

        <div className={hasPhotos ? INCIDENT_DIALOG_TWO_COLUMN_CLASS_NAME : undefined}>
          <div className="min-w-0 space-y-6">
            <AddressPlate address={incident.address} />

            <StatusTrack status={incident.adminStatus} />

            <div>
              <h3 className="sr-only">{t(($) => $.incidents.details.descriptionLabel)}</h3>
              <p className="text-lg font-bold text-foreground">{incident.description}</p>
            </div>

            <dl className="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t(($) => $.incidents.details.service)}</dt>
                <dd className="mt-1">
                  <ServiceTag service={incident.service} withFullName />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {t(($) => $.incidents.details.reportedAt)}
                </dt>
                <dd className="mt-1 inline-flex items-center gap-2 text-foreground">
                  <Calendar aria-hidden="true" className="size-4 text-muted-foreground" />
                  {formatPolishDate(incident.createdAt)}
                </dd>
              </div>
              {incident.resolvedAt !== null && (
                <div>
                  <dt className="text-muted-foreground">
                    {t(($) => $.incidents.details.resolvedAt)}
                  </dt>
                  <dd className="mt-1 inline-flex items-center gap-2 text-foreground">
                    <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                    {formatPolishDate(incident.resolvedAt)}
                  </dd>
                </div>
              )}
            </dl>
            {!hasPhotos && (
              <p className="text-sm text-muted-foreground">
                {t(($) => $.incidents.details.noPhotos)}
              </p>
            )}
          </div>

          {hasPhotos && (
            <div className="min-w-0 space-y-4 lg:border-l lg:border-border lg:pl-8">
              <h3>{t(($) => $.incidents.details.photos)}</h3>

              <div className="grid gap-4 sm:grid-cols-2">
                {incident.imageUrl !== null && (
                  <figure className="space-y-2">
                    <img
                      src={incident.imageUrl}
                      alt={t(($) => $.incidents.imageAlt)}
                      className="h-72 w-full rounded-xl border border-border bg-background object-contain"
                    />
                    <figcaption className="flex items-center gap-2 text-sm text-muted-foreground">
                      <ImageIcon aria-hidden="true" className="size-4" />
                      {t(($) => $.incidents.details.reportPhoto)}
                    </figcaption>
                  </figure>
                )}

                {incident.resolvedImageUrl !== null && (
                  <figure className="space-y-2">
                    <img
                      src={incident.resolvedImageUrl}
                      alt={t(($) => $.incidents.details.resolvedPhotoAlt)}
                      className="h-72 w-full rounded-xl border border-border bg-background object-contain"
                    />
                    <figcaption className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                      {t(($) => $.incidents.details.resolvedPhoto)}
                    </figcaption>
                  </figure>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

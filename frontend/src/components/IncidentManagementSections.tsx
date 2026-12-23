import { Calendar, CheckCircle2, Image as ImageIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Incident } from '../types/incident';
import { formatPolishDate } from '../utils/dateUtils';
import { IncidentAddressDirectionsLink } from './IncidentAddressDirectionsLink';
import { ServiceTag } from './ServiceTag';
import { INCIDENT_DIALOG_DIVIDED_SECTION_CLASS_NAME } from './incident-dialog-styles';
import { StatusTrack } from './StatusTrack';

function SelectedResolutionImagePreview({ file }: Readonly<{ file: File }>) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <ImageIcon aria-hidden="true" className="h-4 w-4" />
        {t(($) => $.incidents.serviceDialog.preview)}
      </div>
      <img
        ref={(element) => {
          if (element === null) return;
          const previewUrl = URL.createObjectURL(file);
          element.src = previewUrl;
          return () => URL.revokeObjectURL(previewUrl);
        }}
        alt={t(($) => $.incidents.serviceDialog.previewAlt, { name: file.name })}
        className="h-72 w-full rounded-lg border bg-background object-contain"
      />
    </div>
  );
}

export function IncidentInformation({
  incident,
  headingId,
}: Readonly<{ incident: Incident; headingId: string }>) {
  const { t } = useTranslation();
  return (
    <section className="min-w-0 space-y-6 xl:pr-6" aria-labelledby={headingId}>
      <h3 id={headingId} className="font-semibold text-foreground">
        {t(($) => $.incidents.serviceDialog.information)}
      </h3>

      <div className="flex flex-wrap items-center gap-2">
        <ServiceTag service={incident.service} withFullName />
      </div>

      <StatusTrack status={incident.adminStatus} />

      <div className="flex items-start gap-2">
        <Calendar aria-hidden="true" className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <div className="text-muted-foreground">{t(($) => $.incidents.details.reportedAt)}</div>
          <div className="text-foreground">{formatPolishDate(incident.createdAt)}</div>
        </div>
      </div>

      {incident.resolvedAt !== null && (
        <div className="flex items-start gap-2">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 text-success" />
          <div>
            <div className="text-muted-foreground">{t(($) => $.incidents.details.resolvedAt)}</div>
            <div className="text-foreground">{formatPolishDate(incident.resolvedAt)}</div>
          </div>
        </div>
      )}

      <div>
        <div className="mb-1 text-muted-foreground">
          {t(($) => $.incidents.details.descriptionLabel)}
        </div>
        <p className="text-foreground">{incident.description}</p>
      </div>

      <div>
        <div className="mb-1 text-muted-foreground">{t(($) => $.incidents.details.address)}</div>
        <IncidentAddressDirectionsLink address={incident.address} />
      </div>

      <div>
        <div className="mb-1 text-muted-foreground">
          {t(($) => $.incidents.serviceDialog.reporterEmail)}
        </div>
        <p className="break-all text-foreground">{incident.email}</p>
      </div>
    </section>
  );
}

export function IncidentImages({
  incident,
  headingId,
  file = null,
}: Readonly<{ incident: Incident; headingId: string; file?: File | null }>) {
  const { t } = useTranslation();
  const hasPhotos =
    incident.imageUrl !== null || incident.resolvedImageUrl !== null || file !== null;

  return (
    <section
      className={`${INCIDENT_DIALOG_DIVIDED_SECTION_CLASS_NAME} xl:pr-6`}
      aria-labelledby={headingId}
    >
      <h3 id={headingId} className="font-semibold text-foreground">
        {t(($) => $.incidents.details.photos)}
      </h3>

      {!hasPhotos ? (
        <p className="text-muted-foreground">{t(($) => $.incidents.details.noPhotos)}</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {incident.imageUrl !== null && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-muted-foreground">
                <ImageIcon aria-hidden="true" className="h-4 w-4" />
                {t(($) => $.incidents.details.reportPhoto)}
              </div>
              <img
                src={incident.imageUrl}
                alt={t(($) => $.incidents.details.reportPhoto)}
                className="h-72 w-full rounded-lg border bg-background object-contain"
              />
            </div>
          )}

          {incident.resolvedImageUrl !== null && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-muted-foreground">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />
                {t(($) => $.incidents.details.resolvedPhoto)}
              </div>
              <img
                src={incident.resolvedImageUrl}
                alt={t(($) => $.incidents.details.resolvedPhotoAlt)}
                className="h-72 w-full rounded-lg border bg-background object-contain"
              />
            </div>
          )}

          {file !== null && <SelectedResolutionImagePreview file={file} />}
        </div>
      )}
    </section>
  );
}

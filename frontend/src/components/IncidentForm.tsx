import { incidentSubmissionNotice } from '@zglosto/i18n';
import { useForm, useStore } from '@tanstack/react-form';
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { enabledServices, getServiceLabel, isFallbackService } from '../config/services';
import { getLocalizedText, whiteLabelConfig } from '../config/white-label';
import { createIncidentFormSchema, type IncidentFormValues } from '../forms/schemas';
import { fieldErrorProps, identifierInputProps } from '../forms/field-a11y';
import { submitClientForm } from '../forms/submit';
import { useCreateIncidentMutation } from '../hooks/use-incident-mutations';
import { getCurrentLocale } from '../i18n';
import { uploadReportImage } from '../services/api';
import { EmergencyDisclaimer } from './forms/EmergencyDisclaimer';
import { FieldErrors } from './forms/field-errors';
import { IncidentImageField } from './forms/IncidentImageField';
import { ServicePicker } from './forms/ServicePicker';
import {
  SubmissionAlert,
  type SubmissionAlertType,
  type SubmissionFollowUp,
  type SubmissionSummary,
} from './forms/SubmissionAlert';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';

interface IncidentFormProps {
  /** The signed-in resident's address; null lets guests enter their own email. */
  reporterEmail: string | null;
  /** The resident acknowledged the confirmation, so the surrounding dialog can close. */
  onSubmitted: () => void;
  /** Reports whether closing now would lose anything the resident typed or attached. */
  onDraftChange?: (hasDraft: boolean) => void;
  /** Reports the photo upload and the report POST, while nothing may close or change the form. */
  onSubmittingChange?: (isSubmitting: boolean) => void;
  /** Shown to a signed-in resident who reported from outside their dashboard. */
  onOpenHistory?: () => void;
  /** Shown to a guest, so they can find the report in an account later. */
  onSignIn?: () => void;
}

interface AlertState {
  isOpen: boolean;
  type: SubmissionAlertType;
  title: string;
  message: string;
  summary: SubmissionSummary | null;
  submittedEmail: string;
}

const closedAlert: AlertState = {
  isOpen: false,
  type: 'success',
  title: '',
  message: '',
  summary: null,
  submittedEmail: '',
};

function hasIncidentDraft(values: IncidentFormValues, defaultEmail: string): boolean {
  return (
    values.service !== '' ||
    values.address.trim() !== '' ||
    values.description.trim() !== '' ||
    values.imageFile !== null ||
    values.email.trim() !== defaultEmail
  );
}

export function IncidentForm({
  reporterEmail,
  onSubmitted,
  onDraftChange,
  onSubmittingChange,
  onOpenHistory,
  onSignIn,
}: Readonly<IncidentFormProps>) {
  const { t } = useTranslation();
  const createIncidentMutation = useCreateIncidentMutation();
  const [alertState, setAlertState] = useState<AlertState>(closedAlert);
  const enabledServiceKeys = enabledServices.map((service) => service.key);
  const incidentSchema = createIncidentFormSchema(
    enabledServiceKeys,
    t(($) => $.incidents.reportForm.validation, { returnObjects: true }),
  );
  const defaultEmail = reporterEmail ?? '';
  const defaultValues: IncidentFormValues = {
    service: '',
    description: '',
    address: '',
    email: defaultEmail,
    imageFile: null,
  };
  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: incidentSchema,
    },
    onSubmit: async ({ value }) => {
      const incident = incidentSchema.parse(value);
      try {
        const imageUploadId =
          incident.imageFile === null ? null : await uploadReportImage(incident.imageFile);
        const result = await createIncidentMutation.mutateAsync({
          opis_zgloszenia: incident.description,
          mail_zglaszajacego: incident.email,
          adres_zgloszenia: incident.address,
          latitude: null,
          longitude: null,
          typ_sluzby: incident.service,
          zdjecie_incydentu_zglaszanego_upload_id: imageUploadId,
        });
        const locale = getCurrentLocale();
        const serviceKey = result.incydent.typ_sluzby;

        setAlertState({
          isOpen: true,
          ...incidentSubmissionNotice(
            result.classification.classification,
            getServiceLabel(serviceKey, locale),
            locale,
          ),
          summary: {
            address: incident.address,
            serviceLabel: isFallbackService(serviceKey)
              ? null
              : getServiceLabel(serviceKey, locale),
          },
          submittedEmail: incident.email,
        });
        form.reset();
      } catch (error) {
        console.error('Error submitting incident:', error);
        setAlertState({
          ...closedAlert,
          isOpen: true,
          type: 'error',
          title: t(($) => $.incidents.reportForm.errorTitle),
          message: t(($) => $.incidents.reportForm.errorMessage),
        });
      }
    },
  });

  // The session can resolve after the resident started typing. A touched form ignores new default
  // values, and the account address is read-only, so it has to be filled in here.
  useEffect(() => {
    if (reporterEmail !== null) {
      form.setFieldValue('email', reporterEmail, { dontUpdateMeta: true });
    }
  }, [form, reporterEmail]);

  const hasDraft = useStore(form.store, (state) => hasIncidentDraft(state.values, defaultEmail));
  useEffect(() => {
    onDraftChange?.(hasDraft);
  }, [hasDraft, onDraftChange]);
  const isSubmitting = useStore(form.store, (state) => state.isSubmitting);
  useEffect(() => {
    onSubmittingChange?.(isSubmitting);
  }, [isSubmitting, onSubmittingChange]);

  const isError = alertState.type === 'error';
  const closeAlert = () => setAlertState((current) => ({ ...current, isOpen: false }));
  const finish = (next?: () => void) => {
    closeAlert();
    if (isError) return;
    onSubmitted();
    next?.();
  };
  const followUp: SubmissionFollowUp | null = isError
    ? null
    : reporterEmail === null
      ? onSignIn === undefined
        ? null
        : {
            label: t(($) => $.incidents.reportForm.confirmation.signIn),
            note: t(($) => $.incidents.reportForm.confirmation.guestNote, {
              email: alertState.submittedEmail,
            }),
            onSelect: () => finish(onSignIn),
          }
      : onOpenHistory === undefined
        ? null
        : {
            label: t(($) => $.incidents.reportForm.confirmation.openHistory),
            note: null,
            onSelect: () => finish(onOpenHistory),
          };

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => submitClientForm(event, form.handleSubmit)}
    >
      <EmergencyDisclaimer compact />

      {/* What is being sent stays exactly what the resident sees until the server answers. */}
      <fieldset
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className="m-0 grid min-w-0 grid-cols-1 gap-6 border-0 p-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8"
      >
        <div className="min-w-0">
          <form.Field name="service">
            {(field) => (
              <div className="space-y-2">
                <ServicePicker
                  name={field.name}
                  legend={t(($) => $.incidents.reportForm.service)}
                  services={enabledServices}
                  value={field.state.value}
                  errors={field.state.meta.errors}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
                <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>
        </div>

        <div className="flex min-w-0 flex-col gap-5 lg:border-l lg:border-border lg:pl-8">
          <form.Field name="address">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>
                  {t(($) => $.incidents.reportForm.address)}{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                <Input
                  id={field.name}
                  name={field.name}
                  required
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder={getLocalizedText(
                    whiteLabelConfig.localContent.reportAddressPlaceholder,
                    getCurrentLocale(),
                  )}
                  {...describedBy(field.name, 'address-hint', field.state.meta.errors)}
                />
                <p id="address-hint" className="text-sm text-muted-foreground">
                  {t(($) => $.incidents.reportForm.addressHint)}
                </p>
                <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          <form.Field name="description">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>
                  {t(($) => $.incidents.reportForm.description)}{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                <Textarea
                  id={field.name}
                  name={field.name}
                  required
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder={t(($) => $.incidents.reportForm.descriptionPlaceholder)}
                  rows={4}
                  {...describedBy(field.name, 'description-privacy', field.state.meta.errors)}
                />
                <p id="description-privacy" className="text-sm text-muted-foreground">
                  {t(($) => $.incidents.reportForm.descriptionPrivacy)}
                </p>
                <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          <form.Field name="email">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>
                  {t(($) => $.incidents.reportForm.email)}{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                <Input
                  id={field.name}
                  name={field.name}
                  required
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder={t(($) => $.auth.emailPlaceholder)}
                  type="email"
                  autoComplete="email"
                  {...identifierInputProps}
                  readOnly={reporterEmail !== null}
                  {...describedBy(field.name, 'email-hint', field.state.meta.errors)}
                />
                <p id="email-hint" className="text-sm text-muted-foreground">
                  {reporterEmail === null
                    ? t(($) => $.incidents.reportForm.emailGuestHint)
                    : t(($) => $.incidents.reportForm.emailAccountHint)}
                </p>
                <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          <form.Field name="imageFile">
            {(field) => (
              <IncidentImageField
                value={field.state.value}
                errors={field.state.meta.errors}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
        </div>
      </fieldset>

      <div className="sticky bottom-0 z-10 -mx-5 flex justify-end border-t border-border bg-popover/95 px-5 py-4 backdrop-blur-sm sm:-mx-6 sm:px-6">
        <Button type="submit" size="xl" className="w-full sm:w-auto" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
              {t(($) => $.incidents.reportForm.submitting)}
            </>
          ) : (
            t(($) => $.incidents.reportForm.submit)
          )}
        </Button>
      </div>

      <SubmissionAlert
        isOpen={alertState.isOpen}
        type={alertState.type}
        title={alertState.title}
        message={alertState.message}
        summary={alertState.summary}
        followUp={followUp}
        onContinue={() => finish()}
      />
    </form>
  );
}

/** Keeps the always-visible hint linked, and adds the error message only while it is shown. */
function describedBy(name: string, hintId: string, errors: readonly unknown[]) {
  const errorProps = fieldErrorProps(name, errors);
  return {
    'aria-invalid': errorProps['aria-invalid'],
    'aria-describedby': [hintId, errorProps['aria-describedby']].filter(Boolean).join(' '),
  };
}

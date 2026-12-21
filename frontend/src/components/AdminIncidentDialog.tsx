import { useForm } from '@tanstack/react-form';
import { isIncidentStatus } from '@zglosto/contracts';
import { Calendar, CheckCircle2, Image as ImageIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { assignableServices, isFallbackService } from '../config/services';
import {
  createAdminServiceFormSchema,
  incidentStatusFormSchema,
  type AdminServiceFormValues,
  type IncidentStatusFormValues,
} from '../forms/schemas';
import { submitClientForm } from '../forms/submit';
import { getCurrentLocale } from '../i18n';
import { getIncidentStatusLabel } from '../lib/incident-status';
import type { Incident } from '../types/incident';
import { formatPolishDate } from '../utils/dateUtils';
import { FieldErrors } from './forms/field-errors';
import { fieldErrorProps } from '../forms/field-a11y';
import { IncidentAddressDirectionsLink } from './IncidentAddressDirectionsLink';
import { ServiceTag } from './ServiceTag';
import {
  INCIDENT_DIALOG_DIVIDED_SECTION_CLASS_NAME,
  INCIDENT_DIALOG_THREE_SECTION_CLASS_NAME,
  INCIDENT_MANAGEMENT_DIALOG_CONTENT_CLASS_NAME,
} from './incident-dialog-styles';
import { StatusTrack } from './StatusTrack';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

interface AdminIncidentDialogProps {
  incident: Incident | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdateService: (incidentId: string, newService: string) => Promise<void>;
  onUpdate: (
    incident: Incident,
    values: IncidentStatusFormValues,
    resendAll: boolean,
  ) => Promise<void>;
}

function AdminIncidentInformation({ incident }: Readonly<{ incident: Incident }>) {
  const { t } = useTranslation();
  return (
    <section className="min-w-0 space-y-6 xl:pr-6" aria-labelledby="admin-incident-info">
      <h3 id="admin-incident-info" className="font-semibold text-foreground">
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

interface AdminIncidentAlertProps {
  type: 'success' | 'error';
  message: string;
  onClose: () => void;
}

function AdminIncidentAlert({ type, message, onClose }: Readonly<AdminIncidentAlertProps>) {
  const { t } = useTranslation();
  const isSuccess = type === 'success';

  return (
    <div
      className={`mb-6 flex items-start justify-between rounded-lg border-2 p-4 xl:col-span-3 ${
        isSuccess ? 'border-success bg-success/10' : 'border-destructive bg-destructive/10'
      }`}
    >
      <p className={isSuccess ? 'text-success' : 'text-destructive'}>{message}</p>
      <button
        type="button"
        aria-label={t(($) => $.admin.dismiss)}
        onClick={onClose}
        className={`ml-4 ${
          isSuccess
            ? 'text-success hover:text-success/80'
            : 'text-destructive hover:text-destructive/80'
        }`}
      >
        <X aria-hidden="true" className="h-5 w-5" />
      </button>
    </div>
  );
}

function AdminIncidentImages({ incident }: Readonly<{ incident: Incident }>) {
  const { t } = useTranslation();
  return (
    <section
      className={`${INCIDENT_DIALOG_DIVIDED_SECTION_CLASS_NAME} xl:pr-6`}
      aria-labelledby="admin-incident-images"
    >
      <h3 id="admin-incident-images" className="font-semibold text-foreground">
        {t(($) => $.incidents.details.photos)}
      </h3>

      {incident.imageUrl === null && incident.resolvedImageUrl === null ? (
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
        </div>
      )}
    </section>
  );
}

export function AdminIncidentDialog({
  incident,
  open,
  onOpenChange,
  onUpdateService,
  onUpdate,
}: AdminIncidentDialogProps) {
  if (!incident) return null;

  return (
    <AdminIncidentDialogContent
      key={incident.id}
      incident={incident}
      open={open}
      onOpenChange={onOpenChange}
      onUpdateService={onUpdateService}
      onUpdate={onUpdate}
    />
  );
}

function AdminIncidentDialogContent({
  incident,
  open,
  onOpenChange,
  onUpdateService,
  onUpdate,
}: Omit<AdminIncidentDialogProps, 'incident'> & { incident: Incident }) {
  const { t } = useTranslation();
  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const assignableServiceKeys = assignableServices.map((service) => service.key);
  const adminServiceSchema = createAdminServiceFormSchema(assignableServiceKeys);
  const serviceItems = assignableServices.map((service) => ({
    value: service.key,
    label: service.label[getCurrentLocale()],
  }));
  const statusItems = (['reported', 'in_progress', 'resolved'] as const).map((status) => ({
    value: status,
    label: getIncidentStatusLabel(status),
  }));
  const [alert, setAlert] = useState<{
    type: 'success' | 'error';
    message: string;
    visible: boolean;
  }>({
    type: 'success',
    message: '',
    visible: false,
  });
  const serviceDefaultValues: AdminServiceFormValues = {
    service: isFallbackService(incident.service) ? '' : incident.service,
  };
  const serviceForm = useForm({
    defaultValues: serviceDefaultValues,
    validators: {
      onSubmit: adminServiceSchema,
    },
    onSubmit: async ({ value }) => {
      if (saving.current) return;
      const assignment = adminServiceSchema.parse(value);
      saving.current = true;
      setIsSaving(true);
      try {
        await onUpdateService(incident.id, assignment.service);
        onOpenChange(false);
      } catch {
        setAlert({
          type: 'error',
          message: t(($) => $.admin.incidentDialog.assignFailed),
          visible: true,
        });
      }
      saving.current = false;
      setIsSaving(false);
    },
  });
  const [statusSaveFailed, setStatusSaveFailed] = useState(false);
  // After a failed save the server may hold only some of the changes, so `incident`
  // is no longer a reliable baseline and the next attempt resends every field.
  const saveUnconfirmed = useRef(false);
  const statusDefaultValues: IncidentStatusFormValues = {
    checked: incident.checked,
    adminStatus: incident.adminStatus,
  };
  const statusForm = useForm({
    defaultValues: statusDefaultValues,
    validators: {
      onSubmit: incidentStatusFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (saving.current) return;
      const status = incidentStatusFormSchema.parse(value);
      saving.current = true;
      setIsSaving(true);
      setStatusSaveFailed(false);
      try {
        await onUpdate(incident, status, saveUnconfirmed.current);
        onOpenChange(false);
      } catch {
        saveUnconfirmed.current = true;
        setStatusSaveFailed(true);
      }
      saving.current = false;
      setIsSaving(false);
    },
  });

  // Auto-hide alert po 10 sekundach
  useEffect(() => {
    if (alert.visible) {
      const timer = setTimeout(() => {
        setAlert((prev) => ({ ...prev, visible: false }));
      }, 10000);

      return () => clearTimeout(timer);
    }
  }, [alert.visible]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSaving && !statusForm.state.isSubmitting && !serviceForm.state.isSubmitting) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className={INCIDENT_MANAGEMENT_DIALOG_CONTENT_CLASS_NAME}>
        <DialogHeader className="pr-10">
          <DialogTitle>{t(($) => $.incidents.details.title)}</DialogTitle>
          <DialogDescription>{t(($) => $.admin.incidentDialog.description)}</DialogDescription>
        </DialogHeader>

        <div className={INCIDENT_DIALOG_THREE_SECTION_CLASS_NAME}>
          {alert.visible && (
            <AdminIncidentAlert
              type={alert.type}
              message={alert.message}
              onClose={() => setAlert((previous) => ({ ...previous, visible: false }))}
            />
          )}

          <AdminIncidentInformation incident={incident} />

          <AdminIncidentImages incident={incident} />

          <section
            className={INCIDENT_DIALOG_DIVIDED_SECTION_CLASS_NAME}
            aria-labelledby="admin-incident-management"
          >
            <h3 id="admin-incident-management" className="font-semibold text-foreground">
              {t(($) => $.incidents.serviceDialog.management)}
            </h3>

            {isFallbackService(incident.service) && (
              <form
                className="space-y-4"
                noValidate
                onSubmit={(event) => submitClientForm(event, serviceForm.handleSubmit)}
              >
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-4">
                  <p className="text-warning-foreground">
                    <strong>{t(($) => $.admin.incidentDialog.needsAssignmentLead)}</strong>{' '}
                    {t(($) => $.admin.incidentDialog.needsAssignment)}
                  </p>
                </div>

                <serviceForm.Field name="service">
                  {(field) => (
                    <div>
                      <label
                        htmlFor="admin-incident-service"
                        className="mb-2 block text-muted-foreground"
                      >
                        {t(($) => $.admin.incidentDialog.assignService)}
                      </label>
                      <Select
                        items={serviceItems}
                        value={field.state.value}
                        onValueChange={(value) => {
                          if (value !== null) field.handleChange(value);
                        }}
                      >
                        <SelectTrigger
                          id="admin-incident-service"
                          className="w-full"
                          {...fieldErrorProps('admin-incident-service', field.state.meta.errors)}
                        >
                          <SelectValue placeholder={t(($) => $.admin.servicePlaceholder)} />
                        </SelectTrigger>
                        <SelectContent>
                          {assignableServices.map((configuredService) => (
                            <SelectItem key={configuredService.key} value={configuredService.key}>
                              {configuredService.label[getCurrentLocale()]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FieldErrors
                        id="admin-incident-service-errors"
                        errors={field.state.meta.errors}
                      />
                    </div>
                  )}
                </serviceForm.Field>

                <serviceForm.Subscribe
                  selector={(state) => [state.canSubmit, state.isSubmitting] as const}
                >
                  {([canSubmit, isSubmitting]) => (
                    <Button
                      type="submit"
                      className="w-full bg-brand-primary hover:bg-brand-primary/90"
                      disabled={!canSubmit || isSubmitting || isSaving}
                    >
                      {t(($) => $.admin.incidentDialog.saveAssignment)}
                    </Button>
                  )}
                </serviceForm.Subscribe>
              </form>
            )}

            <form
              className={`space-y-4 ${
                isFallbackService(incident.service) ? 'border-t border-border/70 pt-6' : ''
              }`}
              noValidate
              onSubmit={(event) => submitClientForm(event, statusForm.handleSubmit)}
            >
              <h4 className="text-foreground">{t(($) => $.admin.incidentDialog.statusHeading)}</h4>

              <statusForm.Field name="checked">
                {(field) => (
                  <fieldset className="m-0 min-w-0 border-0 p-0">
                    <legend className="mb-2 text-muted-foreground">
                      {t(($) => $.incidents.serviceDialog.checked)}
                    </legend>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        aria-pressed={field.state.value}
                        variant={field.state.value ? 'default' : 'outline'}
                        className={field.state.value ? 'bg-success hover:bg-success/90' : ''}
                        onClick={() => {
                          setStatusSaveFailed(false);
                          field.handleChange(true);
                        }}
                      >
                        {t(($) => $.incidents.serviceDialog.yes)}
                      </Button>
                      <Button
                        type="button"
                        aria-pressed={!field.state.value}
                        variant={!field.state.value ? 'default' : 'outline'}
                        className={!field.state.value ? 'bg-foreground hover:bg-foreground/85' : ''}
                        onClick={() => {
                          setStatusSaveFailed(false);
                          field.handleChange(false);
                        }}
                      >
                        {t(($) => $.incidents.serviceDialog.no)}
                      </Button>
                    </div>
                  </fieldset>
                )}
              </statusForm.Field>

              <statusForm.Field name="adminStatus">
                {(field) => (
                  <div>
                    <label
                      htmlFor="admin-incident-status"
                      className="mb-2 block text-muted-foreground"
                    >
                      {t(($) => $.incidents.serviceDialog.status)}
                    </label>
                    <Select
                      items={statusItems}
                      value={field.state.value}
                      onValueChange={(value) => {
                        if (!isIncidentStatus(value)) return;
                        setStatusSaveFailed(false);
                        field.handleChange(value);
                      }}
                    >
                      <SelectTrigger id="admin-incident-status" className="w-full">
                        <SelectValue
                          placeholder={t(($) => $.incidents.serviceDialog.statusPlaceholder)}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="reported">
                          {getIncidentStatusLabel('reported')}
                        </SelectItem>
                        <SelectItem value="in_progress">
                          {getIncidentStatusLabel('in_progress')}
                        </SelectItem>
                        <SelectItem value="resolved">
                          {getIncidentStatusLabel('resolved')}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </statusForm.Field>

              {statusSaveFailed && (
                <p role="alert" className="text-sm text-destructive">
                  {t(($) => $.incidents.management.saveUnconfirmed)}
                </p>
              )}
              <statusForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting] as const}
              >
                {([canSubmit, isSubmitting]) => (
                  <Button
                    type="submit"
                    className="w-full bg-brand-primary hover:bg-brand-primary/90"
                    disabled={!canSubmit || isSubmitting || isSaving}
                  >
                    {t(($) => $.admin.incidentDialog.saveStatus)}
                  </Button>
                )}
              </statusForm.Subscribe>
            </form>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

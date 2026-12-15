import { AlertCircle, CheckCircle, MapPin, Phone, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { Button } from '../ui/button';

export type SubmissionAlertType = 'success' | 'emergency' | 'review' | 'error';

/** What the resident just sent, repeated back so they know which case this is. */
export interface SubmissionSummary {
  address: string;
  /** The unit that received the report, or null when the city still has to route it. */
  serviceLabel: string | null;
}

/** The single follow-up that tells this resident how to find the case again. */
export interface SubmissionFollowUp {
  label: string;
  note: string | null;
  onSelect: () => void;
}

interface SubmissionAlertProps {
  isOpen: boolean;
  type: SubmissionAlertType;
  title: string;
  message: string;
  summary?: SubmissionSummary | null;
  followUp?: SubmissionFollowUp | null;
  onContinue: () => void;
}

const TONE = {
  success: { border: 'border-success', text: 'text-success', Icon: CheckCircle },
  emergency: { border: 'border-brand-primary', text: 'text-brand-primary', Icon: Phone },
  review: { border: 'border-warning', text: 'text-warning-foreground', Icon: AlertCircle },
  error: { border: 'border-destructive', text: 'text-destructive', Icon: AlertCircle },
} as const;

export function SubmissionAlert({
  isOpen,
  type,
  title,
  message,
  summary = null,
  followUp = null,
  onContinue,
}: Readonly<SubmissionAlertProps>) {
  const { t } = useTranslation();
  const tone = TONE[type];
  const isError = type === 'error';

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onContinue();
      }}
    >
      <AlertDialogContent
        className={cn(
          'max-h-[90dvh] overflow-y-auto border-2 data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-md',
          tone.border,
        )}
      >
        <AlertDialogHeader>
          <div className="mb-2 flex items-center gap-3">
            <tone.Icon
              aria-hidden="true"
              className={cn(
                'size-8 shrink-0 duration-300 ease-out animate-in zoom-in-50 fade-in-0 motion-reduce:animate-none',
                tone.text,
              )}
            />
            <AlertDialogTitle className={tone.text}>{title}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="text-base text-muted-foreground">
            {message}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {summary === null ? null : (
          <dl className="grid gap-3 border-t border-border pt-4 text-sm">
            <div className="flex gap-3">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <dt className="text-muted-foreground">
                  {t(($) => $.incidents.reportForm.confirmation.place)}
                </dt>
                <dd className="font-medium break-words text-foreground">{summary.address}</dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <dt className="text-muted-foreground">
                  {t(($) => $.incidents.reportForm.confirmation.service)}
                </dt>
                <dd className="font-medium text-foreground">
                  {summary.serviceLabel ?? t(($) => $.incidents.reportForm.confirmation.review)}
                </dd>
              </div>
            </div>
          </dl>
        )}

        {followUp?.note == null ? null : (
          <p className="text-sm text-muted-foreground">{followUp.note}</p>
        )}

        <AlertDialogFooter>
          {followUp === null ? null : (
            <Button variant="outline" size="lg" onClick={followUp.onSelect}>
              {followUp.label}
            </Button>
          )}
          <AlertDialogAction
            size="lg"
            className={cn(
              isError
                ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : undefined,
            )}
            onClick={onContinue}
          >
            {isError
              ? t(($) => $.incidents.reportForm.confirmation.back)
              : t(($) => $.incidents.reportForm.confirmation.done)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

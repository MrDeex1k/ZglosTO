import { useBlocker } from '@tanstack/react-router';
import { XIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { IncidentForm } from './IncidentForm';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

/*
 * Full screen on a phone, so the keyboard and the sticky submit bar never fight a floating card;
 * a centred sheet from the small breakpoint up.
 */
const REPORT_DIALOG_CONTENT_CLASS_NAME =
  'top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl lg:max-w-5xl';

interface ReportIncidentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reporterEmail: string | null;
  onOpenHistory?: () => void;
  onSignIn?: () => void;
  /** An optional DialogTrigger, so focus returns to it when the dialog closes. */
  children?: ReactNode;
}

export function ReportIncidentDialog({
  open,
  onOpenChange,
  reporterEmail,
  onOpenHistory,
  onSignIn,
  children,
}: Readonly<ReportIncidentDialogProps>) {
  const { t } = useTranslation();
  const [hasDraft, setHasDraft] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const isGuarded = open && (hasDraft || isSubmitting);
  // The router asks synchronously, so a close that just happened must already count.
  const isGuardedRef = useRef(isGuarded);
  useLayoutEffect(() => {
    isGuardedRef.current = isGuarded;
  }, [isGuarded]);

  /*
   * In-app navigation (Back, a header link, a redirect) unmounts the form with everything in it.
   * A draft asks first, like the close button does; the upload and POST of a report block it
   * outright, so a report is never half sent. A closed or sent form never blocks.
   */
  const blocker = useBlocker({
    shouldBlockFn: () => isGuardedRef.current,
    enableBeforeUnload: () => isGuardedRef.current,
    disabled: !isGuarded,
    withResolver: true,
  });
  const isNavigationBlocked = blocker.status === 'blocked';

  useEffect(() => {
    if (isNavigationBlocked && isSubmitting) blocker.reset();
  }, [blocker, isNavigationBlocked, isSubmitting]);

  const close = () => {
    isGuardedRef.current = false;
    setHasDraft(false);
    setIsSubmitting(false);
    setIsDiscardOpen(false);
    onOpenChange(false);
  };
  const discard = () => {
    if (isSubmitting) return;
    if (blocker.status === 'blocked') {
      isGuardedRef.current = false;
      blocker.proceed();
    }
    close();
  };
  const keepEditing = () => {
    if (blocker.status === 'blocked') blocker.reset();
    setIsDiscardOpen(false);
  };
  const requestOpenChange = (next: boolean) => {
    if (next) {
      onOpenChange(true);
      return;
    }
    // Nothing closes the form while the photo uploads or the report is being sent.
    if (isSubmitting) return;
    // Escape, the close button and a backdrop click must not silently throw away a report.
    if (hasDraft) {
      setIsDiscardOpen(true);
      return;
    }
    close();
  };
  const isDiscardPromptOpen = !isSubmitting && (isDiscardOpen || isNavigationBlocked);

  return (
    <Dialog open={open} onOpenChange={requestOpenChange}>
      {children}
      <DialogContent showCloseButton={false} className={REPORT_DIALOG_CONTENT_CLASS_NAME}>
        <header className="flex shrink-0 items-start gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <DialogTitle>{t(($) => $.home.dialogTitle)}</DialogTitle>
            <DialogDescription className="mt-1">
              {t(($) => $.home.dialogDescription)}
            </DialogDescription>
          </div>
          <DialogClose
            disabled={isSubmitting}
            render={<Button variant="ghost" size="icon" className="-mr-2 shrink-0" />}
          >
            <XIcon aria-hidden="true" />
            <span className="sr-only">{t(($) => $.common.close)}</span>
          </DialogClose>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 sm:px-6 sm:pt-6">
          <IncidentForm
            reporterEmail={reporterEmail}
            onSubmitted={close}
            onDraftChange={setHasDraft}
            onSubmittingChange={setIsSubmitting}
            {...(onOpenHistory === undefined ? {} : { onOpenHistory })}
            {...(onSignIn === undefined ? {} : { onSignIn })}
          />
        </div>

        <AlertDialog
          open={isDiscardPromptOpen}
          onOpenChange={(next) => {
            if (!next) keepEditing();
          }}
        >
          <AlertDialogContent
            className="data-[size=default]:sm:max-w-md"
            initialFocus={keepEditingRef}
          >
            <AlertDialogHeader>
              <AlertDialogTitle className="font-display text-xl font-extrabold">
                {t(($) => $.incidents.reportForm.discard.title)}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t(($) => $.incidents.reportForm.discard.message)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button variant="outline" size="lg" onClick={discard}>
                {t(($) => $.incidents.reportForm.discard.confirm)}
              </Button>
              <Button ref={keepEditingRef} size="lg" onClick={keepEditing}>
                {t(($) => $.incidents.reportForm.discard.keep)}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

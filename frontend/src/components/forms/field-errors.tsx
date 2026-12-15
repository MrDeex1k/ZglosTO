import { CircleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface FieldErrorsProps {
  errors: readonly unknown[];
  id: string;
}

function getErrorMessage(error: unknown): string | null {
  if (typeof error === 'string') return error;
  if (typeof error !== 'object' || error === null || !('message' in error)) return null;
  return typeof error.message === 'string' ? error.message : null;
}

export function FieldErrors({ errors, id }: FieldErrorsProps) {
  const { t } = useTranslation();
  const messages = errors
    .map(getErrorMessage)
    .filter((message): message is string => message !== null);

  if (messages.length === 0) return null;

  return (
    <div id={id} role="alert" className="space-y-1 text-sm text-destructive">
      {messages.map((message) => (
        <p key={message} className="flex items-start gap-1.5">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="sr-only">{t(($) => $.common.error)}: </span>
            {message}
          </span>
        </p>
      ))}
    </div>
  );
}

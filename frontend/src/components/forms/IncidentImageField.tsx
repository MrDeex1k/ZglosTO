import { INCIDENT_IMAGE_MAX_BYTES } from '@zglosto/contracts';
import { ImagePlus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Label } from '../ui/label';
import { FieldErrors } from './field-errors';

interface IncidentImageFieldProps {
  value: File | null;
  errors: readonly unknown[];
  onChange: (value: File | null) => void;
}

function SelectedImagePreview({ file, alt }: Readonly<{ file: File; alt: string }>) {
  return (
    <img
      ref={(element) => {
        if (element === null) return;
        const previewUrl = URL.createObjectURL(file);
        element.src = previewUrl;
        return () => URL.revokeObjectURL(previewUrl);
      }}
      alt={alt}
      className="h-40 w-full rounded-lg object-cover duration-200 animate-in fade-in-0 motion-reduce:animate-none sm:h-44"
    />
  );
}

export function IncidentImageField({ value, errors, onChange }: Readonly<IncidentImageFieldProps>) {
  const { t } = useTranslation();
  const [fileError, setFileError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      {value === null ? (
        <Label htmlFor="image">{t(($) => $.incidents.reportForm.image.label)}</Label>
      ) : (
        <p>{t(($) => $.incidents.reportForm.image.label)}</p>
      )}
      {value === null ? (
        <div className="flex rounded-xl border border-dashed border-input bg-muted/50 transition-colors hover:border-primary/60 hover:bg-muted">
          <input
            id="image"
            type="file"
            accept="image/png,image/jpeg"
            className="peer sr-only"
            aria-describedby={[
              'image-size-hint',
              fileError === null ? null : 'image-file-error',
              errors.length > 0 ? 'imageFile-errors' : null,
            ]
              .filter((id) => id !== null)
              .join(' ')}
            aria-invalid={fileError !== null || errors.length > 0}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > INCIDENT_IMAGE_MAX_BYTES) {
                setFileError(t(($) => $.incidents.image.tooLarge));
                event.currentTarget.value = '';
                return;
              }
              setFileError(null);
              onChange(file);
            }}
          />
          <label
            htmlFor="image"
            className="flex min-h-12 flex-1 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50"
          >
            <ImagePlus aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <span className="font-medium text-foreground">
              {t(($) => $.incidents.reportForm.image.choose)}
            </span>
            <span id="image-size-hint" className="text-sm text-muted-foreground">
              {t(($) => $.incidents.reportForm.image.hint)}
            </span>
          </label>
        </div>
      ) : (
        <div className="relative">
          <SelectedImagePreview
            key={`${value.name}:${value.size}:${value.lastModified}`}
            file={value}
            alt={t(($) => $.incidents.reportForm.image.preview)}
          />
          <p className="mt-1.5 truncate text-sm text-muted-foreground">{value.name}</p>
          <button
            type="button"
            aria-label={t(($) => $.incidents.reportForm.image.remove)}
            onClick={() => {
              setFileError(null);
              onChange(null);
            }}
            className="absolute top-2 right-2 rounded-full bg-card p-1.5 text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {fileError === null ? null : (
        <p id="image-file-error" role="alert" className="text-sm text-destructive">
          {fileError}
        </p>
      )}
      <FieldErrors id="imageFile-errors" errors={errors} />
    </div>
  );
}

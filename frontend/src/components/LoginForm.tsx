import { useForm } from '@tanstack/react-form';
import { isUserRole, type UserRole } from '@zglosto/contracts';
import { Loader2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createLoginFormSchema, type LoginFormValues } from '../forms/schemas';
import { fieldErrorProps, identifierInputProps } from '../forms/field-a11y';
import { submitClientForm } from '../forms/submit';
import { signIn } from '../lib/auth-client';
import { loginErrorKey } from '../lib/auth-error';
import { FieldErrors } from './forms/field-errors';
import { PasswordInput } from './forms/PasswordInput';
import { Alert, AlertDescription } from './ui/alert';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

interface LoginFormProps {
  onRegisterClick?: () => void;
  onLoginSuccess: (userRole: UserRole, email: string) => void | Promise<void>;
}

const loginDefaultValues: LoginFormValues = {
  email: '',
  password: '',
};

export function LoginForm({ onRegisterClick, onLoginSuccess }: LoginFormProps) {
  const { t } = useTranslation();
  const [serverError, setServerError] = useState<string | null>(null);
  const loginSchema = createLoginFormSchema({
    invalidEmail: t(($) => $.auth.invalidEmail),
    shortPassword: t(($) => $.auth.shortPassword, { count: 6 }),
  });
  const form = useForm({
    defaultValues: loginDefaultValues,
    validators: {
      onSubmit: loginSchema,
    },
    onSubmit: async ({ value }) => {
      const credentials = loginSchema.parse(value);
      setServerError(null);

      await signIn.email(credentials, {
        onSuccess: async (context) => {
          const user = context.data?.user;
          const userRole: UserRole = isUserRole(user?.uprawnienia)
            ? user.uprawnienia
            : 'mieszkaniec';
          await onLoginSuccess(userRole, user?.email ?? credentials.email);
        },
        onError: (context) => {
          const errorKey = loginErrorKey(context.error);
          setServerError(t(($) => $.auth[errorKey]));
          console.error('Login error:', context.error);
        },
      });
    },
  });

  return (
    <main className="flex flex-1 items-start justify-center bg-background px-4 py-8 sm:py-10 lg:items-center lg:py-12">
      <div className="w-full max-w-md">
        <div className="rounded-sheet border border-border bg-card p-6 sm:p-8">
          <h1 className="mb-6 text-[length:clamp(1.625rem,1.35rem+1.1vw,2.125rem)] leading-[1.1] text-foreground sm:mb-8">
            {t(($) => $.auth.loginTitle)}
          </h1>

          <form
            className="space-y-5 sm:space-y-6"
            noValidate
            onSubmit={(event) => submitClientForm(event, form.handleSubmit)}
          >
            <form.Field name="email">
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>
                    {t(($) => $.auth.email)}{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    required
                    autoComplete="email"
                    type="email"
                    {...identifierInputProps}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    placeholder={t(($) => $.auth.emailPlaceholder)}
                    {...fieldErrorProps(field.name, field.state.meta.errors)}
                  />
                  <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

            <form.Field name="password">
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>
                    {t(($) => $.auth.password)}{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </Label>
                  <PasswordInput
                    id={field.name}
                    name={field.name}
                    required
                    autoComplete="current-password"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    placeholder={t(($) => $.auth.passwordPlaceholder)}
                    {...fieldErrorProps(field.name, field.state.meta.errors)}
                  />
                  <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

            {serverError !== null && (
              <Alert variant="destructive" className="flex items-center gap-2">
                <XCircle className="h-5 w-5 text-destructive" />
                <AlertDescription className="text-sm font-medium">{serverError}</AlertDescription>
              </Alert>
            )}

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <Button type="submit" size="xl" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                      {t(($) => $.auth.loggingIn)}
                    </>
                  ) : (
                    t(($) => $.auth.loginAction)
                  )}
                </Button>
              )}
            </form.Subscribe>

            {onRegisterClick && (
              <p className="border-t border-border pt-5 text-sm text-muted-foreground">
                {t(($) => $.auth.noAccount)}{' '}
                <button
                  type="button"
                  onClick={onRegisterClick}
                  className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {t(($) => $.auth.registerAction)}
                </button>
              </p>
            )}
          </form>
        </div>
      </div>
    </main>
  );
}

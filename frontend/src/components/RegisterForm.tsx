import { useForm } from '@tanstack/react-form';
import { isUserRole, type UserRole } from '@zglosto/contracts';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { createRegisterFormSchema, type RegisterFormValues } from '../forms/schemas';
import { fieldErrorProps, identifierInputProps } from '../forms/field-a11y';
import { submitClientForm } from '../forms/submit';
import { signUp } from '../lib/auth-client';
import { FieldErrors } from './forms/field-errors';
import { PasswordInput } from './forms/PasswordInput';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Label } from './ui/label';

interface RegisterFormProps {
  onLoginClick: () => void;
  onRegisterSuccess: (userRole: UserRole, email: string) => void | Promise<void>;
}

const registerDefaultValues: RegisterFormValues = {
  name: '',
  email: '',
  password: '',
  acceptPrivacy: false,
  acceptTerms: false,
};

export function RegisterForm({ onLoginClick, onRegisterSuccess }: RegisterFormProps) {
  const { t } = useTranslation();
  const registerSchema = createRegisterFormSchema({
    requiredName: t(($) => $.auth.requiredName),
    invalidEmail: t(($) => $.auth.invalidEmail),
    shortPassword: t(($) => $.auth.shortPassword, { count: 8 }),
    privacyRequired: t(($) => $.auth.privacyRequired),
    termsRequired: t(($) => $.auth.termsRequired),
  });
  const form = useForm({
    defaultValues: registerDefaultValues,
    validators: {
      onSubmit: registerSchema,
    },
    onSubmit: async ({ value }) => {
      const registration = registerSchema.parse(value);

      await signUp.email(
        {
          email: registration.email,
          password: registration.password,
          name: registration.name,
        },
        {
          onSuccess: async (context) => {
            toast.success(
              t(($) => $.auth.registerSuccess),
              {
                description: t(($) => $.auth.redirecting),
                duration: 3000,
              },
            );

            const user = context.data?.user;
            const userRole: UserRole = isUserRole(user?.uprawnienia)
              ? user.uprawnienia
              : 'mieszkaniec';
            const userEmail = user?.email ?? registration.email;

            // Sign-up also signs the resident in, which remounts this form, so a delayed
            // redirect would either leak past the unmount or be lost with it.
            await onRegisterSuccess(userRole, userEmail);
          },
          onError: (context) => {
            let errorMessage = t(($) => $.auth.genericError);

            if (
              context.error?.message?.includes('already exists') ||
              context.error?.message?.includes('User already exists')
            ) {
              errorMessage = t(($) => $.auth.userExists);
            } else if (context.error?.code === 'INVALID_EMAIL') {
              errorMessage = t(($) => $.auth.invalidEmail);
            } else if (context.error?.code === 'WEAK_PASSWORD') {
              errorMessage = t(($) => $.auth.weakPassword);
            } else if (context.error?.message) {
              errorMessage = context.error.message;
            }

            toast.error(
              t(($) => $.auth.errorTitle),
              {
                description: errorMessage,
                duration: 5000,
              },
            );
            console.error('Register error:', context.error);
          },
        },
      );
    },
  });

  return (
    <main className="flex flex-1 items-start justify-center bg-background px-4 py-8 sm:py-10 lg:items-center lg:py-12">
      <div className="w-full max-w-md">
        <div className="rounded-sheet border border-border bg-card p-6 sm:p-8">
          <h1 className="mb-6 text-[length:clamp(1.625rem,1.35rem+1.1vw,2.125rem)] leading-[1.1] text-foreground sm:mb-8">
            {t(($) => $.auth.registerTitle)}
          </h1>

          <form
            className="space-y-5 sm:space-y-6"
            noValidate
            onSubmit={(event) => submitClientForm(event, form.handleSubmit)}
          >
            <form.Field name="name">
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>
                    {t(($) => $.auth.name)}{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    required
                    autoComplete="name"
                    type="text"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    placeholder={t(($) => $.auth.namePlaceholder)}
                    {...fieldErrorProps(field.name, field.state.meta.errors)}
                  />
                  <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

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
                    autoComplete="new-password"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    placeholder={t(($) => $.auth.passwordMinimum)}
                    {...fieldErrorProps(field.name, field.state.meta.errors)}
                  />
                  <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

            <form.Field name="acceptPrivacy">
              {(field) => (
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id={field.name}
                      required
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(checked === true)}
                      onBlur={field.handleBlur}
                      {...fieldErrorProps(field.name, field.state.meta.errors)}
                    />
                    <Label htmlFor={field.name} className="cursor-pointer leading-tight">
                      {t(($) => $.auth.acceptPrivacy)}{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </Label>
                  </div>
                  <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

            <form.Field name="acceptTerms">
              {(field) => (
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id={field.name}
                      required
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(checked === true)}
                      onBlur={field.handleBlur}
                      {...fieldErrorProps(field.name, field.state.meta.errors)}
                    />
                    <Label htmlFor={field.name} className="cursor-pointer leading-tight">
                      {t(($) => $.auth.acceptTerms)}{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </Label>
                  </div>
                  <FieldErrors id={`${field.name}-errors`} errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <Button type="submit" size="xl" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                      {t(($) => $.auth.registering)}
                    </>
                  ) : (
                    t(($) => $.auth.registerAction)
                  )}
                </Button>
              )}
            </form.Subscribe>

            <p className="border-t border-border pt-5 text-sm text-muted-foreground">
              {t(($) => $.auth.alreadyRegistered)}{' '}
              <button
                type="button"
                onClick={onLoginClick}
                className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t(($) => $.auth.loginAction)}
              </button>
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}

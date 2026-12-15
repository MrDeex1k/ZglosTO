import type { FormEvent } from 'react';

/**
 * Submits a client-validated form and, when validation leaves fields invalid, moves focus to the
 * first of them so the error is on screen and announced instead of hidden below the fold.
 */
export function submitClientForm(
  event: FormEvent<HTMLFormElement>,
  submit: () => Promise<void>,
): void {
  event.preventDefault();
  event.stopPropagation();
  const formElement = event.currentTarget;
  void submit().then(() => {
    requestAnimationFrame(() => {
      const invalid = formElement.querySelector<HTMLElement>('[aria-invalid="true"]');
      // A radio group marks itself invalid; focus its first option instead of the group.
      const target = invalid?.matches('fieldset') ? invalid.querySelector('input') : invalid;
      target?.focus();
    });
  });
}

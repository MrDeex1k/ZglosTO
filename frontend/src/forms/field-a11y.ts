/**
 * ARIA wiring for a validated field: the error message is linked only while the field is invalid,
 * so screen readers never read a message that is not on screen.
 */
export function fieldErrorProps(name: string, errors: readonly unknown[]) {
  const isInvalid = errors.length > 0;
  return {
    'aria-invalid': isInvalid,
    'aria-describedby': isInvalid ? `${name}-errors` : undefined,
  };
}

/** Identifier fields such as e-mail addresses must not be autocorrected or capitalised. */
export const identifierInputProps = {
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
} as const;

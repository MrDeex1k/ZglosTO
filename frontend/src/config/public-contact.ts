const PLACEHOLDER_EMAIL_DOMAIN = /\.(example|test|invalid|localhost)$/i;
const PLACEHOLDER_ADDRESS = /\b(przykładowa|example)\b/iu;

/** example.com, example.org and example.net are reserved for documentation as well. */
function isPlaceholderEmail(email: string): boolean {
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  return (
    domain === '' ||
    PLACEHOLDER_EMAIL_DOMAIN.test(domain) ||
    /^example\.(com|org|net)$/.test(domain)
  );
}

/**
 * "+48 22 000 00 00": the subscriber part is all zeros, so nobody would answer it.
 * Short municipal lines ("19 115", "986") are real and must be kept.
 */
function isPlaceholderPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 0 || /^0+$/.test(digits)) return true;
  return digits.length >= 7 && /^0+$/.test(digits.slice(-7));
}

function isPlaceholderAddress(address: string): boolean {
  return address.trim() === '' || PLACEHOLDER_ADDRESS.test(address);
}

export interface PublicContact {
  address: string | null;
  email: string | null;
  phone: string | null;
  officeHours: string | null;
}

/**
 * A white-label config ships with obvious sample contact details until a city fills in its own.
 * Residents must never be sent to a made-up address or number, so those values are dropped.
 */
export function publicContact(contact: {
  address: string;
  email: string;
  phone: string | null;
  officeHours: string | null;
}): PublicContact {
  const address = isPlaceholderAddress(contact.address) ? null : contact.address;
  const email = isPlaceholderEmail(contact.email) ? null : contact.email;
  const phone = contact.phone === null || isPlaceholderPhone(contact.phone) ? null : contact.phone;
  // Office hours only mean something next to a way of reaching the office.
  const officeHours =
    address === null && email === null && phone === null ? null : contact.officeHours;
  return { address, email, phone, officeHours };
}

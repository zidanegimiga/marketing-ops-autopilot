// Kenyan mobile numbers start with 7 or 1 after the country code or the
// leading 0, followed by eight more digits.
const kenyanMobile = /^(?:\+?254|0)?([71]\d{8})$/;

// Returns the number as +2547XXXXXXXX, or null when it is not a Kenyan mobile
// number. Spaces, dashes, dots and brackets are ignored.
export function normaliseKenyanPhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-.()]/g, "");
  const match = kenyanMobile.exec(compact);
  return match?.[1] === undefined ? null : `+254${match[1]}`;
}

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@.]+$/;

// Returns the address trimmed and in lower case, or null when it does not look
// like an email address. Deliverability is the email provider's job.
export function normaliseEmail(raw: string): string | null {
  const email = raw.trim().replace(/^<|>$/g, "").toLowerCase();
  return emailShape.test(email) ? email : null;
}

export interface EmailAddress {
  readonly email: string;
  readonly name: string | null;
}

export interface OutgoingEmail {
  readonly to: EmailAddress;
  // Shown as the sender's name; the address comes from configuration.
  readonly fromName: string;
  readonly subject: string;
  readonly text: string;
  // Passed to providers that support one, and recorded with the message.
  readonly idempotencyKey: string;
}

export interface SentEmail {
  readonly messageId: string;
}

export interface EmailSender {
  readonly name: string;
  send(email: OutgoingEmail): Promise<SentEmail>;
}

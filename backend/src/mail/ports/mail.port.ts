export const MAIL_PORT = Symbol('MAIL_PORT');

export interface MailMessage {
  userId?: string;
  recipientEmail: string;
  subject: string;
  template: string;
  body: string;
}

export interface MailPort {
  send(message: MailMessage): Promise<void>;
}

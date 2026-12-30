import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { AccountCreds, MailSender, OutgoingMail } from './mail.types';

@Injectable()
export class SmtpMailSender extends MailSender {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async send(mail: OutgoingMail, account: AccountCreds): Promise<string> {
    const dev = this.config.get<string>('MAIL_AUTH') === 'off'; // Mailpit: no login, no TLS
    const transport = createTransport({
      host: this.config.get<string>('MAIL_HOST') || 'smtp.gmail.com',
      port: Number(this.config.get<string>('MAIL_PORT') || 587),
      secure: false, // port 587 starts plain, then upgrades with STARTTLS
      requireTLS: !dev,
      ignoreTLS: dev,
      auth: dev ? undefined : { user: account.address, pass: account.password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    try {
      const info = await transport.sendMail({
        from: { name: 'Scribbl Week', address: account.address },
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
      return info.messageId;
    } finally {
      transport.close();
    }
  }
}

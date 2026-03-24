import { configService } from './config-service';

function getAppUrl(): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }

  if (process.env.REPLIT_DOMAINS) {
    const domain = process.env.REPLIT_DOMAINS.split(',')[0];
    if (domain) return `https://${domain}`;
  }

  if (process.env.REPLIT_DEV_DOMAIN) {
    return `https://${process.env.REPLIT_DEV_DOMAIN}`;
  }

  const port = process.env.PORT || '5000';
  return `http://localhost:${port}`;
}

export const appConfig = {
  name: process.env.APP_NAME || 'MedicaidKeeper',
  url: getAppUrl(),
  fromEmail: process.env.APP_FROM_EMAIL || '',
  adminEmail: process.env.APP_ADMIN_EMAIL || process.env.APP_FROM_EMAIL || '',
  noReplyEmail: process.env.APP_NOREPLY_EMAIL || process.env.APP_FROM_EMAIL || '',
  defaultAdminEmail: process.env.APP_DEFAULT_ADMIN_EMAIL || '',
  contactEmail: process.env.APP_CONTACT_EMAIL || process.env.APP_ADMIN_EMAIL || process.env.APP_FROM_EMAIL || '',
  activityEmail: process.env.APP_ACTIVITY_EMAIL || '',
  phoneNumber: process.env.APP_PHONE_NUMBER || '',
} as const;

export async function getAppConfig() {
  const [name, url, fromEmail, adminEmail, noReplyEmail, defaultAdminEmail, contactEmail, activityEmail, phoneNumber] = await Promise.all([
    configService.get('app_name'),
    configService.get('app_url').then(v => v || getAppUrl()),
    configService.get('app_from_email'),
    configService.get('app_admin_email').then(v => v || configService.get('app_from_email')),
    configService.get('app_noreply_email').then(v => v || configService.get('app_from_email')),
    configService.get('app_default_admin_email'),
    configService.get('app_contact_email').then(v => v || configService.get('app_admin_email').then(a => a || configService.get('app_from_email'))),
    configService.get('app_activity_email'),
    configService.get('app_phone_number'),
  ]);

  return { name, url, fromEmail, adminEmail, noReplyEmail, defaultAdminEmail, contactEmail, activityEmail, phoneNumber };
}

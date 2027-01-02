/**
 * Single source of truth for legal entity, contact, and compliance details.
 * Replace the bracketed placeholders below with your verified legal details
 * before broad public or paid launch (see open_points.md).
 */
export const LEGAL_CONFIG = {
  brandName: 'BabaFintek Research',
  domain: 'https://babafintek.com',
  consentVersion: '2027-01-01',
  lastUpdated: 'January 2, 2027',
  operatorName: '[LEGAL NAME / COMPANY NAME — UPDATE BEFORE PUBLIC LAUNCH]',
  postalAddress: '[STREET ADDRESS, CITY, POSTAL CODE, COUNTRY — UPDATE BEFORE PUBLIC LAUNCH]',
  registrationInfo: '[REGISTRATION / TAX ID IF APPLICABLE — OPTIONAL FOR NON-COMMERCIAL SITES]',
  contactEmail: 'privacy@babafintek.com',
  supportEmail: 'support@babafintek.com',
  grievanceOfficerName: '[GRIEVANCE OFFICER NAME — UPDATE FOR INDIA DPDP ACT 2023]',
  grievanceOfficerEmail: 'grievance@babafintek.com',
  responseSlaDays: '15',
  euDpoNote: 'If you are in the European Union or EEA, you may contact our privacy desk at the email above for any GDPR Articles 15–22 request. We aim to respond within 30 days.',
  subProcessors: [
    {
      name: 'Cloudflare, Inc.',
      role: 'Hosting, CDN, DNS, Workers compute, D1 database, and optional Turnstile bot protection',
      region: 'Global edge network (TLS encrypted in transit)',
      website: 'https://www.cloudflare.com/privacypolicy/',
    },
    {
      name: 'Resend, Inc.',
      role: 'Transactional email delivery (password resets, email verification, sign-in OTP/magic links)',
      region: 'European Union — Ireland (eu-west-1)',
      website: 'https://resend.com/legal/privacy-policy',
    },
    {
      name: 'Yahoo Finance (market data)',
      role: 'Server-side delayed stock price lookups (no personal user data is sent)',
      region: 'Fetched server-to-server by ticker symbol only',
      website: 'https://legal.yahoo.com/',
    },
  ],
};

import type { ComponentType } from 'react'
import {
  SessionConfirmation,
  SessionPrep,
  SessionArrival,
  CheckInOpen,
  SessionThankYou,
  SessionCancelled,
  SessionRescheduled,
  VenueUpdate,
  WeatherAlert,
  HostAnnouncement,
  MvpAnnouncement,
  RamadanAdjustment,
} from './_ilwir'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  to?: string
}

const baseSession = {
  name: 'Yusuf',
  sessionTitle: 'Friday Football',
  venueName: 'KL Elite Arena',
  sessionUrl: 'https://ilwirsports.app/session/friday-futsal-kl',
}

/**
 * ILWIR transactional templates. Subject lines stay disciplined: short,
 * specific, never salesy. Functions read templateData so subjects can
 * personalize without runtime string concatenation in callers.
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'session-confirmation': {
    component: SessionConfirmation,
    subject: (d) => `Your ${d.sessionTitle ?? 'session'} is confirmed`,
    displayName: 'Session confirmation',
    previewData: {
      ...baseSession,
      sessionWhen: 'tomorrow at 8:30 PM',
      arrivalTime: '8:00 PM',
    },
  },
  'session-prep': {
    component: SessionPrep,
    subject: (d) => `${d.sessionTitle ?? 'Your session'} — prepare with discipline`,
    displayName: 'Session preparation (24h)',
    previewData: { ...baseSession, whenLine: 'Tomorrow, 8:30 PM', jerseyColor: 'black' },
  },
  'session-arrival': {
    component: SessionArrival,
    subject: (d) => `${d.sessionTitle ?? 'Tonight\u2019s session'} starts ${d.startTime ?? 'soon'}`,
    displayName: 'Arrival reminder (3h)',
    previewData: { ...baseSession, startTime: 'in 3 hours' },
  },
  'check-in-open': {
    component: CheckInOpen,
    subject: 'Check-in is open',
    displayName: 'Check-in open',
    previewData: { ...baseSession, checkInUrl: 'https://ilwirsports.app/session/friday-futsal-kl/checkin' },
  },
  'session-thank-you': {
    component: SessionThankYou,
    subject: 'Thank you for showing up today',
    displayName: 'Thank-you after session',
    previewData: { ...baseSession, highlightLine: 'Workrate carried the night.' },
  },
  'session-cancelled': {
    component: SessionCancelled,
    subject: (d) => `${d.sessionTitle ?? 'Your session'} has been cancelled`,
    displayName: 'Session cancelled',
    previewData: { ...baseSession, reason: 'venue closure' },
  },
  'session-rescheduled': {
    component: SessionRescheduled,
    subject: (d) => `${d.sessionTitle ?? 'Your session'} has a new time`,
    displayName: 'Session rescheduled',
    previewData: { ...baseSession, newWhen: 'Saturday at 9:00 PM' },
  },
  'venue-update': {
    component: VenueUpdate,
    subject: (d) => `Venue update for ${d.sessionTitle ?? 'your session'}`,
    displayName: 'Venue update',
    previewData: { ...baseSession, note: 'Pitch 2 is unavailable — moved to Pitch 4.' },
  },
  'weather-alert': {
    component: WeatherAlert,
    subject: (d) => `Weather alert — ${d.forecast ?? 'check forecast'}`,
    displayName: 'Weather alert',
    previewData: { ...baseSession, forecast: 'Heavy rain expected', guidance: 'Session will proceed under cover. Bring grip shoes.' },
  },
  'host-announcement': {
    component: HostAnnouncement,
    subject: (d) => d.headline ?? 'A note from your host',
    displayName: 'Host announcement',
    previewData: { ...baseSession, headline: 'Bring your A-game tonight', bodyText: 'We have scouts in the building. Workrate over ego.', ctaLabel: 'Open Session', ctaUrl: baseSession.sessionUrl },
  },
  'mvp-announcement': {
    component: MvpAnnouncement,
    subject: (d) => `MVP — ${d.mvpName ?? 'Tonight\u2019s standout'}`,
    displayName: 'MVP announcement',
    previewData: { ...baseSession, mvpName: 'Hamza A.', citation: 'Set the tempo. Lifted the dressing room.' },
  },
  'ramadan-adjustment': {
    component: RamadanAdjustment,
    subject: (d) => `Ramadan timing — ${d.sessionTitle ?? 'your session'}`,
    displayName: 'Ramadan timing',
    previewData: { ...baseSession, newWhen: 'after Tarawih, around 10:30 PM' },
  },
}

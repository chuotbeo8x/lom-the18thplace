import { vi } from '../locales/vi';

// The database creates the two booking tasks with English text. Staff see them
// in Vietnamese; a title or description someone typed themselves is kept.
const ASSIGNED_SPACES = 'assigned spaces';

function spacesLabel(raw: string): string {
  return raw === ASSIGNED_SPACES ? vi.taskRules.assignedSpaces : raw;
}

export function systemTaskTitle(systemKey: string | null | undefined, title: string): string {
  if (systemKey === 'booking_pre_arrival' && /^Pre-arrival inspection & turnover/.test(title)) {
    return vi.taskRules.preArrivalTitle;
  }
  if (systemKey === 'booking_post_checkout' && /^Post-checkout housekeeping & space reset/.test(title)) {
    return vi.taskRules.turnoverTitle;
  }
  return title;
}

export function systemTaskDescription(systemKey: string | null | undefined, description: string): string {
  if (systemKey === 'booking_pre_arrival') {
    const match = description.match(/^Prepare (.+?) for arrival/);
    if (match) return vi.taskRules.preArrivalDescription(spacesLabel(match[1]));
  }
  if (systemKey === 'booking_post_checkout') {
    const match = description.match(/^Deep clean and inspect (.+?) after (guest )?departure/);
    if (match) return vi.taskRules.turnoverDescription(spacesLabel(match[1]));
  }
  return description;
}

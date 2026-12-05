import type { Location } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { mapLocationRow } from './mappers';
import { isMissingRpc } from './missingRpc';

export type CreateLocationInput = Omit<Location, 'id' | 'managerIds' | 'createdAt' | 'updatedAt'>;
export type UpdateLocationInput = Omit<Location, 'organizationId' | 'managerIds' | 'createdAt' | 'updatedAt'>;

const DEFAULT_WEEKEND_DAYS = [5, 6];

function normalizeWeekendDays(days?: number[]): number[] {
  if (!Array.isArray(days)) return [...DEFAULT_WEEKEND_DAYS];
  return [...new Set(days.map(Number))].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
}

function weekendDaysEqual(a?: number[], b?: number[]): boolean {
  const left = normalizeWeekendDays(a);
  const right = normalizeWeekendDays(b);
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function locationPayload(input: CreateLocationInput | UpdateLocationInput) {
  return {
    name: input.name.trim(),
    code: input.code.trim(),
    type: input.type,
    description: input.description || null,
    address: input.address || null,
    contact_phone: input.contactPhone || null,
    contact_email: input.contactEmail || null,
    cover_image_url: input.coverImage || null,
    timezone: input.timezone,
    default_check_in_time: input.defaultCheckInTime || null,
    default_check_out_time: input.defaultCheckOutTime || null,
    status: input.status,
  };
}

export class SupabaseLocationActions {
  async create(input: CreateLocationInput): Promise<Location> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('locations')
      .insert({
        organization_id: input.organizationId,
        ...locationPayload(input),
      })
      .select('*')
      .single();

    if (error) throw error;

    const needsBookingSettings =
      input.publicBookable === true ||
      (input.weekendDays !== undefined && !weekendDaysEqual(input.weekendDays, DEFAULT_WEEKEND_DAYS));

    if (needsBookingSettings) {
      const { error: settingsError } = await client.rpc('update_location_booking_settings', {
        p_location_id: data.id,
        p_public_bookable: Boolean(input.publicBookable),
        p_weekend_days: normalizeWeekendDays(input.weekendDays),
      });
      if (settingsError) throw settingsError;

      const { data: reloaded, error: reloadError } = await client
        .from('locations')
        .select('*')
        .eq('id', data.id)
        .single();
      if (reloadError) throw reloadError;
      return mapLocationRow(reloaded);
    }

    return mapLocationRow(data);
  }

  async update(input: UpdateLocationInput): Promise<Location> {
    const client = requireSupabase();
    const payload = locationPayload(input);
    const { error } = await client.rpc('update_location_operational', {
      p_location_id: input.id,
      p_name: payload.name,
      p_code: payload.code,
      p_type: payload.type,
      p_description: payload.description,
      p_address: payload.address,
      p_contact_phone: payload.contact_phone,
      p_contact_email: payload.contact_email,
      p_cover_image_url: payload.cover_image_url,
      p_timezone: payload.timezone,
      p_default_check_in_time: payload.default_check_in_time,
      p_default_check_out_time: payload.default_check_out_time,
      p_status: payload.status,
    });
    if (error) throw error;

    if (input.publicBookable !== undefined || input.weekendDays !== undefined) {
      const weekendDays = normalizeWeekendDays(input.weekendDays);
      const { error: bookingError } = await client.rpc('update_location_booking_settings', {
        p_location_id: input.id,
        p_public_bookable: Boolean(input.publicBookable),
        p_weekend_days: weekendDays,
      });
      if (bookingError) {
        const isDefaultOnly = !input.publicBookable && weekendDaysEqual(weekendDays, DEFAULT_WEEKEND_DAYS);
        if (!(isMissingRpc(bookingError) && isDefaultOnly)) {
          throw bookingError;
        }
      }
    }

    const { data, error: reloadError } = await client
      .from('locations')
      .select('*')
      .eq('id', input.id)
      .single();
    if (reloadError) throw reloadError;
    return mapLocationRow(data);
  }
}

import type { Space } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { mapSpaceRow } from './mappers';
import { localizeTaskCompletionError } from '../../services/supabaseTaskService';

export type CreateSpaceInput = Omit<Space, 'id' | 'organizationId' | 'createdAt' | 'updatedAt'>;
export type UpdateSpaceInput = Omit<Space, 'organizationId' | 'createdAt' | 'updatedAt'>;

const SPACE_SELECT = '*, locations!inner(organization_id)';

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function definitionChanged(current: Space, input: UpdateSpaceInput): boolean {
  return current.name !== input.name.trim()
    || current.code !== input.code.trim()
    || current.type !== input.type
    || current.description !== input.description
    || current.capacity !== input.capacity
    || (current.floorZone || '') !== (input.floorZone || '')
    || !arraysEqual(current.images, input.images)
    || !arraysEqual(current.amenities, input.amenities);
}

function hasExplicitSpacePricing(input: CreateSpaceInput): boolean {
  const currency = (input.currency ?? 'VND').trim().toUpperCase();
  return input.publicBookable === true
    || input.nightlyRate != null
    || input.weekendRate != null
    || (input.cleaningFee ?? 0) > 0
    || input.includedGuests != null
    || (input.extraGuestFee ?? 0) > 0
    || currency !== 'VND';
}

function pricingChanged(current: Space, input: UpdateSpaceInput): boolean {
  const publicBookable = input.publicBookable !== undefined && Boolean(current.publicBookable) !== Boolean(input.publicBookable);
  const nightlyRate = input.nightlyRate !== undefined && (current.nightlyRate ?? null) !== (input.nightlyRate ?? null);
  const weekendRate = input.weekendRate !== undefined && (current.weekendRate ?? null) !== (input.weekendRate ?? null);
  const cleaningFee = input.cleaningFee !== undefined && Number(current.cleaningFee ?? 0) !== Number(input.cleaningFee ?? 0);
  const includedGuests = input.includedGuests !== undefined && (current.includedGuests ?? null) !== (input.includedGuests ?? null);
  const extraGuestFee = input.extraGuestFee !== undefined && Number(current.extraGuestFee ?? 0) !== Number(input.extraGuestFee ?? 0);
  const currency = input.currency !== undefined
    && (current.currency ?? 'VND').trim().toUpperCase() !== input.currency.trim().toUpperCase();
  return publicBookable || nightlyRate || weekendRate || cleaningFee || includedGuests || extraGuestFee || currency;
}

export class SupabaseSpaceActions {
  async create(input: CreateSpaceInput): Promise<Space> {
    const client = requireSupabase();
    const { data: id, error } = await client.rpc('create_space', {
      p_location_id: input.locationId,
      p_name: input.name,
      p_code: input.code,
      p_type: input.type,
      p_description: input.description || null,
      p_capacity: input.capacity,
      p_floor_zone: input.floorZone || null,
      p_images: input.images,
      p_amenities: input.amenities,
      p_operational_status: input.operationalStatus,
      p_housekeeping_status: input.housekeepingStatus,
    });
    if (error) throw error;

    const spaceId = String(id);
    if (hasExplicitSpacePricing(input)) {
      const { error: pricingError } = await client.rpc('update_space_pricing', {
        p_space_id: spaceId,
        p_public_bookable: Boolean(input.publicBookable),
        p_nightly_rate: input.nightlyRate ?? null,
        p_weekend_rate: input.weekendRate ?? null,
        p_cleaning_fee: input.cleaningFee ?? 0,
        p_included_guests: input.includedGuests ?? null,
        p_extra_guest_fee: input.extraGuestFee ?? 0,
        p_currency: (input.currency ?? 'VND').trim().toUpperCase() || 'VND',
      });
      if (pricingError) throw pricingError;
    }

    const { data, error: readError } = await client
      .from('spaces')
      .select(SPACE_SELECT)
      .eq('id', spaceId)
      .single();
    if (readError) throw readError;
    return mapSpaceRow(data);
  }

  async update(input: UpdateSpaceInput): Promise<Space> {
    const client = requireSupabase();
    const { data: currentRow, error: currentError } = await client
      .from('spaces')
      .select(SPACE_SELECT)
      .eq('id', input.id)
      .single();
    if (currentError) throw currentError;

    const current = mapSpaceRow(currentRow);
    if (current.locationId !== input.locationId) {
      throw new Error('Space Location cannot be changed through the Space update boundary.');
    }

    if (definitionChanged(current, input)) {
      const { error } = await client.rpc('update_space_definition', {
        p_space_id: input.id,
        p_name: input.name,
        p_code: input.code,
        p_type: input.type,
        p_description: input.description || null,
        p_capacity: input.capacity,
        p_floor_zone: input.floorZone || null,
        p_images: input.images,
        p_amenities: input.amenities,
      });
      if (error) throw error;
    }

    if (pricingChanged(current, input)) {
      const { error: pricingError } = await client.rpc('update_space_pricing', {
        p_space_id: input.id,
        p_public_bookable: input.publicBookable !== undefined ? Boolean(input.publicBookable) : Boolean(current.publicBookable),
        p_nightly_rate: input.nightlyRate !== undefined ? (input.nightlyRate ?? null) : (current.nightlyRate ?? null),
        p_weekend_rate: input.weekendRate !== undefined ? (input.weekendRate ?? null) : (current.weekendRate ?? null),
        p_cleaning_fee: input.cleaningFee !== undefined ? (input.cleaningFee ?? 0) : (current.cleaningFee ?? 0),
        p_included_guests: input.includedGuests !== undefined ? (input.includedGuests ?? null) : (current.includedGuests ?? null),
        p_extra_guest_fee: input.extraGuestFee !== undefined ? (input.extraGuestFee ?? 0) : (current.extraGuestFee ?? 0),
        p_currency: (input.currency ?? current.currency ?? 'VND').trim().toUpperCase() || 'VND',
      });
      if (pricingError) throw pricingError;
    }

    if (current.operationalStatus !== input.operationalStatus) {
      const { error } = await client.rpc('set_space_operational_status', {
        p_space_id: input.id,
        p_status: input.operationalStatus,
      });
      if (error) throw error;
    }

    if (current.housekeepingStatus !== input.housekeepingStatus) {
      const { error } = await client.rpc('set_space_housekeeping_status', {
        p_space_id: input.id,
        p_status: input.housekeepingStatus,
      });
      if (error) throw error;
    }

    const { data, error } = await client
      .from('spaces')
      .select(SPACE_SELECT)
      .eq('id', input.id)
      .single();
    if (error) throw error;
    return mapSpaceRow(data);
  }

  /**
   * Update only the requested operational/housekeeping statuses via their dedicated
   * trusted RPCs without reading or diffing a stale full-row Space snapshot.
   */
  async updateStatuses(
    spaceId: string,
    operational?: Space['operationalStatus'],
    occupancy?: Space['occupancyStatus'],
    housekeeping?: Space['housekeepingStatus']
  ): Promise<Space> {
    if (occupancy !== undefined) {
      throw new Error('Space occupancy is controlled by the Booking lifecycle.');
    }

    const client = requireSupabase();
    if (operational !== undefined) {
      const { error } = await client.rpc('set_space_operational_status', {
        p_space_id: spaceId,
        p_status: operational,
      });
      if (error) throw error;
    }

    if (housekeeping !== undefined) {
      const { error } = await client.rpc('set_space_housekeeping_status', {
        p_space_id: spaceId,
        p_status: housekeeping,
      });
      if (error) throw new Error(localizeTaskCompletionError(error.message));
    }

    const { data, error } = await client
      .from('spaces')
      .select(SPACE_SELECT)
      .eq('id', spaceId)
      .single();
    if (error) throw error;
    return mapSpaceRow(data);
  }
}

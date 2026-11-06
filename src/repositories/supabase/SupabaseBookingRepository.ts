import type { Booking } from '../../types';
import type { IBookingRepository } from '../types';
import { requireSupabase } from '../../lib/supabase';
import { mapBookingRow } from './mappers';
import { isMissingRpc } from './missingRpc';

const BOOKING_SELECT = `
  *,
  locations!inner(organization_id),
  space_reservations(space_id,reservation_kind)
`;

export class SupabaseBookingRepository implements IBookingRepository {
  async getAll(organizationId: string): Promise<Booking[]> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('read_bookings_for_app', {
      p_organization_id: organizationId,
    });

    if (error) throw error;
    return (Array.isArray(data) ? data : []).map(mapBookingRow);
  }

  /**
   * Bookings overlapping [from, to] plus every checked-in stay, with the same
   * visibility/redaction as getAll. Falls back to getAll while the windowed RPC
   * is not deployed yet.
   */
  async getWindow(organizationId: string, from: string, to: string): Promise<Booking[]> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('read_bookings_window_for_app', {
      p_organization_id: organizationId,
      p_from: from,
      p_to: to,
    });
    if (error) {
      if (isMissingRpc(error)) return this.getAll(organizationId);
      throw error;
    }
    return (Array.isArray(data) ? data : []).map(mapBookingRow);
  }

  async getByLocation(locationId: string): Promise<Booking[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('bookings')
      .select(BOOKING_SELECT)
      .eq('location_id', locationId)
      .order('start_at');

    if (error) throw error;
    return (data ?? []).map(mapBookingRow);
  }

  async getById(id: string): Promise<Booking | null> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('bookings')
      .select(BOOKING_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data ? mapBookingRow(data) : null;
  }

  async createWithConcurrencyCheck(
    bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<{ success: boolean; booking?: Booking; error?: string }> {
    try {
      const client = requireSupabase();
      const { data: bookingId, error } = await client.rpc('create_booking_with_spaces', {
        p_location_id: bookingData.locationId,
        p_space_ids: bookingData.spaceIds,
        p_customer_name: bookingData.customer.name,
        p_customer_identification: bookingData.customer.identification || null,
        p_start_at: bookingData.startDateTime,
        p_end_at: bookingData.endDateTime,
        p_type: bookingData.type,
        p_guest_count: bookingData.guestCount,
        p_customer_email: bookingData.customer.email || null,
        p_customer_phone: bookingData.customer.phone || null,
        p_source: bookingData.source || null,
        p_notes: bookingData.notes || null,
        p_special_requests: bookingData.specialRequests || null,
        p_base_amount: bookingData.pricing.baseAmount,
        p_cleaning_fee: bookingData.pricing.cleaningFee ?? 0,
        p_tax_amount: bookingData.pricing.taxAmount ?? 0,
        p_discount_amount: bookingData.pricing.discountAmount ?? 0,
        p_total_amount: bookingData.pricing.totalAmount,
        p_currency: bookingData.pricing.currency,
        p_deposit_amount: bookingData.depositAmount ?? 0,
      });

      if (error) return { success: false, error: error.message };

      // The trusted RPC returning a Booking UUID is the canonical commit
      // acknowledgement. A follow-up read is useful enrichment, but a read
      // failure after the commit must not be reported as a failed create: that
      // would invite a retry that can create a second canonical Booking.
      try {
        const booking = await this.getById(String(bookingId));
        return booking ? { success: true, booking } : { success: true };
      } catch (readError) {
        console.warn('Booking was created but the immediate read-after-write reload failed:', readError);
        return { success: true };
      }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Booking creation failed.' };
    }
  }

  async updateWithConcurrencyCheck(booking: Booking): Promise<{ success: boolean; error?: string }> {
    try {
      const client = requireSupabase();
      const { error } = await client.rpc('update_booking_with_spaces', {
        p_booking_id: booking.id,
        p_space_ids: booking.spaceIds,
        p_customer_name: booking.customer.name,
        p_start_at: booking.startDateTime,
        p_end_at: booking.endDateTime,
        p_type: booking.type,
        p_guest_count: booking.guestCount,
        p_customer_email: booking.customer.email || null,
        p_customer_phone: booking.customer.phone || null,
        p_customer_identification: booking.customer.identification || null,
        p_source: booking.source || null,
        p_booking_status: booking.bookingStatus,
        p_payment_status: booking.paymentStatus,
        p_base_amount: booking.pricing.baseAmount,
        p_cleaning_fee: booking.pricing.cleaningFee ?? 0,
        p_tax_amount: booking.pricing.taxAmount ?? 0,
        p_discount_amount: booking.pricing.discountAmount ?? 0,
        p_total_amount: booking.pricing.totalAmount,
        p_currency: booking.pricing.currency,
        p_deposit_amount: booking.depositAmount ?? 0,
        p_notes: booking.notes || null,
        p_special_requests: booking.specialRequests || null,
      });

      return error ? { success: false, error: error.message } : { success: true };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Booking update failed.' };
    }
  }

  async updateStatus(
    bookingId: string,
    newStatus: Booking['bookingStatus'],
    _locationId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const client = requireSupabase();
      const { error } = await client.rpc('set_booking_status', {
        p_booking_id: bookingId,
        p_status: newStatus,
      });
      return error ? { success: false, error: error.message } : { success: true };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Booking status update failed.' };
    }
  }

  async saveAll(): Promise<void> {
    throw new Error('Bulk booking writes are disabled. Use trusted booking RPCs.');
  }

  subscribe(organizationId: string, onData: (bookings: Booking[]) => void): () => void {
    let active = true;
    const refresh = async () => {
      try {
        const bookings = await this.getAll(organizationId);
        if (active) onData(bookings);
      } catch (error) {
        console.warn('Supabase booking refresh failed:', error);
      }
    };

    void refresh();
    const client = requireSupabase();
    const channel = client
      .channel(`lom-bookings-${organizationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bookings' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings' }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'space_reservations' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'space_reservations' }, refresh)
      .subscribe();

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }
}

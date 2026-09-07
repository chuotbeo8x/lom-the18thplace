import { supabase } from '../../lib/supabase';
import { Booking } from '../../types';
import { IBookingRepository } from '../types';

type BookingRow = {
  id: string;
  location_id: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  customer_identification: string | null;
  guest_count: number;
  start_at: string;
  end_at: string;
  type: Booking['type'];
  source: string | null;
  booking_status: Booking['bookingStatus'];
  payment_status: Booking['paymentStatus'];
  base_amount: number | string;
  cleaning_fee: number | string;
  tax_amount: number | string;
  discount_amount: number | string;
  total_amount: number | string;
  currency: string;
  deposit_amount: number | string;
  notes: string | null;
  special_requests: string | null;
  created_by_person_id: string | null;
  created_at: string;
  updated_at: string;
  locations?: { organization_id: string } | null;
  space_reservations?: { space_id: string }[] | null;
};

const n = (value: number | string | null | undefined) => Number(value ?? 0);

const toBooking = (row: BookingRow): Booking => ({
  id: row.id,
  organizationId: row.locations?.organization_id ?? '',
  locationId: row.location_id,
  spaceIds: [...new Set((row.space_reservations ?? []).map((r) => r.space_id))],
  customer: {
    name: row.customer_name,
    email: row.customer_email ?? '',
    phone: row.customer_phone ?? '',
    identification: row.customer_identification ?? undefined,
  },
  guestCount: row.guest_count,
  startDateTime: row.start_at,
  endDateTime: row.end_at,
  type: row.type,
  source: row.source ?? '',
  bookingStatus: row.booking_status,
  paymentStatus: row.payment_status,
  pricing: {
    baseAmount: n(row.base_amount),
    cleaningFee: n(row.cleaning_fee),
    taxAmount: n(row.tax_amount),
    discountAmount: n(row.discount_amount),
    totalAmount: n(row.total_amount),
    currency: row.currency.trim(),
  },
  depositAmount: n(row.deposit_amount),
  notes: row.notes ?? undefined,
  specialRequests: row.special_requests ?? undefined,
  createdBy: row.created_by_person_id ?? '',
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseBookingRepository implements IBookingRepository {
  private selection = '*, locations!inner(organization_id), space_reservations!left(space_id)';

  async getAll(orgId: string): Promise<Booking[]> {
    const { data, error } = await supabase
      .from('bookings')
      .select(this.selection)
      .eq('locations.organization_id', orgId)
      .order('start_at');
    if (error) throw error;
    return (data as unknown as BookingRow[]).map(toBooking);
  }

  async getByLocation(locationId: string): Promise<Booking[]> {
    const { data, error } = await supabase
      .from('bookings')
      .select(this.selection)
      .eq('location_id', locationId)
      .order('start_at');
    if (error) throw error;
    return (data as unknown as BookingRow[]).map(toBooking);
  }

  async getById(id: string): Promise<Booking | null> {
    const { data, error } = await supabase
      .from('bookings')
      .select(this.selection)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? toBooking(data as unknown as BookingRow) : null;
  }

  async createWithConcurrencyCheck(
    bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<{ success: boolean; booking?: Booking; error?: string }> {
    const { data, error } = await supabase.rpc('create_booking_with_spaces', {
      p_location_id: bookingData.locationId,
      p_space_ids: bookingData.spaceIds,
      p_customer_name: bookingData.customer.name,
      p_start_at: bookingData.startDateTime,
      p_end_at: bookingData.endDateTime,
      p_type: bookingData.type,
      p_guest_count: bookingData.guestCount,
      p_customer_email: bookingData.customer.email || null,
      p_customer_phone: bookingData.customer.phone || null,
      p_source: bookingData.source || null,
      p_notes: bookingData.notes ?? null,
      p_special_requests: bookingData.specialRequests ?? null,
      p_base_amount: bookingData.pricing.baseAmount,
      p_cleaning_fee: bookingData.pricing.cleaningFee ?? 0,
      p_tax_amount: bookingData.pricing.taxAmount ?? 0,
      p_discount_amount: bookingData.pricing.discountAmount ?? 0,
      p_total_amount: bookingData.pricing.totalAmount,
      p_currency: bookingData.pricing.currency,
      p_deposit_amount: bookingData.depositAmount ?? 0,
    });
    if (error) return { success: false, error: error.message };
    const booking = await this.getById(data as string);
    return booking ? { success: true, booking } : { success: false, error: 'Booking created but could not be reloaded.' };
  }

  async updateWithConcurrencyCheck(booking: Booking): Promise<{ success: boolean; error?: string }> {
    const { error } = await supabase.rpc('update_booking_with_spaces', {
      p_booking_id: booking.id,
      p_space_ids: booking.spaceIds,
      p_customer_name: booking.customer.name,
      p_start_at: booking.startDateTime,
      p_end_at: booking.endDateTime,
      p_type: booking.type,
      p_guest_count: booking.guestCount,
      p_customer_email: booking.customer.email || null,
      p_customer_phone: booking.customer.phone || null,
      p_customer_identification: booking.customer.identification ?? null,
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
      p_notes: booking.notes ?? null,
      p_special_requests: booking.specialRequests ?? null,
    });
    return error ? { success: false, error: error.message } : { success: true };
  }

  async updateStatus(
    bookingId: string,
    newStatus: Booking['bookingStatus'],
    _locationId: string
  ): Promise<{ success: boolean; error?: string }> {
    const { error } = await supabase.rpc('set_booking_status', {
      p_booking_id: bookingId,
      p_status: newStatus,
    });
    return error ? { success: false, error: error.message } : { success: true };
  }

  async saveAll(_bookings: Booking[]): Promise<void> {
    throw new Error('Legacy demo bulk seeding is intentionally unsupported by the Supabase booking repository.');
  }

  subscribe(orgId: string, onData: (bookings: Booking[]) => void): () => void {
    const refresh = async () => {
      try { onData(await this.getAll(orgId)); } catch (error) { console.warn('Bookings refresh error:', error); }
    };
    void refresh();
    const bookingChannel = supabase
      .channel(`bookings:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'space_reservations' }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(bookingChannel); };
  }
}

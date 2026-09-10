import type {
  Booking,
  Location,
  Organization,
  OrganizationMembership,
  Person,
  Space,
} from '../../types';

type JsonRecord = Record<string, any>;

function normalizeTime(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value) return fallback;
  return value.length >= 5 ? value.slice(0, 5) : value;
}

export function mapOrganizationRow(row: JsonRecord): Organization {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    logo: row.logo_url ?? undefined,
  };
}

export function mapMembershipRow(
  row: JsonRecord,
  assignedLocationIds: string[] = []
): OrganizationMembership {
  return {
    id: row.id,
    userId: row.user_id,
    organizationId: row.organization_id,
    personId: row.person_id ?? '',
    roles: row.roles ?? [],
    capabilities: row.capability_overrides ?? [],
    assignedLocationIds,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapPersonRow(
  row: JsonRecord,
  membership?: OrganizationMembership
): Person {
  const person: Person = {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    avatar: row.avatar_url ?? undefined,
    phone: row.phone ?? '',
    email: row.email ?? '',
    status: row.status,
    assignedLocationIds: membership?.assignedLocationIds ?? row.assigned_location_ids ?? [],
    roles: membership?.roles ?? row.roles ?? [],
    capabilities: membership?.capabilities,
    availabilityNote: row.availability_note ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  return Object.assign(person, { readAccess: row.read_scope ?? 'full' });
}

export function mapLocationRow(row: JsonRecord): Location {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    code: row.code,
    type: row.type,
    description: row.description ?? '',
    address: row.address ?? '',
    contactPhone: row.contact_phone ?? undefined,
    contactEmail: row.contact_email ?? undefined,
    coverImage: row.cover_image_url ?? undefined,
    timezone: row.timezone ?? 'Asia/Bangkok',
    defaultCheckInTime: normalizeTime(row.default_check_in_time, '14:00'),
    defaultCheckOutTime: normalizeTime(row.default_check_out_time, '12:00'),
    status: row.status,
    managerIds: [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSpaceRow(row: JsonRecord): Space {
  const location = Array.isArray(row.locations) ? row.locations[0] : row.locations;
  return {
    id: row.id,
    organizationId: row.organization_id ?? location?.organization_id ?? '',
    locationId: row.location_id,
    name: row.name,
    code: row.code,
    type: row.type,
    description: row.description ?? '',
    capacity: row.capacity ?? 1,
    floorZone: row.floor_zone ?? undefined,
    images: row.images ?? [],
    amenities: row.amenities ?? [],
    operationalStatus: row.operational_status,
    occupancyStatus: row.occupancy_status,
    housekeepingStatus: row.housekeeping_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBookingRow(row: JsonRecord): Booking {
  const location = Array.isArray(row.locations) ? row.locations[0] : row.locations;
  const reservations = (row.space_reservations ?? []) as JsonRecord[];
  const readAccess = row.read_scope ?? 'full';
  const booking: Booking = {
    id: row.id,
    organizationId: row.organization_id ?? location?.organization_id ?? '',
    locationId: row.location_id,
    spaceIds: reservations
      .filter((reservation) => reservation.reservation_kind === 'booking')
      .map((reservation) => reservation.space_id),
    customer: {
      name: row.customer_name ?? (readAccess === 'operations' ? 'Khách lưu trú' : 'Khách'),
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
    paymentStatus: row.payment_status ?? 'unpaid',
    pricing: {
      baseAmount: Number(row.base_amount ?? 0),
      cleaningFee: Number(row.cleaning_fee ?? 0),
      taxAmount: Number(row.tax_amount ?? 0),
      discountAmount: Number(row.discount_amount ?? 0),
      totalAmount: Number(row.total_amount ?? 0),
      currency: String(row.currency ?? 'VND').trim(),
    },
    depositAmount: Number(row.deposit_amount ?? 0),
    notes: row.notes ?? undefined,
    specialRequests: row.special_requests ?? undefined,
    createdBy: row.created_by_person_id ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  return Object.assign(booking, { readAccess });
}

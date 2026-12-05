// Deterministic, realistic data for the UI audit harness (never used by the app).
// Dates are relative to "now" so Today/Calendar views always have arrivals, departures
// and overdue work; the audit script freezes the clock for reproducible screenshots.
import type {
  ActivityLog, Asset, Booking, BookingPayment, BookingVoucher, InventoryCategory, InventoryItem, Location, LocationInventorySetting,
  MaintenanceIssue, Organization, Person, PersonRole, Space, SpaceRateRule, StockBalance, StockLocation, StockMovement, Task,
} from '../src/types';

const ORG = 'org-18';
const DAY = 86_400_000;
const now = Date.now();
const iso = (offsetDays: number, hour = 14, minute = 0) => {
  const d = new Date(now + offsetDays * DAY);
  d.setUTCHours(hour - 7, minute, 0, 0); // hour in Asia/Ho_Chi_Minh
  return d.toISOString();
};
const stamp = iso(-90, 9);
let seed = 18;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];

export const organization: Organization = { id: ORG, name: 'The 18th Place', code: 'the-18th-place' };

export const locations: Location[] = [
  {
    id: 'l1', organizationId: ORG, name: 'The 18th Place Hà Nội', code: 'HN', type: 'homestay',
    description: 'Cơ sở trung tâm phố cổ, 18 phòng ngủ và khu sinh hoạt chung.',
    address: 'Số 18 ngõ 45 phố Hàng Bạc, phường Hoàn Kiếm, quận Hoàn Kiếm, thành phố Hà Nội, Việt Nam',
    contactPhone: '0912 345 678', contactEmail: 'hanoi@the18thplace.vn', timezone: 'Asia/Ho_Chi_Minh',
    defaultCheckInTime: '14:00', defaultCheckOutTime: '12:00', status: 'active', managerIds: ['p-manager'],
    publicBookable: true, weekendDays: [5, 6],
    createdAt: stamp, updatedAt: stamp,
  },
  {
    id: 'l2', organizationId: ORG, name: 'The 18th Place Đà Lạt', code: 'DL', type: 'villa',
    description: 'Biệt thự đồi thông, 10 phòng, sân vườn và khu BBQ.',
    address: '18 Đường Khe Sanh, Phường 10, Đà Lạt, Lâm Đồng', contactPhone: '0263 382 1818',
    timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00', defaultCheckOutTime: '11:00', status: 'active',
    managerIds: [], publicBookable: false, weekendDays: [5, 6], createdAt: stamp, updatedAt: stamp,
  },
];

const person = (id: string, name: string, roles: PersonRole[], assignedLocationIds: string[], extra: Partial<Person> = {}): Person => ({
  id, organizationId: ORG, name, phone: '09' + String(10000000 + id.length * 1234567).slice(0, 8),
  email: `${id.replace('p-', '')}@the18thplace.vn`, status: 'active', roles, assignedLocationIds,
  createdAt: stamp, updatedAt: stamp, ...extra,
});

export const people: Person[] = [
  person('p-owner', 'Nguyễn Hoàng Giáp', ['owner'], []),
  person('p-admin', 'Trần Minh Anh', ['admin'], []),
  person('p-manager', 'Lê Thu Hà', ['location_manager'], ['l1']),
  person('p-reception', 'Phạm Ngọc Lan', ['reception'], ['l1']),
  person('p-reception2', 'Đỗ Quang Huy', ['reception'], ['l2']),
  person('p-housekeeping', 'Vũ Thị Mai', ['housekeeping'], ['l1']),
  person('p-housekeeping2', 'Hoàng Văn Nam', ['housekeeping'], ['l1'], { status: 'on_leave', availabilityNote: 'Nghỉ phép đến hết tuần' }),
  person('p-maintenance', 'Bùi Đức Thắng', ['maintenance'], ['l1', 'l2']),
  person('p-security', 'Ngô Văn Bình', ['security'], ['l1']),
  person('p-accountant', 'Đặng Thị Hồng Nhung', ['accountant'], ['l1', 'l2']),
  person('p-collaborator', 'Võ Minh Quân', ['collaborator'], ['l1']),
  person('p-multi', 'Nguyễn Thị Phương Thảo Hoàng Gia Bảo Ngọc', ['reception', 'accountant'], ['l1']),
];

export const AUDIT_ROLES = {
  owner: 'p-owner', admin: 'p-admin', location_manager: 'p-manager', reception: 'p-reception',
  housekeeping: 'p-housekeeping', maintenance: 'p-maintenance', security: 'p-security', accountant: 'p-accountant',
  collaborator: 'p-collaborator',
} as const;
export type AuditRole = keyof typeof AUDIT_ROLES;

const space = (id: string, locationId: string, name: string, code: string, floor: string, extra: Partial<Space> = {}): Space => ({
  id, organizationId: ORG, locationId, name, code, type: 'bedroom', description: '', capacity: 2, floorZone: floor,
  images: [], amenities: ['Điều hòa', 'Wifi', 'Nước nóng'], operationalStatus: 'active', occupancyStatus: 'vacant',
  housekeepingStatus: 'clean', publicBookable: true, nightlyRate: 850_000, weekendRate: 1_100_000, cleaningFee: 100_000,
  includedGuests: 2, extraGuestFee: 150_000, currency: 'VND', createdAt: stamp, updatedAt: stamp, ...extra,
});

export const spaces: Space[] = [
  ...Array.from({ length: 18 }, (_, i) => space(`s-hn-${i + 1}`, 'l1', `Phòng ${101 + (i % 6) + Math.floor(i / 6) * 100}`, `HN-${101 + (i % 6) + Math.floor(i / 6) * 100}`, `Tầng ${1 + Math.floor(i / 6)}`, {
    capacity: i % 4 === 0 ? 4 : 2,
    nightlyRate: i % 4 === 0 ? 1_200_000 : 850_000,
    weekendRate: i % 4 === 0 ? 1_550_000 : 1_100_000,
    housekeepingStatus: i % 5 === 1 ? 'dirty' : i % 7 === 2 ? 'inspecting' : 'clean',
    operationalStatus: i === 17 ? 'maintenance' : 'active',
  })),
  space('s-hn-lobby', 'l1', 'Sảnh & khu sinh hoạt chung tầng trệt', 'HN-LOBBY', 'Tầng trệt', { type: 'living_room', capacity: 20, publicBookable: false, nightlyRate: null, weekendRate: null, cleaningFee: 0, includedGuests: null, extraGuestFee: 0 }),
  ...Array.from({ length: 10 }, (_, i) => space(`s-dl-${i + 1}`, 'l2', `Villa phòng ${i + 1}`, `DL-${String(i + 1).padStart(2, '0')}`, i < 5 ? 'Khu A' : 'Khu B', {
    housekeepingStatus: i % 4 === 3 ? 'dirty' : 'clean',
    nightlyRate: 1_400_000,
    weekendRate: 1_800_000,
  })),
  space('s-dl-bbq', 'l2', 'Khu BBQ sân vườn', 'DL-BBQ', 'Sân vườn', { type: 'bbq_area', capacity: 30, publicBookable: false, nightlyRate: null, weekendRate: null, cleaningFee: 0, includedGuests: null, extraGuestFee: 0 }),
];

const guests = ['Nguyễn Văn An', 'Trần Thị Bích', 'Lê Hoàng Long', 'Phạm Minh Châu', 'Emily Johnson', 'Kim Min-jun',
  'Hoàng Thị Thu Trang', 'Đỗ Đức Mạnh', 'Vũ Ngọc Ánh', 'Nguyễn Thị Phương Thảo Hoàng Gia Bảo Ngọc (đoàn công ty)'];
const sources = ['Booking.com', 'Airbnb', 'Trực tiếp', 'Agoda', 'Facebook'];

const bookings: Booking[] = [];
const bedrooms = (loc: string) => spaces.filter((s) => s.locationId === loc && s.type === 'bedroom');
const addBooking = (loc: string, startDay: number, nights: number, status: Booking['bookingStatus'], roomIndex: number, extra: Partial<Booking> = {}) => {
  const rooms = bedrooms(loc);
  const n = bookings.length + 1;
  const total = 650_000 * nights + (roomIndex % 3) * 150_000;
  bookings.push({
    id: `b-${n}`, organizationId: ORG, locationId: loc, spaceIds: [rooms[roomIndex % rooms.length].id],
    customer: { name: guests[n % guests.length], email: `guest${n}@mail.com`, phone: `0987 ${String(100000 + n * 37).slice(0, 6)}` },
    guestCount: 1 + (n % 3), startDateTime: iso(startDay, 14), endDateTime: iso(startDay + nights, 12), type: 'overnight',
    source: pick(sources), bookingStatus: status,
    paymentStatus: status === 'checked_out' ? 'paid' : status === 'checked_in' ? pick(['partial', 'paid'] as const) : pick(['unpaid', 'partial'] as const),
    pricing: { baseAmount: total, totalAmount: total, currency: 'VND' }, depositAmount: Math.round(total * 0.3),
    notes: n % 4 === 0 ? 'Khách đến muộn khoảng 22h, cần để chìa khóa tại quầy.' : undefined,
    specialRequests: n % 5 === 0 ? 'Giường phụ cho trẻ em, phòng không hút thuốc.' : undefined,
    createdBy: 'p-reception', createdAt: iso(startDay - 10, 10), updatedAt: iso(startDay - 1, 10), ...extra,
  });
};
// In-house now, arrivals today, departures today, upcoming, history.
[0, 3, 6, 9].forEach((r, i) => addBooking('l1', -2 + (i % 2), 3, 'checked_in', r));
[1, 4, 7].forEach((r) => addBooking('l1', 0, 2, 'confirmed', r));
addBooking('l1', 0, 1, 'pending', 10);
addBooking('l1', 2, 2, 'pending', 12, {
  source: 'website',
  guestCount: 3,
  voucherCode: 'WELCOME10',
  pricing: {
    baseAmount: 2_100_000,
    extraGuestFeeTotal: 200_000,
    cleaningFee: 100_000,
    discountAmount: 220_000,
    totalAmount: 1_980_000,
    currency: 'VND',
  },
});
[2, 5].forEach((r) => addBooking('l1', -3, 3, 'checked_in', r)); // departing today
addBooking('l1', -4, 3, 'checked_out', 11);
for (let d = 1; d <= 20; d++) addBooking('l1', d, 1 + (d % 3), d % 6 === 0 ? 'inquiry' : 'confirmed', (d * 5) % 17);
for (let d = -25; d <= -5; d += 2) addBooking('l1', d, 2, d % 7 === 0 ? 'no_show' : d % 9 === 0 ? 'cancelled' : 'checked_out', (-d) % 17);
[0, 2].forEach((r) => addBooking('l2', -1, 3, 'checked_in', r));
addBooking('l2', 0, 2, 'confirmed', 4);
for (let d = 2; d <= 14; d += 3) addBooking('l2', d, 2, 'confirmed', d % 10);
export { bookings };

export const spaceRateRules: SpaceRateRule[] = [
  {
    id: 'rr-1',
    organizationId: ORG,
    locationId: 'l1',
    name: 'Phụ thu dịp Lễ cuối năm',
    ruleType: 'holiday',
    startDate: '2026-12-30',
    endDate: '2027-01-03',
    adjustmentType: 'percent',
    adjustmentValue: 30,
    minNights: 1,
    allowPromotion: false,
    priority: 10,
    active: true,
    createdAt: stamp,
    updatedAt: stamp,
  },
  {
    id: 'rr-2',
    organizationId: ORG,
    locationId: 'l1',
    spaceId: 's-hn-1',
    name: 'Ưu đãi đặt từ 3 đêm',
    ruleType: 'promotion',
    startDate: '2026-10-01',
    endDate: '2026-12-28',
    daysOfWeek: [1, 2, 3, 4],
    adjustmentType: 'percent',
    adjustmentValue: -15,
    minNights: 3,
    allowPromotion: true,
    priority: 5,
    active: true,
    createdAt: stamp,
    updatedAt: stamp,
  },
];

export const bookingVouchers: BookingVoucher[] = [
  {
    id: 'vc-1',
    organizationId: ORG,
    locationId: 'l1',
    code: 'WELCOME10',
    name: 'Ưu đãi khách mới đặt trực tuyến',
    discountType: 'percent',
    discountValue: 10,
    maxDiscountAmount: 300_000,
    minSubtotal: 500_000,
    minNights: 1,
    maxUses: 100,
    usedCount: 12,
    allowOnHoliday: false,
    stackableWithPromotion: false,
    active: true,
    createdAt: stamp,
    updatedAt: stamp,
  },
  {
    id: 'vc-2',
    organizationId: ORG,
    locationId: 'l2',
    code: 'DALAT200',
    name: 'Giảm trực tiếp 200K cho Villa Đà Lạt',
    discountType: 'fixed_amount',
    discountValue: 200_000,
    minSubtotal: 1_000_000,
    minNights: 2,
    usedCount: 3,
    allowOnHoliday: true,
    stackableWithPromotion: true,
    active: true,
    createdAt: stamp,
    updatedAt: stamp,
  },
];

export const bookingPayments: BookingPayment[] = bookings
  .filter((b) => b.paymentStatus !== 'unpaid')
  .map((b, i): BookingPayment => {
    const amount = b.paymentStatus === 'paid' ? b.pricing.totalAmount : (b.depositAmount ?? Math.round(b.pricing.totalAmount * 0.3));
    return {
      id: `bp-${i + 1}`,
      organizationId: ORG,
      bookingId: b.id,
      locationId: b.locationId,
      type: b.paymentStatus === 'paid' ? 'payment' : 'deposit',
      amount,
      currency: b.pricing.currency,
      method: (['bank_transfer', 'cash', 'card', 'ota'] as const)[i % 4],
      referenceNo: `REF-${1000 + i}`,
      note: 'Đối soát tự động audit fixture',
      receivedAt: b.updatedAt,
      recordedByPersonId: 'p-reception',
      recordedByName: 'Phạm Ngọc Lan',
      createdAt: b.updatedAt,
    };
  });

const checklist = (prefix: string, items: string[], done = 0) =>
  items.map((text, i) => ({ id: `${prefix}-c${i}`, text, completed: i < done }));
const tasks: Task[] = [];
const addTask = (t: Partial<Task> & Pick<Task, 'title' | 'type' | 'locationId'>) => {
  const n = tasks.length + 1;
  tasks.push({
    id: `t-${n}`, organizationId: ORG, description: '', priority: 'normal', dueAt: iso(0, 16), status: 'todo', checklist: [],
    createdAt: iso(-1, 9), updatedAt: iso(-1, 9), ...t,
  });
};
const turnover = ['Thay ga gối, khăn tắm', 'Lau dọn phòng tắm', 'Bổ sung nước uống & đồ dùng', 'Kiểm tra minibar', 'Hút bụi, lau sàn'];
bookings.filter((b) => b.bookingStatus === 'checked_out' && b.locationId === 'l1').slice(0, 3).forEach((b, i) =>
  addTask({
    title: `Dọn phòng sau trả phòng — ${spaces.find((s) => s.id === b.spaceIds[0])?.name}`, type: 'housekeeping', locationId: 'l1',
    spaceId: b.spaceIds[0], bookingId: b.id, systemKey: 'booking_post_checkout', assignedTo: 'p-housekeeping',
    status: i === 0 ? 'in_progress' : 'completed', priority: 'high', checklist: checklist(`t-turn-${i}`, turnover, i === 0 ? 2 : 5),
    dueAt: iso(0, 13), completedAt: i ? iso(-1, 15) : undefined,
  }));
bookings.filter((b) => b.bookingStatus === 'confirmed' && b.startDateTime.slice(0, 10) === iso(0).slice(0, 10)).forEach((b) =>
  addTask({
    title: `Chuẩn bị phòng đón khách — ${spaces.find((s) => s.id === b.spaceIds[0])?.name}`, type: 'housekeeping', locationId: b.locationId,
    spaceId: b.spaceIds[0], bookingId: b.id, systemKey: 'booking_pre_arrival', assignedTo: 'p-housekeeping', priority: 'high',
    checklist: checklist(`t-pre-${b.id}`, ['Kiểm tra phòng sạch', 'Đặt welcome kit', 'Bật điều hòa trước 30 phút'], 1), dueAt: iso(0, 13, 30),
  }));
addTask({ title: 'Kiểm tra định kỳ hệ thống PCCC tầng 2', type: 'inspection', locationId: 'l1', assignedTo: 'p-security', dueAt: iso(-2, 10), priority: 'high' });
addTask({ title: 'Sửa vòi sen phòng 204 bị rò nước', type: 'maintenance', locationId: 'l1', spaceId: 's-hn-10', assignedTo: 'p-maintenance', dueAt: iso(-1, 17), priority: 'urgent', status: 'in_progress', issueId: 'i-1' });
addTask({ title: 'Giặt rèm phòng khu A', type: 'housekeeping', locationId: 'l2', assignedTo: undefined, dueAt: iso(2, 10), priority: 'low' });
addTask({ title: 'Chuẩn bị tiệc BBQ cho đoàn 25 khách', type: 'setup', locationId: 'l2', spaceId: 's-dl-bbq', dueAt: iso(1, 17), priority: 'high',
  checklist: checklist('t-bbq', ['Đặt than & bếp', 'Bàn ghế 25 chỗ', 'Đèn sân vườn', 'Dọn dẹp sau tiệc'], 0) });
addTask({ title: 'Đón khách sân bay (chuyến VN1234 lúc 21:40)', type: 'guest_service', locationId: 'l1', assignedTo: 'p-reception', dueAt: iso(0, 21, 40) });
addTask({ title: 'Kiểm kê kho đồ dùng tháng này', type: 'other', locationId: 'l1', status: 'blocked', description: 'Chờ nhà cung cấp giao hàng.', dueAt: iso(3, 9) });
for (let i = 0; i < 12; i++) addTask({ title: `Dọn phòng định kỳ ${101 + i}`, type: 'housekeeping', locationId: 'l1', status: 'completed', dueAt: iso(-i - 1, 11), completedAt: iso(-i - 1, 12), assignedTo: 'p-housekeeping' });
export { tasks };

export const assets: Asset[] = [
  ...['Điều hòa Daikin 12000BTU', 'Tivi Samsung 43 inch', 'Bình nóng lạnh Ariston 30L', 'Tủ lạnh mini Aqua 50L'].flatMap((name, k) =>
    Array.from({ length: 5 }, (_, i): Asset => ({
      id: `a-${k}-${i}`, organizationId: ORG, locationId: i < 4 ? 'l1' : 'l2', spaceId: i < 4 ? `s-hn-${i * 4 + k + 1}` : `s-dl-${k + 1}`,
      code: `AS-${['AC', 'TV', 'WH', 'FR'][k]}-${String(i + 1).padStart(3, '0')}`, name, category: ['Điện lạnh', 'Điện tử', 'Nước', 'Điện lạnh'][k],
      condition: (i === 2 && k === 2) ? 'damaged' : (i === 1 && k === 0) ? 'needs_attention' : 'good', purchaseDate: '2024-03-15',
      purchasePrice: [8_500_000, 7_200_000, 3_100_000, 2_400_000][k], warrantyUntil: '2027-03-15', supplier: 'Điện máy Xanh',
      createdAt: stamp, updatedAt: stamp,
    }))),
];

export const maintenanceIssues: MaintenanceIssue[] = [
  { id: 'i-1', organizationId: ORG, locationId: 'l1', spaceId: 's-hn-10', reportedBy: 'p-housekeeping', assignedTo: 'p-maintenance', severity: 'high', description: 'Vòi sen phòng 204 rò nước liên tục, sàn nhà tắm đọng nước.', status: 'in_progress', reportedAt: iso(-1, 9) },
  { id: 'i-2', organizationId: ORG, locationId: 'l1', spaceId: 's-hn-18', assetId: 'a-2-2', reportedBy: 'p-reception', severity: 'critical', description: 'Bình nóng lạnh phòng 306 bị chập điện, đã ngắt cầu dao, phòng tạm khóa.', status: 'reported', reportedAt: iso(0, 8) },
  { id: 'i-3', organizationId: ORG, locationId: 'l1', spaceId: 's-hn-1', assetId: 'a-0-1', reportedBy: 'p-housekeeping', severity: 'normal', description: 'Điều hòa phòng 101 kêu to khi chạy chế độ mát.', status: 'assigned', assignedTo: 'p-maintenance', reportedAt: iso(-3, 15) },
  { id: 'i-4', organizationId: ORG, locationId: 'l2', spaceId: 's-dl-bbq', reportedBy: 'p-reception2', severity: 'low', description: 'Đèn sân vườn khu BBQ hỏng 2 bóng.', status: 'triaged', reportedAt: iso(-5, 18) },
  { id: 'i-5', organizationId: ORG, locationId: 'l1', reportedBy: 'p-security', severity: 'normal', description: 'Khóa cửa sau khu bếp bị kẹt.', status: 'resolved', resolution: 'Đã thay ổ khóa mới.', cost: 450_000, reportedAt: iso(-10, 10), resolvedAt: iso(-9, 11) },
  { id: 'i-6', organizationId: ORG, locationId: 'l1', spaceId: 's-hn-3', reportedBy: 'p-housekeeping', severity: 'low', description: 'Rèm cửa phòng 103 bị bung móc.', status: 'closed', resolution: 'Đã sửa.', reportedAt: iso(-20, 10), resolvedAt: iso(-19, 10), closedAt: iso(-19, 12) },
];

export const inventoryCategories: InventoryCategory[] = [
  { id: 'c-amenity', organizationId: ORG, name: 'Đồ dùng phòng', active: true, createdAt: stamp, updatedAt: stamp },
  { id: 'c-clean', organizationId: ORG, name: 'Hóa chất vệ sinh', active: true, createdAt: stamp, updatedAt: stamp },
  { id: 'c-food', organizationId: ORG, name: 'Đồ uống & minibar', active: true, createdAt: stamp, updatedAt: stamp },
];
const item = (id: string, categoryId: string, name: string, code: string, baseUnit: string, minimumStock: number): InventoryItem =>
  ({ id, organizationId: ORG, categoryId, name, code, baseUnit, minimumStock, active: true, createdAt: stamp, updatedAt: stamp });
export const inventoryItems: InventoryItem[] = [
  item('it-shampoo', 'c-amenity', 'Dầu gội thảo mộc 30ml', 'SHAMPOO-30', 'chai', 50),
  item('it-soap', 'c-amenity', 'Xà bông cục 20g', 'SOAP-20', 'bánh', 60),
  item('it-tooth', 'c-amenity', 'Bộ bàn chải kem đánh răng', 'TOOTH-KIT', 'bộ', 60),
  item('it-tissue', 'c-amenity', 'Giấy vệ sinh 2 lớp', 'TISSUE-2L', 'cuộn', 80),
  item('it-floor', 'c-clean', 'Nước lau sàn hương chanh 5L', 'FLOOR-5L', 'can', 4),
  item('it-bleach', 'c-clean', 'Nước tẩy Javel 1L', 'JAVEL-1L', 'chai', 6),
  item('it-water', 'c-food', 'Nước suối 500ml', 'WATER-500', 'chai', 120),
  item('it-coffee', 'c-food', 'Cà phê hòa tan gói', 'COFFEE-G', 'gói', 100),
];
const stockLocation = (id: string, locationId: string, name: string, code: string, description = ''): StockLocation =>
  ({ id, organizationId: ORG, locationId, name, code, description, active: true, createdAt: stamp, updatedAt: stamp });
export const stockLocations: StockLocation[] = [
  stockLocation('sl-hn-main', 'l1', 'Kho tổng tầng hầm', 'HN-WH', 'Kho chính, chìa khóa tại quầy lễ tân'),
  stockLocation('sl-hn-hk', 'l1', 'Tủ buồng phòng tầng 2', 'HN-HK2'),
  stockLocation('sl-dl-main', 'l2', 'Kho villa', 'DL-WH'),
];
const quantities: Record<string, [number, number, number]> = {
  'it-shampoo': [140, 18, 40], 'it-soap': [35, 10, 22], 'it-tooth': [0, 4, 15], 'it-tissue': [210, 30, 60],
  'it-floor': [2, 0, 3], 'it-bleach': [12, 2, 5], 'it-water': [300, 48, 90], 'it-coffee': [0, 0, 0],
};
export const stockBalances: StockBalance[] = Object.entries(quantities).flatMap(([itemId, qty]) =>
  stockLocations.map((sl, i) => ({
    id: `${itemId}_${sl.id}`, organizationId: ORG, locationId: sl.locationId, inventoryItemId: itemId, stockLocationId: sl.id,
    quantity: qty[i], updatedAt: iso(-1, 10),
  })));
export const locationInventorySettings: LocationInventorySetting[] = [
  { id: 'l2_it-water', organizationId: ORG, locationId: 'l2', inventoryItemId: 'it-water', minimumStock: 60, active: true, updatedAt: stamp },
];
export const stockMovements: StockMovement[] = Array.from({ length: 40 }, (_, i): StockMovement => {
  const type = (['stock_in', 'consumption', 'transfer', 'consumption', 'adjustment_out', 'damaged'] as const)[i % 6];
  const it = inventoryItems[i % inventoryItems.length];
  return {
    id: `m-${i}`, organizationId: ORG, locationId: 'l1', inventoryItemId: it.id, type,
    fromStockLocationId: type === 'stock_in' ? undefined : type === 'transfer' ? 'sl-hn-main' : 'sl-hn-hk',
    toStockLocationId: type === 'stock_in' ? 'sl-hn-main' : type === 'transfer' ? 'sl-hn-hk' : undefined,
    quantity: 1 + (i * 7) % 30, unit: it.baseUnit, reason: i % 3 === 0 ? 'Cấp phát định kỳ buồng phòng' : undefined,
    performedBy: pick(['Vũ Thị Mai', 'Lê Thu Hà', 'Phạm Ngọc Lan']), createdAt: iso(-Math.floor(i / 3), 8 + (i % 10)),
  };
});

const actions: Array<[ActivityLog['entityType'], string, string]> = [
  ['booking', 'BOOKING_CHECKED_IN', 'Nhận phòng cho khách'], ['booking', 'BOOKING_CREATED', 'Tạo đặt phòng mới'],
  ['task', 'TASK_COMPLETED', 'Hoàn thành dọn phòng'], ['issue', 'ISSUE_REPORTED', 'Báo sự cố'],
  ['inventory', 'STOCK_MOVEMENT', 'Xuất vật tư cho buồng phòng'], ['space', 'SPACE_STATUS', 'Cập nhật trạng thái phòng sạch'],
];
export const activityLogs: ActivityLog[] = Array.from({ length: 120 }, (_, i): ActivityLog => {
  const [entityType, action, description] = actions[i % actions.length];
  const actor = people[(i % 5) + 2];
  return {
    id: `log-${i}`, organizationId: ORG, locationId: i % 7 === 0 ? undefined : i % 4 === 0 ? 'l2' : 'l1', actorId: actor.id, actorName: actor.name,
    entityType, entityId: `${entityType}-${i}`, action, description: `${description} #${1000 - i}`, createdAt: iso(-Math.floor(i / 8), 20 - (i % 12)),
  };
});

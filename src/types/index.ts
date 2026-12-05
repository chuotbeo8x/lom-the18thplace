export type LocationStatus = 'active' | 'inactive' | 'maintenance';

export interface Location {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  type: string;
  description: string;
  address: string;
  contactPhone?: string;
  contactEmail?: string;
  coverImage?: string;
  timezone: string;
  defaultCheckInTime: string;
  defaultCheckOutTime: string;
  status: LocationStatus;
  managerIds: string[];
  publicBookable?: boolean;
  weekendDays?: number[];
  createdAt: string;
  updatedAt: string;
}

export type SpaceType =
  | 'bedroom'
  | 'living_room'
  | 'kitchen'
  | 'garden'
  | 'warehouse'
  | 'parking'
  | 'swimming_pool'
  | 'meeting_room'
  | 'event_area'
  | 'bbq_area'
  | 'other';

export type SpaceOperationalStatus = 'active' | 'maintenance' | 'unavailable';
export type SpaceOccupancyStatus = 'vacant' | 'reserved' | 'occupied';
export type SpaceHousekeepingStatus = 'clean' | 'dirty' | 'inspecting';

export interface Space {
  id: string;
  organizationId: string;
  locationId: string;
  name: string;
  code: string;
  type: SpaceType;
  description: string;
  capacity: number;
  floorZone?: string;
  images: string[];
  amenities: string[];
  operationalStatus: SpaceOperationalStatus;
  occupancyStatus: SpaceOccupancyStatus;
  housekeepingStatus: SpaceHousekeepingStatus;
  publicBookable?: boolean;
  nightlyRate?: number | null;
  weekendRate?: number | null;
  cleaningFee?: number;
  includedGuests?: number | null;
  extraGuestFee?: number;
  currency?: string;
  createdAt: string;
  updatedAt: string;
}

export type BookingType = 'overnight' | 'day_use' | 'event' | 'internal' | 'maintenance_block';
export type BookingStatus =
  | 'draft'
  | 'inquiry'
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'no_show';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';
export type BookingPaymentType = 'deposit' | 'payment' | 'refund' | 'adjustment';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'ota' | 'other';

export interface BookingPayment {
  id: string;
  organizationId: string;
  locationId: string;
  bookingId: string;
  type: BookingPaymentType;
  amount: number;
  currency: string;
  method: PaymentMethod;
  referenceNo?: string;
  note?: string;
  receivedAt: string;
  recordedByPersonId?: string;
  recordedByName: string;
  createdAt: string;
}

export interface CustomerGuest {
  name: string;
  email: string;
  phone: string;
  identification?: string;
}

export interface Booking {
  id: string;
  organizationId: string;
  locationId: string;
  spaceIds: string[];
  customer: CustomerGuest;
  guestCount: number;
  startDateTime: string;
  endDateTime: string;
  type: BookingType;
  source: string;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  pricing: {
    baseAmount: number;
    cleaningFee?: number;
    extraGuestFeeTotal?: number;
    taxAmount?: number;
    discountAmount?: number;
    totalAmount: number;
    currency: string;
  };
  depositAmount?: number;
  voucherId?: string;
  voucherCode?: string;
  notes?: string;
  specialRequests?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskType = 'housekeeping' | 'maintenance' | 'inspection' | 'guest_service' | 'setup' | 'other';
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'completed' | 'cancelled';

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface Task {
  readonly systemKey?: string;
  id: string;
  organizationId: string;
  locationId: string;
  spaceId?: string;
  bookingId?: string;
  assetId?: string;
  issueId?: string;
  title: string;
  description: string;
  type: TaskType;
  priority: TaskPriority;
  assignedTo?: string;
  dueAt: string;
  status: TaskStatus;
  checklist: ChecklistItem[];
  completionNote?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PersonRole =
  | 'owner'
  | 'admin'
  | 'location_manager'
  | 'reception'
  | 'housekeeping'
  | 'maintenance'
  | 'security'
  | 'accountant'
  | 'collaborator';

export type Capability =
  | 'manageOrganization'
  | 'manageLocations'
  | 'manageSpaces'
  | 'manageBookings'
  | 'manageAssets'
  | 'manageTasks'
  | 'assignTasks'
  | 'manageMaintenance'
  | 'managePeople'
  | 'manageFinance'
  | 'viewReports'
  | 'manageSettings'
  | 'viewInventory'
  | 'manageInventoryItems'
  | 'manageStockLocations'
  | 'recordStockMovement'
  | 'adjustStock'
  | 'viewStockHistory';

export type PersonStatus = 'active' | 'inactive' | 'on_leave';

export interface Person {
  id: string;
  organizationId: string;
  name: string;
  avatar?: string;
  phone: string;
  email: string;
  status: PersonStatus;
  assignedLocationIds: string[];
  roles: PersonRole[];
  capabilities?: Capability[];
  availabilityNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type AssetCondition = 'good' | 'needs_attention' | 'damaged' | 'lost' | 'disposed';

export interface Asset {
  id: string;
  organizationId: string;
  locationId: string;
  spaceId?: string;
  code: string;
  name: string;
  category: string;
  description?: string;
  condition: AssetCondition;
  purchaseDate?: string;
  purchasePrice?: number;
  warrantyUntil?: string;
  supplier?: string;
  images?: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type IssueSeverity = 'low' | 'normal' | 'high' | 'critical';
export type IssueStatus = 'reported' | 'triaged' | 'assigned' | 'in_progress' | 'resolved' | 'closed';

export interface MaintenanceIssue {
  id: string;
  organizationId: string;
  locationId: string;
  spaceId?: string;
  assetId?: string;
  reportedBy: string;
  assignedTo?: string;
  severity: IssueSeverity;
  description: string;
  images?: string[];
  status: IssueStatus;
  resolution?: string;
  cost?: number;
  reportedAt: string;
  resolvedAt?: string;
  closedAt?: string;
  updatedAt?: string;
}

export interface ActivityLog {
  id: string;
  organizationId: string;
  locationId?: string;
  actorId: string;
  actorName: string;
  entityType: 'booking' | 'space' | 'task' | 'asset' | 'issue' | 'location' | 'person' | 'inventory';
  entityId: string;
  action: string;
  description: string;
  previousData?: Record<string, any>;
  newData?: Record<string, any>;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  code: string;
  logo?: string;
}

export interface OrganizationMembership {
  id: string;
  userId: string; // Supabase Auth user ID
  organizationId: string;
  personId: string;
  roles: PersonRole[];
  capabilities?: Capability[];
  assignedLocationIds: string[];
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface InventoryCategory {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItem {
  id: string;
  organizationId: string;
  categoryId: string;
  name: string;
  code: string;
  description?: string;
  baseUnit: string;
  minimumStock: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StockLocation {
  id: string;
  organizationId: string;
  locationId: string;
  name: string;
  code: string;
  spaceId?: string;
  description?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocationInventorySetting {
  id: string;
  organizationId: string;
  locationId: string;
  inventoryItemId: string;
  minimumStock: number;
  active: boolean;
  updatedAt: string;
}

export interface StockBalance {
  id: string;
  organizationId: string;
  locationId: string;
  inventoryItemId: string;
  stockLocationId: string;
  quantity: number;
  updatedAt: string;
}

export type StockMovementType =
  | 'stock_in'
  | 'stock_out'
  | 'transfer'
  | 'consumption'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'damaged'
  | 'lost';

export interface StockMovement {
  id: string;
  organizationId: string;
  locationId: string;
  inventoryItemId: string;
  type: StockMovementType;
  fromStockLocationId?: string;
  toStockLocationId?: string;
  quantity: number;
  unit: string;
  reason?: string;
  note?: string;
  referenceType?: 'booking' | 'task' | 'space' | 'issue' | 'manual';
  referenceId?: string;
  performedBy: string;
  createdAt: string;
}

export type LowStockStatus = 'healthy' | 'low_stock' | 'out_of_stock';

export interface ItemStockSummary {
  inventoryItemId: string;
  totalQuantity: number;
  minimumStock: number;
  status: LowStockStatus;
}

export type SpaceRateRuleType = 'holiday' | 'promotion' | 'custom';
export type RateAdjustmentType = 'fixed_price' | 'percent' | 'fixed_delta';

export interface SpaceRateRule {
  id: string;
  organizationId: string;
  locationId: string;
  spaceId?: string;
  name: string;
  ruleType: SpaceRateRuleType;
  startDate: string;
  endDate: string;
  daysOfWeek?: number[];
  adjustmentType: RateAdjustmentType;
  adjustmentValue: number;
  minNights: number;
  allowPromotion: boolean;
  priority: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type VoucherDiscountType = 'percent' | 'fixed_amount';

export interface BookingVoucher {
  id: string;
  organizationId: string;
  locationId: string;
  spaceId?: string;
  code: string;
  name: string;
  discountType: VoucherDiscountType;
  discountValue: number;
  maxDiscountAmount?: number;
  minSubtotal: number;
  minNights: number;
  validFrom?: string;
  validTo?: string;
  maxUses?: number;
  usedCount: number;
  allowOnHoliday: boolean;
  stackableWithPromotion: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BookingQuoteAppliedRule {
  id: string;
  name: string;
  ruleType: SpaceRateRuleType;
  adjustmentType: RateAdjustmentType;
  adjustmentValue: number;
}

export interface BookingQuoteNightlyItem {
  date: string;
  spaceId: string;
  spaceName: string;
  dayOfWeek: number;
  baseKind: 'weekday' | 'weekend';
  baseRate: number;
  afterOverride: number;
  promotionDiscount: number;
  finalRate: number;
  overrideRule: string | null;
  promotionRule: string | null;
}

export interface BookingQuoteResult {
  locationId: string;
  checkIn: string;
  checkOut: string;
  startAt: string;
  endAt: string;
  nights: number;
  guestCount: number;
  includedGuests: number;
  extraGuests: number;
  roomSubtotal: number;
  extraGuestFeeTotal: number;
  baseAmount: number;
  cleaningFee: number;
  promotionDiscount: number;
  voucherDiscount: number;
  discountAmount: number;
  totalAmount: number;
  currency: string;
  voucherId: string | null;
  voucherCode: string | null;
  appliedRules: BookingQuoteAppliedRule[];
  nightlyBreakdown: BookingQuoteNightlyItem[];
}

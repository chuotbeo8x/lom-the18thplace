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
  startDateTime: string; // ISO date or string YYYY-MM-DDTHH:mm
  endDateTime: string;
  type: BookingType;
  source: string;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  pricing: {
    baseAmount: number;
    cleaningFee?: number;
    taxAmount?: number;
    discountAmount?: number;
    totalAmount: number;
    currency: string;
  };
  depositAmount?: number;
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
  assignedTo?: string; // Person ID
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
  reportedBy: string; // Person ID or name
  assignedTo?: string; // Person ID
  severity: IssueSeverity;
  description: string;
  images?: string[];
  status: IssueStatus;
  resolution?: string;
  cost?: number;
  reportedAt: string;
  resolvedAt?: string;
  closedAt?: string;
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
  id: string; // ${userId}_${organizationId}
  userId: string; // Firebase Auth UID or persona ID
  organizationId: string;
  personId: string;
  roles: PersonRole[];
  capabilities?: Capability[];
  assignedLocationIds: string[];
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface SpaceReservationInterval {
  bookingId: string;
  startDateTime: string;
  endDateTime: string;
  status: BookingStatus;
}

export interface SpaceLock {
  spaceId: string;
  organizationId: string;
  locationId: string;
  intervals: SpaceReservationInterval[];
  updatedAt: string;
}

// --- INVENTORY DOMAIN MODELS (v1.1-M1) ---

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
  minimumStock: number; // Organization level default minimum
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
  id: string; // ${locationId}_${inventoryItemId}
  organizationId: string;
  locationId: string;
  inventoryItemId: string;
  minimumStock: number;
  active: boolean;
  updatedAt: string;
}

export interface StockBalance {
  id: string; // ${inventoryItemId}_${stockLocationId}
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
  performedBy: string; // Person ID or name
  createdAt: string;
}

export type LowStockStatus = 'healthy' | 'low_stock' | 'out_of_stock';

export interface ItemStockSummary {
  inventoryItemId: string;
  totalQuantity: number;
  minimumStock: number;
  status: LowStockStatus;
}


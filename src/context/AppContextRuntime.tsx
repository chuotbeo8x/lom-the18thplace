import React, { createContext, useContext } from 'react';
import type {
  ActivityLog,
  Asset,
  Booking,
  BookingPayment,
  BookingPaymentType,
  BookingQuoteResult,
  BookingStatus,
  BookingVoucher,
  InventoryCategory,
  InventoryItem,
  IssueStatus,
  Location,
  LocationInventorySetting,
  MaintenanceIssue,
  Organization,
  PaymentMethod,
  PaymentStatus,
  Person,
  Space,
  SpaceHousekeepingStatus,
  SpaceOccupancyStatus,
  SpaceOperationalStatus,
  SpaceRateRule,
  StockBalance,
  StockLocation,
  StockMovement,
  Task,
} from '../types';
import type { RecordStockMovementParams } from '../repositories/types';
import type { ClientRequestOptions } from '../services/clientRequestKey';
import type {
  QuoteBookingPricingParams,
  UpsertBookingVoucherInput,
  UpsertSpaceRateRuleInput,
} from '../services/supabaseOperationalActions';

export interface AppContextType {
  organization: Organization;
  locations: Location[];
  spaces: Space[];
  bookings: Booking[];
  bookingPayments?: BookingPayment[];
  spaceRateRules?: SpaceRateRule[];
  bookingVouchers?: BookingVoucher[];
  tasks: Task[];
  people: Person[];
  assets: Asset[];
  maintenanceIssues: MaintenanceIssue[];
  activityLogs: ActivityLog[];
  inventoryCategories: InventoryCategory[];
  inventoryItems: InventoryItem[];
  stockLocations: StockLocation[];
  stockBalances: StockBalance[];
  stockMovements: StockMovement[];
  locationInventorySettings: LocationInventorySetting[];
  currentLocationId: string | null;
  currentUser: Person;
  activeLocation: Location | null;
  setCurrentLocationId: (id: string | null) => void;
  addLocation: (location: Omit<Location, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateLocation: (location: Location) => Promise<void>;
  addSpace: (space: Omit<Space, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateSpace: (space: Space) => Promise<void>;
  updateSpaceStatuses: (spaceId: string, operational?: SpaceOperationalStatus, occupancy?: SpaceOccupancyStatus, housekeeping?: SpaceHousekeepingStatus) => Promise<void>;
  saveSpaceRateRule?: (input: UpsertSpaceRateRuleInput) => Promise<string>;
  removeSpaceRateRule?: (ruleId: string) => Promise<void>;
  saveBookingVoucher?: (input: UpsertBookingVoucherInput) => Promise<string>;
  removeBookingVoucher?: (voucherId: string) => Promise<void>;
  quoteBookingPricing?: (params: QuoteBookingPricingParams) => Promise<BookingQuoteResult>;
  createBooking: (bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => Promise<{ success: boolean; error?: string; booking?: Booking }>;
  updateBooking: (booking: Booking) => Promise<{ success: boolean; error?: string }>;
  updateBookingStatus: (bookingId: string, newStatus: BookingStatus, paymentStatus?: PaymentStatus) => Promise<{ success: boolean; warnings?: string[]; error?: string }>;
  recordBookingPayment?: (params: {
    bookingId: string;
    type: BookingPaymentType;
    amount: number;
    method: PaymentMethod;
    referenceNo?: string;
    note?: string;
    receivedAt?: string;
  }, options?: ClientRequestOptions) => Promise<string>;
  addTask: (task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>, options?: ClientRequestOptions) => Promise<void>;
  updateTask: (task: Task) => Promise<void>;
  toggleChecklistItem: (taskId: string, checklistItemId: string) => Promise<void>;
  completeTask: (taskId: string, note?: string) => Promise<void>;
  addIssue: (issue: Omit<MaintenanceIssue, 'id' | 'reportedAt'>, options?: ClientRequestOptions) => Promise<void>;
  assignIssue?: (issueId: string, personId: string) => Promise<void>;
  updateIssueStatus: (issueId: string, status: IssueStatus, resolution?: string, cost?: number) => Promise<void>;
  updateMaintenanceCost?: (issueId: string, cost: number, note?: string) => Promise<void>;
  addAsset: (asset: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateAsset: (asset: Asset) => Promise<void>;
  addPerson: (person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updatePerson: (person: Person) => Promise<void>;
  provisionStaff: (person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'> & {id?: string}, password: string) => Promise<void>;
  resetStaffPassword: (person: Person, password: string) => Promise<void>;
  deactivateStaff?: (person: Person) => Promise<void>;
  addInventoryCategory: (category: Omit<InventoryCategory, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  addInventoryItem: (item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateInventoryItem: (item: InventoryItem) => Promise<void>;
  addStockLocation: (stockLoc: Omit<StockLocation, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateStockLocation: (stockLoc: StockLocation) => Promise<void>;
  recordStockMovement: (params: Omit<RecordStockMovementParams, 'organizationId' | 'performedBy' | 'actorName'>, options?: ClientRequestOptions) => Promise<{ success: boolean; error?: string }>;
  updateLocationInventorySetting: (setting: Omit<LocationInventorySetting, 'id' | 'updatedAt'>) => Promise<void>;
  logActivity: (entityType: ActivityLog['entityType'], entityId: string, action: string, description: string, locationId?: string) => Promise<void>;

  // Bounded history (see READ_DEFAULTS). Optional so lightweight test contexts
  // and screens that do not page history can omit them.
  /** Bookings loaded: those overlapping [from, to] plus every checked-in stay. */
  bookingRange?: { from: string; to: string };
  /** Load bookings for [from, to] too (calendar navigation, older history). */
  ensureBookingRange?: (from: string, to: string) => Promise<void>;
  /** Load every stock movement on or after `since` too (reports over a period). */
  ensureStockMovementsSince?: (since: string) => Promise<void>;
  /** Completed/cancelled tasks are loaded for this many recent days... */
  closedTaskDays?: number;
  /** ...i.e. those changed on or after this time (ISO). Open tasks are always loaded. */
  closedTasksSince?: string;
  hasMoreActivity?: boolean;
  loadMoreActivity?: () => Promise<void>;
  hasMoreStockMovements?: boolean;
  loadMoreStockMovements?: () => Promise<void>;
  syncError?: string;
  retrySync?: () => Promise<void>;
  clearSyncError?: () => void;
  realtimeStatus?: 'connected' | 'connecting' | 'disconnected';
}

export const AppRuntimeContext = createContext<AppContextType | undefined>(undefined);

export function scopeStockMovementsForLocation(
  movements: StockMovement[] | undefined,
  currentLocationId: string | null
): StockMovement[] {
  const availableMovements = movements ?? [];
  return currentLocationId
    ? availableMovements.filter((movement) => movement.locationId === currentLocationId)
    : availableMovements;
}

export const useApp = () => {
  const context = useContext(AppRuntimeContext);
  if (!context) throw new Error('useApp must be used within SupabaseAppProvider');
  if (!context.currentLocationId) {
    return context.bookingPayments && context.spaceRateRules && context.bookingVouchers
      ? context
      : {
          ...context,
          bookingPayments: context.bookingPayments ?? [],
          spaceRateRules: context.spaceRateRules ?? [],
          bookingVouchers: context.bookingVouchers ?? [],
        };
  }

  return {
    ...context,
    bookingPayments: context.bookingPayments ?? [],
    spaceRateRules: context.spaceRateRules ?? [],
    bookingVouchers: context.bookingVouchers ?? [],
    stockMovements: scopeStockMovementsForLocation(context.stockMovements, context.currentLocationId),
  };
};

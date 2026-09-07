import {
  Organization,
  Location,
  Space,
  Person,
  Booking,
  Task,
  Asset,
  MaintenanceIssue,
  ActivityLog,
  OrganizationMembership,
  SpaceLock,
  InventoryCategory,
  InventoryItem,
  StockLocation,
  StockBalance,
  StockMovement,
  LocationInventorySetting,
  StockMovementType,
} from '../types';

export interface IOrganizationMembershipRepository {
  getByUserIdAndOrgId(userId: string, orgId: string): Promise<OrganizationMembership | null>;
  getByUserId(userId: string): Promise<OrganizationMembership[]>;
  save(membership: OrganizationMembership): Promise<void>;
  saveAll(memberships: OrganizationMembership[]): Promise<void>;
  subscribe(orgId: string, onData: (memberships: OrganizationMembership[]) => void): () => void;
}

export interface ISpaceLockRepository {
  get(spaceId: string): Promise<SpaceLock | null>;
  getAll(orgId: string): Promise<SpaceLock[]>;
  save(lock: SpaceLock): Promise<void>;
  saveAll(locks: SpaceLock[]): Promise<void>;
}

export interface IOrganizationRepository {
  get(): Promise<Organization | null>;
  save(org: Organization): Promise<void>;
  subscribe(onData: (org: Organization | null) => void): () => void;
}

export interface ILocationRepository {
  getAll(orgId: string): Promise<Location[]>;
  getById(id: string): Promise<Location | null>;
  save(location: Location): Promise<void>;
  saveAll(locations: Location[]): Promise<void>;
  subscribe(orgId: string, onData: (locations: Location[]) => void): () => void;
}

export interface ISpaceRepository {
  getAll(orgId: string): Promise<Space[]>;
  getByLocation(locationId: string): Promise<Space[]>;
  getById(id: string): Promise<Space | null>;
  save(space: Space): Promise<void>;
  saveAll(spaces: Space[]): Promise<void>;
  subscribe(orgId: string, onData: (spaces: Space[]) => void): () => void;
}

export interface IPersonRepository {
  getAll(orgId: string): Promise<Person[]>;
  getById(id: string): Promise<Person | null>;
  save(person: Person): Promise<void>;
  saveAll(people: Person[]): Promise<void>;
  subscribe(orgId: string, onData: (people: Person[]) => void): () => void;
}

export interface IBookingRepository {
  getAll(orgId: string): Promise<Booking[]>;
  getByLocation(locationId: string): Promise<Booking[]>;
  getById(id: string): Promise<Booking | null>;
  createWithConcurrencyCheck(
    bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<{ success: boolean; booking?: Booking; error?: string }>;
  updateWithConcurrencyCheck(
    booking: Booking
  ): Promise<{ success: boolean; error?: string }>;
  updateStatus(
    bookingId: string,
    newStatus: Booking['bookingStatus'],
    locationId: string
  ): Promise<{ success: boolean; error?: string }>;
  saveAll(bookings: Booking[]): Promise<void>;
  subscribe(orgId: string, onData: (bookings: Booking[]) => void): () => void;
}

export interface ITaskRepository {
  getAll(orgId: string): Promise<Task[]>;
  getByLocation(locationId: string): Promise<Task[]>;
  save(task: Task): Promise<void>;
  saveAll(tasks: Task[]): Promise<void>;
  subscribe(orgId: string, onData: (tasks: Task[]) => void): () => void;
}

export interface IAssetRepository {
  getAll(orgId: string): Promise<Asset[]>;
  getByLocation(locationId: string): Promise<Asset[]>;
  save(asset: Asset): Promise<void>;
  saveAll(assets: Asset[]): Promise<void>;
  subscribe(orgId: string, onData: (assets: Asset[]) => void): () => void;
}

export interface IMaintenanceIssueRepository {
  getAll(orgId: string): Promise<MaintenanceIssue[]>;
  getByLocation(locationId: string): Promise<MaintenanceIssue[]>;
  save(issue: MaintenanceIssue): Promise<void>;
  saveAll(issues: MaintenanceIssue[]): Promise<void>;
  subscribe(orgId: string, onData: (issues: MaintenanceIssue[]) => void): () => void;
}

export interface IActivityRepository {
  getAll(orgId: string): Promise<ActivityLog[]>;
  getByLocation(locationId: string): Promise<ActivityLog[]>;
  create(log: ActivityLog): Promise<void>;
  saveAll(logs: ActivityLog[]): Promise<void>;
  subscribe(orgId: string, onData: (logs: ActivityLog[]) => void): () => void;
}

// --- INVENTORY REPOSITORIES ---

export interface IInventoryCategoryRepository {
  getAll(orgId: string): Promise<InventoryCategory[]>;
  save(category: InventoryCategory): Promise<void>;
  saveAll(categories: InventoryCategory[]): Promise<void>;
  subscribe(orgId: string, onData: (categories: InventoryCategory[]) => void): () => void;
}

export interface IInventoryItemRepository {
  getAll(orgId: string): Promise<InventoryItem[]>;
  save(item: InventoryItem): Promise<void>;
  saveAll(items: InventoryItem[]): Promise<void>;
  subscribe(orgId: string, onData: (items: InventoryItem[]) => void): () => void;
}

export interface IStockLocationRepository {
  getAll(orgId: string): Promise<StockLocation[]>;
  getByLocation(locationId: string): Promise<StockLocation[]>;
  save(location: StockLocation): Promise<void>;
  saveAll(locations: StockLocation[]): Promise<void>;
  subscribe(orgId: string, onData: (locations: StockLocation[]) => void): () => void;
}

export interface IStockBalanceRepository {
  getAll(orgId: string): Promise<StockBalance[]>;
  getByLocation(locationId: string): Promise<StockBalance[]>;
  getByStockLocation(stockLocationId: string): Promise<StockBalance[]>;
  get(inventoryItemId: string, stockLocationId: string): Promise<StockBalance | null>;
  saveAll(balances: StockBalance[]): Promise<void>;
  subscribe(orgId: string, onData: (balances: StockBalance[]) => void): () => void;
}

export interface IStockMovementRepository {
  getAll(orgId: string): Promise<StockMovement[]>;
  getByLocation(locationId: string): Promise<StockMovement[]>;
  getByItem(inventoryItemId: string): Promise<StockMovement[]>;
  saveAll(movements: StockMovement[]): Promise<void>;
  subscribe(orgId: string, onData: (movements: StockMovement[]) => void): () => void;
}

export interface ILocationInventorySettingRepository {
  getAll(orgId: string): Promise<LocationInventorySetting[]>;
  getByLocation(locationId: string): Promise<LocationInventorySetting[]>;
  save(setting: LocationInventorySetting): Promise<void>;
  saveAll(settings: LocationInventorySetting[]): Promise<void>;
  subscribe(orgId: string, onData: (settings: LocationInventorySetting[]) => void): () => void;
}

export interface RecordStockMovementParams {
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
  actorName: string;
}


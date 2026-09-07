import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityLog, Asset, Booking, BookingStatus, Capability, InventoryCategory, InventoryItem, IssueStatus,
  Location, LocationInventorySetting, MaintenanceIssue, Organization, PaymentStatus, Person, PersonRole,
  Space, SpaceHousekeepingStatus, SpaceOccupancyStatus, SpaceOperationalStatus, StockBalance,
  StockLocation, StockMovement, Task,
} from '../types';
import { RecordStockMovementParams } from '../repositories/types';
import {
  SupabaseActivityRepository, SupabaseAssetRepository, SupabaseBookingRepository,
  SupabaseInventoryCategoryRepository, SupabaseInventoryItemRepository,
  SupabaseLocationInventorySettingRepository, SupabaseLocationRepository,
  SupabaseMaintenanceRepository, SupabaseOrganizationRepository, SupabasePersonRepository,
  SupabaseSpaceRepository, SupabaseStockBalanceRepository, SupabaseStockLocationRepository,
  SupabaseStockMovementRepository, SupabaseTaskRepository,
} from '../repositories/supabase';
import { validateBookingConflict, validateCheckInReadiness } from '../services/bookingService';
import { hasCapabilityWithLocation } from '../services/permissionService';
import { SupabaseInventoryService } from '../services/supabaseInventoryService';

const orgRepo = new SupabaseOrganizationRepository();
const locRepo = new SupabaseLocationRepository();
const spaceRepo = new SupabaseSpaceRepository();
const personRepo = new SupabasePersonRepository();
const bookingRepo = new SupabaseBookingRepository();
const taskRepo = new SupabaseTaskRepository();
const assetRepo = new SupabaseAssetRepository();
const issueRepo = new SupabaseMaintenanceRepository();
const activityRepo = new SupabaseActivityRepository();
const invCatRepo = new SupabaseInventoryCategoryRepository();
const invItemRepo = new SupabaseInventoryItemRepository();
const stockLocRepo = new SupabaseStockLocationRepository();
const stockBalRepo = new SupabaseStockBalanceRepository();
const stockMovRepo = new SupabaseStockMovementRepository();
const locInvSettingRepo = new SupabaseLocationInventorySettingRepository();
const newId = () => crypto.randomUUID();

interface AppContextType {
  organization: Organization;
  locations: Location[];
  spaces: Space[];
  bookings: Booking[];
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
  createBooking: (bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => Promise<{ success: boolean; error?: string; booking?: Booking }>;
  updateBooking: (booking: Booking) => Promise<{ success: boolean; error?: string }>;
  updateBookingStatus: (bookingId: string, newStatus: BookingStatus, paymentStatus?: PaymentStatus) => Promise<{ success: boolean; warnings?: string[]; error?: string }>;
  addTask: (task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateTask: (task: Task) => Promise<void>;
  toggleChecklistItem: (taskId: string, checklistItemId: string) => Promise<void>;
  completeTask: (taskId: string, note?: string) => Promise<void>;
  addIssue: (issue: Omit<MaintenanceIssue, 'id' | 'reportedAt'>) => Promise<void>;
  updateIssueStatus: (issueId: string, status: IssueStatus, resolution?: string) => Promise<void>;
  addAsset: (asset: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateAsset: (asset: Asset) => Promise<void>;
  addPerson: (person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updatePerson: (person: Person) => Promise<void>;
  addInventoryCategory: (category: Omit<InventoryCategory, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  addInventoryItem: (item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateInventoryItem: (item: InventoryItem) => Promise<void>;
  addStockLocation: (stockLoc: Omit<StockLocation, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateStockLocation: (stockLoc: StockLocation) => Promise<void>;
  recordStockMovement: (params: Omit<RecordStockMovementParams, 'organizationId' | 'performedBy' | 'actorName'>) => Promise<{ success: boolean; error?: string }>;
  updateLocationInventorySetting: (setting: Omit<LocationInventorySetting, 'id' | 'updatedAt'>) => Promise<void>;
  logActivity: (entityType: ActivityLog['entityType'], entityId: string, action: string, description: string, locationId?: string) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

type AppProviderProps = {
  children: React.ReactNode;
  organizationId: string;
  personId: string;
  roles: PersonRole[];
  capabilities?: Capability[];
  assignedLocationIds: string[];
};

export const AppProvider: React.FC<AppProviderProps> = ({ children, organizationId, personId, roles, capabilities, assignedLocationIds }) => {
  const [organization, setOrganization] = useState<Organization>({ id: organizationId, name: '', code: '' });
  const [locations, setLocations] = useState<Location[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [maintenanceIssues, setMaintenanceIssues] = useState<MaintenanceIssue[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [inventoryCategories, setInventoryCategories] = useState<InventoryCategory[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [stockLocations, setStockLocations] = useState<StockLocation[]>([]);
  const [stockBalances, setStockBalances] = useState<StockBalance[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [locationInventorySettings, setLocationInventorySettings] = useState<LocationInventorySetting[]>([]);
  const [currentLocationId, setCurrentLocationId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribes = [
      orgRepo.subscribe((value) => { if (value?.id === organizationId) setOrganization(value); }),
      locRepo.subscribe(organizationId, setLocations),
      spaceRepo.subscribe(organizationId, setSpaces),
      personRepo.subscribe(organizationId, setPeople),
      bookingRepo.subscribe(organizationId, setBookings),
      taskRepo.subscribe(organizationId, setTasks),
      assetRepo.subscribe(organizationId, setAssets),
      issueRepo.subscribe(organizationId, setMaintenanceIssues),
      activityRepo.subscribe(organizationId, setActivityLogs),
      invCatRepo.subscribe(organizationId, setInventoryCategories),
      invItemRepo.subscribe(organizationId, setInventoryItems),
      stockLocRepo.subscribe(organizationId, setStockLocations),
      stockBalRepo.subscribe(organizationId, setStockBalances),
      stockMovRepo.subscribe(organizationId, setStockMovements),
      locInvSettingRepo.subscribe(organizationId, setLocationInventorySettings),
    ];
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [organizationId]);

  const activeLocation = useMemo(() => locations.find((item) => item.id === currentLocationId) ?? null, [locations, currentLocationId]);
  const currentUser = useMemo(() => {
    const stored = people.find((item) => item.id === personId);
    return {
      ...(stored ?? { id: personId, organizationId, name: 'Current user', phone: '', email: '', status: 'active', createdAt: '', updatedAt: '' }),
      id: personId,
      organizationId,
      roles,
      capabilities,
      assignedLocationIds,
    } as Person;
  }, [people, personId, organizationId, roles, capabilities, assignedLocationIds]);

  const logActivity = async (entityType: ActivityLog['entityType'], entityId: string, action: string, description: string, locationId?: string) => {
    await activityRepo.create({ id: newId(), organizationId, locationId: locationId ?? currentLocationId ?? undefined, actorId: currentUser.id, actorName: currentUser.name, entityType, entityId, action, description, createdAt: new Date().toISOString() });
  };

  const addLocation = async (data: Omit<Location, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: Location = { ...data, id: newId(), organizationId, createdAt: now, updatedAt: now };
    await locRepo.save(value);
    await logActivity('location', value.id, 'LOCATION_CREATED', `Created location ${value.name}`, value.id);
  };
  const updateLocation = async (value: Location) => {
    const next = { ...value, updatedAt: new Date().toISOString() };
    await locRepo.save(next);
    await logActivity('location', next.id, 'LOCATION_UPDATED', `Updated location details for ${next.name}`, next.id);
  };
  const addSpace = async (data: Omit<Space, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: Space = { ...data, id: newId(), organizationId, createdAt: now, updatedAt: now };
    await spaceRepo.save(value);
    await logActivity('space', value.id, 'SPACE_CREATED', `Added space ${value.name}`, value.locationId);
  };
  const updateSpace = async (value: Space) => {
    const next = { ...value, updatedAt: new Date().toISOString() };
    await spaceRepo.save(next);
    await logActivity('space', next.id, 'SPACE_UPDATED', `Updated space ${next.name}`, next.locationId);
  };
  const updateSpaceStatuses = async (spaceId: string, operational?: SpaceOperationalStatus, occupancy?: SpaceOccupancyStatus, housekeeping?: SpaceHousekeepingStatus) => {
    const target = spaces.find((item) => item.id === spaceId);
    if (!target) return;
    await spaceRepo.save({ ...target, operationalStatus: operational ?? target.operationalStatus, occupancyStatus: occupancy ?? target.occupancyStatus, housekeepingStatus: housekeeping ?? target.housekeepingStatus, updatedAt: new Date().toISOString() });
  };

  const createBooking = async (bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', bookingData.locationId)) return { success: false, error: 'Tài khoản hiện tại không có quyền tạo booking tại địa điểm này.' };
    if (bookingData.guestCount <= 0 || new Date(bookingData.startDateTime) >= new Date(bookingData.endDateTime)) return { success: false, error: 'Thông tin thời gian hoặc số khách không hợp lệ.' };
    const precheck = validateBookingConflict({ spaceIds: bookingData.spaceIds, startDateTime: bookingData.startDateTime, endDateTime: bookingData.endDateTime }, bookings, maintenanceIssues);
    if (precheck.hasConflict) return { success: false, error: precheck.reason };
    return bookingRepo.createWithConcurrencyCheck(bookingData);
  };

  const updateBooking = async (value: Booking) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', value.locationId)) return { success: false, error: 'Tài khoản hiện tại không có quyền cập nhật booking này.' };
    const precheck = validateBookingConflict(value, bookings, maintenanceIssues);
    if (precheck.hasConflict) return { success: false, error: precheck.reason };
    return bookingRepo.updateWithConcurrencyCheck({ ...value, updatedAt: new Date().toISOString() });
  };

  const updateBookingStatus = async (bookingId: string, newStatus: BookingStatus, _paymentStatus?: PaymentStatus) => {
    const booking = bookings.find((item) => item.id === bookingId);
    if (!booking) return { success: false, error: 'Không tìm thấy booking.' };
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) return { success: false, error: 'Tài khoản hiện tại không có quyền thực hiện thao tác này.' };
    let warnings: string[] = [];
    if (newStatus === 'checked_in') {
      const readiness = validateCheckInReadiness(booking, spaces);
      warnings = readiness.warnings;
      if (!readiness.canCheckIn) return { success: false, error: readiness.blockers.join('; ') };
    }
    const result = await bookingRepo.updateStatus(bookingId, newStatus, booking.locationId);
    return result.success ? { success: true, warnings } : result;
  };

  const addTask = async (data: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: Task = { ...data, id: newId(), checklist: data.checklist.map((item) => ({ ...item, id: newId() })), createdAt: now, updatedAt: now };
    await taskRepo.save(value);
    await logActivity('task', value.id, 'TASK_CREATED', `Created task: "${value.title}"`, value.locationId);
  };
  const updateTask = async (value: Task) => {
    const next = { ...value, updatedAt: new Date().toISOString() };
    await taskRepo.save(next);
    await logActivity('task', next.id, 'TASK_UPDATED', `Updated task: "${next.title}"`, next.locationId);
  };
  const toggleChecklistItem = async (taskId: string, checklistItemId: string) => {
    const target = tasks.find((item) => item.id === taskId);
    if (!target) return;
    await taskRepo.save({ ...target, checklist: target.checklist.map((item) => item.id === checklistItemId ? { ...item, completed: !item.completed } : item), updatedAt: new Date().toISOString() });
  };
  const completeTask = async (taskId: string, note?: string) => {
    const result = await taskRepo.completeTrusted(taskId, note);
    if (!result.success) throw new Error(result.error ?? 'Không thể hoàn thành nhiệm vụ.');
  };

  const addIssue = async (data: Omit<MaintenanceIssue, 'id' | 'reportedAt'>) => {
    const result = await issueRepo.createTrusted(data);
    if (!result.success) throw new Error(result.error ?? 'Không thể tạo sự cố bảo trì.');
  };
  const updateIssueStatus = async (issueId: string, status: IssueStatus, resolution?: string) => {
    const result = await issueRepo.setStatusTrusted(issueId, status, resolution);
    if (!result.success) throw new Error(result.error ?? 'Không thể cập nhật trạng thái sự cố.');
  };

  const addAsset = async (data: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: Asset = { ...data, id: newId(), spaceId: data.spaceId && spaces.some((space) => space.id === data.spaceId && space.locationId === data.locationId) ? data.spaceId : undefined, createdAt: now, updatedAt: now };
    await assetRepo.save(value);
    await logActivity('asset', value.id, 'ASSET_CREATED', `Đăng ký tài sản ${value.name}`, value.locationId);
  };
  const updateAsset = async (value: Asset) => {
    const next = { ...value, spaceId: value.spaceId && spaces.some((space) => space.id === value.spaceId && space.locationId === value.locationId) ? value.spaceId : undefined, updatedAt: new Date().toISOString() };
    await assetRepo.save(next);
    await logActivity('asset', next.id, 'ASSET_UPDATED', `Cập nhật tài sản ${next.name}`, next.locationId);
  };
  const addPerson = async (data: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: Person = { ...data, id: newId(), organizationId, createdAt: now, updatedAt: now };
    await personRepo.save(value);
    await logActivity('person', value.id, 'PERSON_ADDED', `Added personnel ${value.name}`);
  };
  const updatePerson = async (value: Person) => {
    const next = { ...value, updatedAt: new Date().toISOString() };
    await personRepo.save(next);
    await logActivity('person', next.id, 'PERSON_UPDATED', `Updated profile for ${next.name}`);
  };

  const addInventoryCategory = async (data: Omit<InventoryCategory, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: InventoryCategory = { ...data, id: newId(), organizationId, createdAt: now, updatedAt: now };
    await invCatRepo.save(value);
    await logActivity('inventory', value.id, 'INVENTORY_CATEGORY_CREATED', `Tạo danh mục vật tư "${value.name}"`);
  };
  const addInventoryItem = async (data: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: InventoryItem = { ...data, id: newId(), organizationId, createdAt: now, updatedAt: now };
    await invItemRepo.save(value);
    await logActivity('inventory', value.id, 'INVENTORY_ITEM_CREATED', `Tạo vật tư "${value.name}"`);
  };
  const updateInventoryItem = async (value: InventoryItem) => {
    const next = { ...value, updatedAt: new Date().toISOString() };
    await invItemRepo.save(next);
    await logActivity('inventory', next.id, 'INVENTORY_ITEM_UPDATED', `Cập nhật vật tư "${next.name}"`);
  };
  const addStockLocation = async (data: Omit<StockLocation, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const value: StockLocation = { ...data, id: newId(), organizationId, createdAt: now, updatedAt: now };
    await stockLocRepo.save(value);
    await logActivity('inventory', value.id, 'STOCK_LOCATION_CREATED', `Tạo kho "${value.name}"`, value.locationId);
  };
  const updateStockLocation = async (value: StockLocation) => {
    const next = { ...value, updatedAt: new Date().toISOString() };
    await stockLocRepo.save(next);
    await logActivity('inventory', next.id, 'STOCK_LOCATION_UPDATED', `Cập nhật kho "${next.name}"`, next.locationId);
  };
  const recordStockMovement = async (params: Omit<RecordStockMovementParams, 'organizationId' | 'performedBy' | 'actorName'>) => SupabaseInventoryService.recordStockMovement({ ...params, organizationId, performedBy: currentUser.id, actorName: currentUser.name });
  const updateLocationInventorySetting = async (data: Omit<LocationInventorySetting, 'id' | 'updatedAt'>) => {
    const value: LocationInventorySetting = { ...data, id: `${data.locationId}_${data.inventoryItemId}`, organizationId, updatedAt: new Date().toISOString() };
    await locInvSettingRepo.save(value);
    await logActivity('inventory', data.inventoryItemId, 'INVENTORY_SETTING_UPDATED', 'Cập nhật định mức tồn kho', data.locationId);
  };

  return <AppContext.Provider value={{
    organization, locations, spaces, bookings, tasks, people, assets, maintenanceIssues, activityLogs,
    inventoryCategories, inventoryItems, stockLocations, stockBalances, stockMovements, locationInventorySettings,
    currentLocationId, currentUser, activeLocation, setCurrentLocationId,
    addLocation, updateLocation, addSpace, updateSpace, updateSpaceStatuses,
    createBooking, updateBooking, updateBookingStatus,
    addTask, updateTask, toggleChecklistItem, completeTask,
    addIssue, updateIssueStatus, addAsset, updateAsset, addPerson, updatePerson,
    addInventoryCategory, addInventoryItem, updateInventoryItem,
    addStockLocation, updateStockLocation, recordStockMovement, updateLocationInventorySetting, logActivity,
  }}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};

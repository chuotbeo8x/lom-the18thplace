import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import {
  Organization,
  Location,
  Space,
  Booking,
  Task,
  Person,
  Asset,
  MaintenanceIssue,
  ActivityLog,
  SpaceOperationalStatus,
  SpaceOccupancyStatus,
  SpaceHousekeepingStatus,
  BookingStatus,
  PaymentStatus,
  IssueStatus,
  InventoryCategory,
  InventoryItem,
  StockLocation,
  StockBalance,
  StockMovement,
  LocationInventorySetting,
} from '../types';
import {
  INITIAL_ORG,
  INITIAL_LOCATIONS,
  INITIAL_SPACES,
  INITIAL_BOOKINGS,
  INITIAL_TASKS,
  INITIAL_PEOPLE,
  INITIAL_ASSETS,
  INITIAL_MAINTENANCE_ISSUES,
  INITIAL_ACTIVITY_LOGS,
  INITIAL_INVENTORY_CATEGORIES,
  INITIAL_INVENTORY_ITEMS,
  INITIAL_STOCK_LOCATIONS,
  INITIAL_LOCATION_INVENTORY_SETTINGS,
  INITIAL_STOCK_BALANCES,
  INITIAL_STOCK_MOVEMENTS,
} from '../data/seedData';
import {
  validateBookingConflict,
  validateCheckInReadiness,
  generateOperationalTasksForBooking,
} from '../services/bookingService';
import { hasCapabilityWithLocation } from '../services/permissionService';
import { FirebaseOrganizationRepository } from '../repositories/firebase/FirebaseOrganizationRepository';
import { FirebaseLocationRepository } from '../repositories/firebase/FirebaseLocationRepository';
import { FirebaseSpaceRepository } from '../repositories/firebase/FirebaseSpaceRepository';
import { FirebasePersonRepository } from '../repositories/firebase/FirebasePersonRepository';
import { FirebaseBookingRepository } from '../repositories/firebase/FirebaseBookingRepository';
import { FirebaseTaskRepository } from '../repositories/firebase/FirebaseTaskRepository';
import { FirebaseAssetRepository } from '../repositories/firebase/FirebaseAssetRepository';
import { FirebaseMaintenanceRepository } from '../repositories/firebase/FirebaseMaintenanceRepository';
import { FirebaseActivityRepository } from '../repositories/firebase/FirebaseActivityRepository';
import { FirebaseInventoryCategoryRepository } from '../repositories/firebase/FirebaseInventoryCategoryRepository';
import { FirebaseInventoryItemRepository } from '../repositories/firebase/FirebaseInventoryItemRepository';
import { FirebaseStockLocationRepository } from '../repositories/firebase/FirebaseStockLocationRepository';
import { FirebaseStockBalanceRepository } from '../repositories/firebase/FirebaseStockBalanceRepository';
import { FirebaseStockMovementRepository } from '../repositories/firebase/FirebaseStockMovementRepository';
import { FirebaseLocationInventorySettingRepository } from '../repositories/firebase/FirebaseLocationInventorySettingRepository';
import { InventoryService } from '../services/inventoryService';
import { RecordStockMovementParams } from '../repositories/types';
import { seedFirestoreData } from '../services/seedService';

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

  currentLocationId: string | null; // null = Cross-location view
  currentUser: Person;
  
  // Selectors
  activeLocation: Location | null;
  
  // Navigation / Switchers
  setCurrentLocationId: (id: string | null) => void;
  setCurrentUserId: (id: string) => void;
  resetToDemoData: () => Promise<void>;

  // Domain Actions
  addLocation: (location: Omit<Location, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateLocation: (location: Location) => Promise<void>;
  
  addSpace: (space: Omit<Space, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateSpace: (space: Space) => Promise<void>;
  updateSpaceStatuses: (
    spaceId: string,
    operational?: SpaceOperationalStatus,
    occupancy?: SpaceOccupancyStatus,
    housekeeping?: SpaceHousekeepingStatus
  ) => Promise<void>;

  createBooking: (
    bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<{ success: boolean; error?: string; booking?: Booking }>;

  updateBooking: (
    booking: Booking
  ) => Promise<{ success: boolean; error?: string }>;

  updateBookingStatus: (
    bookingId: string,
    newStatus: BookingStatus,
    paymentStatus?: PaymentStatus
  ) => Promise<{ success: boolean; warnings?: string[]; error?: string }>;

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

  // Inventory Actions
  addInventoryCategory: (category: Omit<InventoryCategory, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  addInventoryItem: (item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateInventoryItem: (item: InventoryItem) => Promise<void>;
  addStockLocation: (stockLoc: Omit<StockLocation, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateStockLocation: (stockLoc: StockLocation) => Promise<void>;
  recordStockMovement: (
    params: Omit<RecordStockMovementParams, 'organizationId' | 'performedBy' | 'actorName'>
  ) => Promise<{ success: boolean; error?: string }>;
  updateLocationInventorySetting: (
    setting: Omit<LocationInventorySetting, 'id' | 'updatedAt'>
  ) => Promise<void>;

  logActivity: (
    entityType: ActivityLog['entityType'],
    entityId: string,
    action: string,
    description: string,
    locationId?: string
  ) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

// Repository instances
const orgRepo = new FirebaseOrganizationRepository();
const locRepo = new FirebaseLocationRepository();
const spaceRepo = new FirebaseSpaceRepository();
const personRepo = new FirebasePersonRepository();
const bookingRepo = new FirebaseBookingRepository();
const taskRepo = new FirebaseTaskRepository();
const assetRepo = new FirebaseAssetRepository();
const issueRepo = new FirebaseMaintenanceRepository();
const activityRepo = new FirebaseActivityRepository();
const invCatRepo = new FirebaseInventoryCategoryRepository();
const invItemRepo = new FirebaseInventoryItemRepository();
const stockLocRepo = new FirebaseStockLocationRepository();
const stockBalRepo = new FirebaseStockBalanceRepository();
const stockMovRepo = new FirebaseStockMovementRepository();
const locInvSettingRepo = new FirebaseLocationInventorySettingRepository();

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [organization, setOrganization] = useState<Organization>(INITIAL_ORG);
  const [locations, setLocations] = useState<Location[]>(INITIAL_LOCATIONS);
  const [spaces, setSpaces] = useState<Space[]>(INITIAL_SPACES);
  const [bookings, setBookings] = useState<Booking[]>(INITIAL_BOOKINGS);
  const [tasks, setTasks] = useState<Task[]>(INITIAL_TASKS);
  const [people, setPeople] = useState<Person[]>(INITIAL_PEOPLE);
  const [assets, setAssets] = useState<Asset[]>(INITIAL_ASSETS);
  const [maintenanceIssues, setMaintenanceIssues] = useState<MaintenanceIssue[]>(INITIAL_MAINTENANCE_ISSUES);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(INITIAL_ACTIVITY_LOGS);

  // Inventory State
  const [inventoryCategories, setInventoryCategories] = useState<InventoryCategory[]>(INITIAL_INVENTORY_CATEGORIES);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(INITIAL_INVENTORY_ITEMS);
  const [stockLocations, setStockLocations] = useState<StockLocation[]>(INITIAL_STOCK_LOCATIONS);
  const [stockBalances, setStockBalances] = useState<StockBalance[]>(INITIAL_STOCK_BALANCES);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(INITIAL_STOCK_MOVEMENTS);
  const [locationInventorySettings, setLocationInventorySettings] = useState<LocationInventorySetting[]>(INITIAL_LOCATION_INVENTORY_SETTINGS);

  const [currentLocationId, setCurrentLocationId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string>('p-owner');

  // Realtime Firestore Sync & Initial Seed
  useEffect(() => {
    let unsubscribes: (() => void)[] = [];

    async function initAndSubscribe() {
      // 1. Ensure Auth user and active membership exist BEFORE seeding/subscribing
      if (process.env.NODE_ENV !== 'production') {
        const { syncAuthPersonaMembership } = await import('../services/authPersonaService');
        await syncAuthPersonaMembership(currentUserId, organization.id || 'org-nexus');
      }

      // 2. Initial Firestore seed check
      await seedFirestoreData(false);

      // 3. Realtime Subscriptions
      const orgUnsub = orgRepo.subscribe((org) => {
        if (org) setOrganization(org);
      });
      const locUnsub = locRepo.subscribe('org-nexus', (data) => {
        if (data && data.length > 0) setLocations(data);
      });
      const spaceUnsub = spaceRepo.subscribe('org-nexus', (data) => {
        if (data && data.length > 0) setSpaces(data);
      });
      const personUnsub = personRepo.subscribe('org-nexus', (data) => {
        if (data && data.length > 0) setPeople(data);
      });
      const bookingUnsub = bookingRepo.subscribe('org-nexus', (data) => {
        if (data) setBookings(data);
      });
      const taskUnsub = taskRepo.subscribe('org-nexus', (data) => {
        if (data) setTasks(data);
      });
      const assetUnsub = assetRepo.subscribe('org-nexus', (data) => {
        if (data) setAssets(data);
      });
      const issueUnsub = issueRepo.subscribe('org-nexus', (data) => {
        if (data) setMaintenanceIssues(data);
      });
      const activityUnsub = activityRepo.subscribe('org-nexus', (data) => {
        if (data) setActivityLogs(data);
      });
      const catUnsub = invCatRepo.subscribe('org-nexus', (data) => {
        if (data) setInventoryCategories(data);
      });
      const itemUnsub = invItemRepo.subscribe('org-nexus', (data) => {
        if (data) setInventoryItems(data);
      });
      const stockLocUnsub = stockLocRepo.subscribe('org-nexus', (data) => {
        if (data) setStockLocations(data);
      });
      const stockBalUnsub = stockBalRepo.subscribe('org-nexus', (data) => {
        if (data) setStockBalances(data);
      });
      const stockMovUnsub = stockMovRepo.subscribe('org-nexus', (data) => {
        if (data) setStockMovements(data);
      });
      const locInvSettingUnsub = locInvSettingRepo.subscribe('org-nexus', (data) => {
        if (data) setLocationInventorySettings(data);
      });

      unsubscribes = [
        orgUnsub,
        locUnsub,
        spaceUnsub,
        personUnsub,
        bookingUnsub,
        taskUnsub,
        assetUnsub,
        issueUnsub,
        activityUnsub,
        catUnsub,
        itemUnsub,
        stockLocUnsub,
        stockBalUnsub,
        stockMovUnsub,
        locInvSettingUnsub,
      ];
    }

    initAndSubscribe();

    return () => {
      unsubscribes.forEach((unsub) => unsub && unsub());
    };
  }, []);

  // Sync Firebase Auth membership when UAT Persona switches
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      import('../services/authPersonaService').then(({ syncAuthPersonaMembership }) => {
        syncAuthPersonaMembership(currentUserId, organization.id);
      });
    }
  }, [currentUserId, organization.id]);

  const activeLocation = useMemo(
    () => locations.find((l) => l.id === currentLocationId) || null,
    [locations, currentLocationId]
  );
  const currentUser = useMemo(
    () => people.find((p) => p.id === currentUserId) || people[0] || INITIAL_PEOPLE[0],
    [people, currentUserId]
  );

  const resetToDemoData = async () => {
    await seedFirestoreData(true);
    setCurrentLocationId(null);
    setCurrentUserId('p-owner');
  };

  const logActivity = async (
    entityType: ActivityLog['entityType'],
    entityId: string,
    action: string,
    description: string,
    locationId?: string
  ) => {
    const newLog: ActivityLog = {
      id: `ACT-${Date.now()}`,
      organizationId: organization.id,
      locationId: locationId || currentLocationId || undefined,
      actorId: currentUser.id,
      actorName: currentUser.name,
      entityType,
      entityId,
      action,
      description,
      createdAt: new Date().toISOString(),
    };
    await activityRepo.create(newLog);
  };

  // Locations CRUD
  const addLocation = async (locData: Omit<Location, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newLoc: Location = {
      ...locData,
      id: `loc-${Date.now()}`,
      organizationId: organization.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await locRepo.save(newLoc);
    await logActivity('location', newLoc.id, 'LOCATION_CREATED', `Created location ${newLoc.name}`, newLoc.id);
  };

  const updateLocation = async (updatedLoc: Location) => {
    const loc = { ...updatedLoc, updatedAt: new Date().toISOString() };
    await locRepo.save(loc);
    await logActivity('location', loc.id, 'LOCATION_UPDATED', `Updated location details for ${loc.name}`, loc.id);
  };

  // Spaces CRUD
  const addSpace = async (spaceData: Omit<Space, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newSpace: Space = {
      ...spaceData,
      id: `sp-${Date.now()}`,
      organizationId: organization.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await spaceRepo.save(newSpace);
    await logActivity('space', newSpace.id, 'SPACE_CREATED', `Added space ${newSpace.name} to location`, newSpace.locationId);
  };

  const updateSpace = async (updatedSpace: Space) => {
    const sp = { ...updatedSpace, updatedAt: new Date().toISOString() };
    await spaceRepo.save(sp);
    await logActivity('space', sp.id, 'SPACE_UPDATED', `Updated space ${sp.name}`, sp.locationId);
  };

  const updateSpaceStatuses = async (
    spaceId: string,
    operational?: SpaceOperationalStatus,
    occupancy?: SpaceOccupancyStatus,
    housekeeping?: SpaceHousekeepingStatus
  ) => {
    const target = spaces.find((s) => s.id === spaceId);
    if (!target) return;

    const updatedSpace: Space = {
      ...target,
      operationalStatus: operational ?? target.operationalStatus,
      occupancyStatus: occupancy ?? target.occupancyStatus,
      housekeepingStatus: housekeeping ?? target.housekeepingStatus,
      updatedAt: new Date().toISOString(),
    };

    await spaceRepo.save(updatedSpace);
    await logActivity(
      'space',
      spaceId,
      'SPACE_STATUS_CHANGED',
      `Changed status for ${updatedSpace.name}: Op=${updatedSpace.operationalStatus}, Occ=${updatedSpace.occupancyStatus}, Hk=${updatedSpace.housekeepingStatus}`,
      updatedSpace.locationId
    );
  };

  // Booking Domain Logic with Firestore Transactional Concurrency Protection
  const createBooking = async (
    bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    // Permission check
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', bookingData.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền tạo đơn đặt phòng tại cơ sở này.' };
    }

    // Input sanity checks
    if (!bookingData.customer?.name?.trim()) {
      return { success: false, error: 'Họ và tên khách hàng là bắt buộc.' };
    }
    if (!bookingData.spaceIds || bookingData.spaceIds.length === 0) {
      return { success: false, error: 'Vui lòng chọn ít nhất một không gian hoặc phòng.' };
    }
    if (bookingData.guestCount <= 0) {
      return { success: false, error: 'Số lượng khách phải lớn hơn 0.' };
    }
    if (new Date(bookingData.startDateTime).getTime() >= new Date(bookingData.endDateTime).getTime()) {
      return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
    }

    // High-level Conflict Check
    const conflictResult = validateBookingConflict(
      {
        spaceIds: bookingData.spaceIds,
        startDateTime: bookingData.startDateTime,
        endDateTime: bookingData.endDateTime,
      },
      bookings,
      maintenanceIssues
    );

    if (conflictResult.hasConflict) {
      return { success: false, error: conflictResult.reason };
    }

    // Execute Firestore Transaction with Concurrency Lock
    const txResult = await bookingRepo.createWithConcurrencyCheck(bookingData);
    if (!txResult.success || !txResult.booking) {
      return { success: false, error: txResult.error || 'Lỗi khi tạo đơn đặt phòng.' };
    }

    const newBooking = txResult.booking;

    // Update space occupancy if booking is confirmed
    if (newBooking.bookingStatus === 'confirmed') {
      const spaceUpdates = spaces
        .filter((s) => newBooking.spaceIds.includes(s.id))
        .map((s) => spaceRepo.save({ ...s, occupancyStatus: 'reserved', updatedAt: new Date().toISOString() }));
      await Promise.all(spaceUpdates);
    }

    // Generate operational tasks
    const assignedSpaces = spaces.filter((s) => newBooking.spaceIds.includes(s.id));
    const generatedTasks = generateOperationalTasksForBooking(newBooking, assignedSpaces);

    const taskSaves = generatedTasks.map((partialTask) => {
      const fullTask: Task = {
        ...(partialTask as Task),
        id: `TSK-${Math.floor(1000 + Math.random() * 9000)}`,
        checklist: partialTask.checklist || [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return taskRepo.save(fullTask);
    });
    await Promise.all(taskSaves);

    return { success: true, booking: newBooking };
  };

  const updateBooking = async (updatedBooking: Booking) => {
    // Permission check
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', updatedBooking.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền cập nhật đơn đặt phòng tại cơ sở này.' };
    }

    if (updatedBooking.guestCount <= 0) {
      return { success: false, error: 'Số lượng khách phải lớn hơn 0.' };
    }
    if (new Date(updatedBooking.startDateTime).getTime() >= new Date(updatedBooking.endDateTime).getTime()) {
      return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
    }

    const conflictResult = validateBookingConflict(
      updatedBooking,
      bookings,
      maintenanceIssues
    );

    if (conflictResult.hasConflict) {
      return { success: false, error: conflictResult.reason };
    }

    const txResult = await bookingRepo.updateWithConcurrencyCheck(updatedBooking);
    if (!txResult.success) {
      return { success: false, error: txResult.error || 'Cập nhật đơn đặt phòng thất bại.' };
    }

    await logActivity(
      'booking',
      updatedBooking.id,
      'BOOKING_UPDATED',
      `Cập nhật chi tiết đơn đặt phòng #${updatedBooking.id}`,
      updatedBooking.locationId
    );

    return { success: true };
  };

  const updateBookingStatus = async (
    bookingId: string,
    newStatus: BookingStatus,
    paymentStatus?: PaymentStatus
  ) => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, error: 'Không tìm thấy đơn đặt phòng.' };

    // Permission check
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền thực hiện thao tác này.' };
    }

    let warnings: string[] = [];

    // Validation for Check In
    if (newStatus === 'checked_in') {
      if (booking.bookingStatus === 'checked_in') {
        return { success: false, error: 'Đơn đặt phòng này đã nhận phòng trước đó (Checked-in).' };
      }
      if (booking.bookingStatus === 'checked_out') {
        return { success: false, error: 'Đơn đặt phòng này đã trả phòng, không thể nhận phòng lại.' };
      }
      if (booking.bookingStatus === 'cancelled') {
        return { success: false, error: 'Đơn đặt phòng đã hủy, không thể nhận phòng.' };
      }

      const readiness = validateCheckInReadiness(booking, spaces);
      warnings = readiness.warnings;
      if (!readiness.canCheckIn) {
        return { success: false, error: readiness.blockers.join('; ') };
      }

      // Mark assigned spaces occupied
      const spaceSaves = spaces
        .filter((s) => booking.spaceIds.includes(s.id))
        .map((s) => spaceRepo.save({ ...s, occupancyStatus: 'occupied', updatedAt: new Date().toISOString() }));
      await Promise.all(spaceSaves);
    }

    // Validation & State sync for Check Out
    if (newStatus === 'checked_out') {
      if (booking.bookingStatus === 'checked_out') {
        return { success: false, error: 'Đơn đặt phòng này đã hoàn tất trả phòng trước đó (Checked-out).' };
      }
      if (booking.bookingStatus !== 'checked_in') {
        return { success: false, error: 'Đơn đặt phòng cần được Nhận phòng trước khi thực hiện Trả phòng.' };
      }

      // Mark spaces vacant & dirty (triggering housekeeping turn)
      const spaceSaves = spaces
        .filter((s) => booking.spaceIds.includes(s.id))
        .map((s) =>
          spaceRepo.save({ ...s, occupancyStatus: 'vacant', housekeepingStatus: 'dirty', updatedAt: new Date().toISOString() })
        );
      await Promise.all(spaceSaves);

      // Auto-generate post-checkout turnover task
      const assignedSpaces = spaces.filter((s) => booking.spaceIds.includes(s.id));
      const spaceNames = assignedSpaces.map((s) => s.name).join(', ');
      const newHousekeepingTask: Task = {
        id: `TSK-${Math.floor(1000 + Math.random() * 9000)}`,
        organizationId: booking.organizationId,
        locationId: booking.locationId,
        spaceId: booking.spaceIds[0],
        bookingId: booking.id,
        title: `Dọn dẹp & bàn giao sau trả phòng (${booking.customer.name})`,
        description: `Vệ sinh tổng thể và kiểm tra lại không gian ${spaceNames}. Kiểm tra thiết bị hư hỏng hoặc đồ bỏ quên.`,
        type: 'housekeeping',
        priority: 'high',
        dueAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        status: 'todo',
        checklist: [
          { id: '1', text: 'Thay ga trải giường và thu gom khăn giặt', completed: false },
          { id: '2', text: 'Vệ sinh khử khuẩn phòng tắm và khu sinh hoạt', completed: false },
          { id: '3', text: 'Kiểm tra tài sản & đồ dùng phòng', completed: false },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await taskRepo.save(newHousekeepingTask);
    }

    if (newStatus === 'cancelled') {
      if (booking.bookingStatus === 'checked_in' || booking.bookingStatus === 'checked_out') {
        return { success: false, error: 'Không thể hủy đơn đặt phòng khi khách đã nhận phòng hoặc đã trả phòng.' };
      }
      // Release space reservation
      const spaceSaves = spaces
        .filter((s) => booking.spaceIds.includes(s.id) && s.occupancyStatus === 'reserved')
        .map((s) => spaceRepo.save({ ...s, occupancyStatus: 'vacant', updatedAt: new Date().toISOString() }));
      await Promise.all(spaceSaves);
    }

    await bookingRepo.updateStatus(bookingId, newStatus, booking.locationId);

    await logActivity(
      'booking',
      bookingId,
      'BOOKING_STATUS_CHANGED',
      `Chuyển trạng thái đơn đặt phòng #${bookingId} thành ${newStatus.toUpperCase()}`,
      booking.locationId
    );

    return { success: true, warnings };
  };

  // Task Actions
  const addTask = async (taskData: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newTask: Task = {
      ...taskData,
      id: `TSK-${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await taskRepo.save(newTask);
    await logActivity('task', newTask.id, 'TASK_CREATED', `Created task: "${newTask.title}"`, newTask.locationId);
  };

  const updateTask = async (updatedTask: Task) => {
    const task = { ...updatedTask, updatedAt: new Date().toISOString() };
    await taskRepo.save(task);
    await logActivity('task', task.id, 'TASK_UPDATED', `Updated task: "${task.title}"`, task.locationId);
  };

  const toggleChecklistItem = async (taskId: string, checklistItemId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    const updatedChecklist = target.checklist.map((item) =>
      item.id === checklistItemId ? { ...item, completed: !item.completed } : item
    );
    const updatedTask = { ...target, checklist: updatedChecklist, updatedAt: new Date().toISOString() };
    await taskRepo.save(updatedTask);
  };

  const completeTask = async (taskId: string, note?: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    const completedTask: Task = {
      ...target,
      status: 'completed',
      completionNote: note || target.completionNote,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await taskRepo.save(completedTask);
    await logActivity(
      'task',
      taskId,
      'TASK_COMPLETED',
      `Completed task: "${completedTask.title}"`,
      completedTask.locationId
    );

    // If housekeeping task was completed on a dirty space, mark space clean!
    if (completedTask.type === 'housekeeping' && completedTask.spaceId) {
      const targetSpace = spaces.find((s) => s.id === completedTask.spaceId);
      if (targetSpace) {
        await spaceRepo.save({ ...targetSpace, housekeepingStatus: 'clean', updatedAt: new Date().toISOString() });
      }
    }
  };

  // Maintenance Issue Actions
  const addIssue = async (issueData: Omit<MaintenanceIssue, 'id' | 'reportedAt'>) => {
    const newIssue: MaintenanceIssue = {
      ...issueData,
      id: `ISS-${Math.floor(100 + Math.random() * 900)}`,
      reportedAt: new Date().toISOString(),
    };
    await issueRepo.save(newIssue);

    // If critical severity, mark space operational status to maintenance
    if (newIssue.severity === 'critical' && newIssue.spaceId) {
      const targetSpace = spaces.find((s) => s.id === newIssue.spaceId);
      if (targetSpace) {
        await spaceRepo.save({ ...targetSpace, operationalStatus: 'maintenance', updatedAt: new Date().toISOString() });
      }
    }

    await logActivity(
      'issue',
      newIssue.id,
      'ISSUE_REPORTED',
      `Reported ${newIssue.severity.toUpperCase()} issue: "${newIssue.description}"`,
      newIssue.locationId
    );
  };

  const updateIssueStatus = async (issueId: string, status: IssueStatus, resolution?: string) => {
    const target = maintenanceIssues.find((i) => i.id === issueId);
    if (!target) return;

    const updatedIssue: MaintenanceIssue = {
      ...target,
      status,
      resolution: resolution || target.resolution,
      resolvedAt: status === 'resolved' ? new Date().toISOString() : target.resolvedAt,
      closedAt: status === 'closed' ? new Date().toISOString() : target.closedAt,
    };

    await issueRepo.save(updatedIssue);

    if ((status === 'resolved' || status === 'closed') && updatedIssue.spaceId) {
      const targetSpace = spaces.find((s) => s.id === updatedIssue.spaceId);
      if (targetSpace && targetSpace.operationalStatus === 'maintenance') {
        await spaceRepo.save({ ...targetSpace, operationalStatus: 'active', updatedAt: new Date().toISOString() });
      }
    }

    await logActivity(
      'issue',
      issueId,
      'ISSUE_STATUS_CHANGED',
      `Changed maintenance issue status to ${status.toUpperCase()}`,
      updatedIssue.locationId
    );
  };

  // Asset Actions
  const addAsset = async (assetData: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>) => {
    let spaceId = assetData.spaceId;
    if (spaceId) {
      const targetSpace = spaces.find((s) => s.id === spaceId);
      if (targetSpace && targetSpace.locationId !== assetData.locationId) {
        spaceId = undefined; // reset if mismatched location
      }
    }

    const newAsset: Asset = {
      ...assetData,
      spaceId,
      id: `AST-${Math.floor(100 + Math.random() * 900)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await assetRepo.save(newAsset);
    await logActivity('asset', newAsset.id, 'ASSET_CREATED', `Đăng ký tài sản ${newAsset.name} (${newAsset.code})`, newAsset.locationId);
  };

  const updateAsset = async (updatedAsset: Asset) => {
    let spaceId = updatedAsset.spaceId;
    if (spaceId) {
      const targetSpace = spaces.find((s) => s.id === spaceId);
      if (targetSpace && targetSpace.locationId !== updatedAsset.locationId) {
        spaceId = undefined; // reset if mismatched location
      }
    }

    const sanitized = { ...updatedAsset, spaceId, updatedAt: new Date().toISOString() };
    await assetRepo.save(sanitized);
    await logActivity('asset', sanitized.id, 'ASSET_UPDATED', `Cập nhật tài sản ${sanitized.name}`, sanitized.locationId);
  };

  // Person Actions
  const addPerson = async (personData: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newPerson: Person = {
      ...personData,
      id: `p-${Date.now()}`,
      organizationId: organization.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await personRepo.save(newPerson);
    await logActivity('person', newPerson.id, 'PERSON_ADDED', `Added personnel ${newPerson.name}`);
  };

  const updatePerson = async (updatedPerson: Person) => {
    const person = { ...updatedPerson, updatedAt: new Date().toISOString() };
    await personRepo.save(person);
    await logActivity('person', person.id, 'PERSON_UPDATED', `Updated profile/roles for ${person.name}`);
  };

  // Inventory Actions
  const addInventoryCategory = async (catData: Omit<InventoryCategory, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newCat: InventoryCategory = {
      ...catData,
      id: `cat-${Date.now()}`,
      organizationId: organization.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await invCatRepo.save(newCat);
    await logActivity('inventory', newCat.id, 'INVENTORY_CATEGORY_CREATED', `Tạo danh mục vật tư "${newCat.name}"`);
  };

  const addInventoryItem = async (itemData: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newItem: InventoryItem = {
      ...itemData,
      id: `inv-${Date.now()}`,
      organizationId: organization.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await invItemRepo.save(newItem);
    await logActivity('inventory', newItem.id, 'INVENTORY_ITEM_CREATED', `Tạo vật tư tiêu hao "${newItem.name}" (${newItem.code})`);
  };

  const updateInventoryItem = async (updatedItem: InventoryItem) => {
    const item = { ...updatedItem, updatedAt: new Date().toISOString() };
    await invItemRepo.save(item);
    await logActivity('inventory', item.id, 'INVENTORY_ITEM_UPDATED', `Cập nhật thông tin vật tư "${item.name}"`);
  };

  const addStockLocation = async (stockLocData: Omit<StockLocation, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newStockLoc: StockLocation = {
      ...stockLocData,
      id: `sl-${Date.now()}`,
      organizationId: organization.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await stockLocRepo.save(newStockLoc);
    await logActivity('inventory', newStockLoc.id, 'STOCK_LOCATION_CREATED', `Tạo kho/vị trí lưu trữ "${newStockLoc.name}"`, newStockLoc.locationId);
  };

  const updateStockLocation = async (updatedStockLoc: StockLocation) => {
    const stockLoc = { ...updatedStockLoc, updatedAt: new Date().toISOString() };
    await stockLocRepo.save(stockLoc);
    await logActivity('inventory', stockLoc.id, 'STOCK_LOCATION_UPDATED', `Cập nhật kho/vị trí "${stockLoc.name}"`, stockLoc.locationId);
  };

  const recordStockMovement = async (
    params: Omit<RecordStockMovementParams, 'organizationId' | 'performedBy' | 'actorName'>
  ): Promise<{ success: boolean; error?: string }> => {
    const fullParams: RecordStockMovementParams = {
      ...params,
      organizationId: organization.id,
      performedBy: currentUser.id,
      actorName: currentUser.name,
    };
    return await InventoryService.recordStockMovement(fullParams);
  };

  const updateLocationInventorySetting = async (
    settingData: Omit<LocationInventorySetting, 'id' | 'updatedAt'>
  ) => {
    const id = `${settingData.locationId}_${settingData.inventoryItemId}`;
    const setting: LocationInventorySetting = {
      ...settingData,
      id,
      organizationId: organization.id,
      updatedAt: new Date().toISOString(),
    };
    await locInvSettingRepo.save(setting);
    await logActivity('inventory', id, 'INVENTORY_SETTING_UPDATED', `Cập nhật cấu hình định mức tồn kho cho địa điểm`, setting.locationId);
  };

  return (
    <AppContext.Provider
      value={{
        organization,
        locations,
        spaces,
        bookings,
        tasks,
        people,
        assets,
        maintenanceIssues,
        activityLogs,
        inventoryCategories,
        inventoryItems,
        stockLocations,
        stockBalances,
        stockMovements,
        locationInventorySettings,
        currentLocationId,
        currentUser,
        activeLocation,

        setCurrentLocationId,
        setCurrentUserId,
        resetToDemoData,

        addLocation,
        updateLocation,
        addSpace,
        updateSpace,
        updateSpaceStatuses,

        createBooking,
        updateBooking,
        updateBookingStatus,

        addTask,
        updateTask,
        toggleChecklistItem,
        completeTask,

        addIssue,
        updateIssueStatus,

        addAsset,
        updateAsset,

        addPerson,
        updatePerson,

        addInventoryCategory,
        addInventoryItem,
        updateInventoryItem,
        addStockLocation,
        updateStockLocation,
        recordStockMovement,
        updateLocationInventorySetting,

        logActivity,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

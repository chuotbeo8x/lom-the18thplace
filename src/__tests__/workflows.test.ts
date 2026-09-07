import { describe, it, expect, beforeEach } from 'vitest';
import {
  validateBookingRequest,
  canCheckIn,
  canCheckOut,
  createAuditLog,
  recordAssetConditionChange,
  hasPermission,
  recordAssetMovement,
} from '../lib/domainLogic';
import {
  Location,
  Space,
  Person,
  Booking,
  Task,
  MaintenanceIssue,
  Asset,
  ActivityLog,
} from '../types';

describe('Operational Workflows & Integration Scenarios', () => {
  let locations: Location[];
  let spaces: Space[];
  let people: Person[];
  let bookings: Booking[];
  let tasks: Task[];
  let issues: MaintenanceIssue[];
  let assets: Asset[];
  let logs: ActivityLog[];

  beforeEach(() => {
    locations = [
      {
        id: 'loc-saigon',
        organizationId: 'org-1',
        code: 'SGN-01',
        name: 'Khu nghỉ dưỡng Sài Gòn Riverside',
        type: 'resort',
        status: 'active',
        address: '123 Nguyen Van Linh, Q.7, TP.HCM',
        description: 'Khu nghỉ dưỡng cao cấp ven sông',
        managerIds: ['p-1'],
        timezone: 'Asia/Ho_Chi_Minh',
        defaultCheckInTime: '14:00',
        defaultCheckOutTime: '12:00',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
    ];

    spaces = [
      {
        id: 'sp-101',
        organizationId: 'org-1',
        locationId: 'loc-saigon',
        code: 'R101',
        name: 'Biệt thự Ven Sông 101',
        type: 'other',
        description: 'Biệt thự view sông',
        capacity: 6,
        floorZone: 'Khu A',
        images: [],
        amenities: ['Hồ bơi riêng', 'Wifi', 'Bếp'],
        operationalStatus: 'active',
        occupancyStatus: 'vacant',
        housekeepingStatus: 'clean',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
      {
        id: 'sp-102',
        organizationId: 'org-1',
        locationId: 'loc-saigon',
        code: 'R102',
        name: 'Biệt thự Ven Sông 102',
        type: 'other',
        description: 'Biệt thự cao cấp',
        capacity: 6,
        floorZone: 'Khu A',
        images: [],
        amenities: ['Hồ bơi riêng', 'Wifi'],
        operationalStatus: 'active',
        occupancyStatus: 'vacant',
        housekeepingStatus: 'clean',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
      {
        id: 'sp-201',
        organizationId: 'org-1',
        locationId: 'loc-saigon',
        code: 'P201',
        name: 'Phòng Meeting Executive 201',
        type: 'meeting_room',
        description: 'Phòng họp điều hành',
        capacity: 20,
        floorZone: 'Khu B',
        images: [],
        amenities: ['Máy chiếu', 'Bảng trắng'],
        operationalStatus: 'active',
        occupancyStatus: 'vacant',
        housekeepingStatus: 'clean',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
    ];

    people = [
      {
        id: 'p-1',
        organizationId: 'org-1',
        name: 'Trần Văn Quản Lý',
        email: 'quanly@saigonriverside.vn',
        phone: '0901112223',
        roles: ['location_manager'],
        assignedLocationIds: ['loc-saigon'],
        status: 'active',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
      {
        id: 'p-2',
        organizationId: 'org-1',
        name: 'Lê Thị Lễ Tân',
        email: 'letan@saigonriverside.vn',
        phone: '0903334445',
        roles: ['reception'],
        assignedLocationIds: ['loc-saigon'],
        status: 'active',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
      {
        id: 'p-3',
        organizationId: 'org-1',
        name: 'Phạm Văn Buồng Phòng',
        email: 'buongphong@saigonriverside.vn',
        phone: '0905556667',
        roles: ['housekeeping'],
        assignedLocationIds: ['loc-saigon'],
        status: 'active',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
      {
        id: 'p-4',
        organizationId: 'org-1',
        name: 'Hoàng Văn Kỹ Thuật',
        email: 'kythuat@saigonriverside.vn',
        phone: '0907778889',
        roles: ['maintenance'],
        assignedLocationIds: ['loc-saigon'],
        status: 'active',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
    ];

    bookings = [];
    tasks = [];
    issues = [];
    assets = [
      {
        id: 'ast-ac1',
        organizationId: 'org-1',
        code: 'AC-101',
        name: 'Điều hòa Daikin Inverter 2.5HP',
        category: 'Điện lạnh',
        locationId: 'loc-saigon',
        spaceId: 'sp-101',
        condition: 'good',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      },
    ];
    logs = [];
  });

  it('Scenario A — Normal guest lifecycle', () => {
    // 1. Create booking for Space 101
    const newBooking: Booking = {
      id: 'bk-A1',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceIds: ['sp-101'],
      customer: {
        name: 'Nguyễn Thị Khách Hàng',
        email: 'khachhang@gmail.com',
        phone: '0988888888',
      },
      guestCount: 4,
      startDateTime: '2026-08-20T14:00:00Z',
      endDateTime: '2026-08-22T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      pricing: { baseAmount: 8000000, totalAmount: 8000000, currency: 'VND' },
      createdBy: 'p-2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    bookings.push(newBooking);

    // Update space to reserved
    spaces[0].occupancyStatus = 'reserved';
    logs.push(
      createAuditLog('Lê Thị Lễ Tân', 'reception', 'BOOKING_CREATED', `Tạo đơn đặt phòng #${newBooking.id}`)
    );

    expect(spaces[0].occupancyStatus).toBe('reserved');

    // 2. Create preparation tasks
    const prepTask: Task = {
      id: 'tsk-prep-1',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceId: 'sp-101',
      bookingId: 'bk-A1',
      title: 'Chuẩn bị phòng đón khách Nguyễn Thị Khách Hàng',
      description: 'Kiểm tra khăn, giường, nước uống chào mừng',
      type: 'housekeeping',
      priority: 'normal',
      status: 'todo',
      assignedTo: 'p-3',
      dueAt: '2026-08-20T13:00:00Z',
      checklist: [{ id: 'chk-1', text: 'Set up hoa tươi', completed: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tasks.push(prepTask);

    // Complete prep task
    prepTask.status = 'completed';
    prepTask.completedAt = new Date().toISOString();
    logs.push(createAuditLog('Phạm Văn Buồng Phòng', 'housekeeping', 'TASK_COMPLETED', `Hoàn thành chuẩn bị phòng R101`));

    expect(tasks[0].status).toBe('completed');

    // 3. Guest arrives -> Check in
    const checkInCheck = canCheckIn(newBooking, spaces);
    expect(checkInCheck.allowed).toBe(true);

    newBooking.bookingStatus = 'checked_in';
    spaces[0].occupancyStatus = 'occupied';
    logs.push(createAuditLog('Lê Thị Lễ Tân', 'reception', 'CHECK_IN', `Khách nhận phòng R101`));

    expect(spaces[0].occupancyStatus).toBe('occupied');

    // 4. Guest departs -> Check out
    const checkOutCheck = canCheckOut(newBooking);
    expect(checkOutCheck.allowed).toBe(true);

    newBooking.bookingStatus = 'checked_out';
    spaces[0].occupancyStatus = 'vacant';
    spaces[0].housekeepingStatus = 'dirty';

    // Auto turnover task created
    const turnoverTask: Task = {
      id: 'tsk-turnover-1',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceId: 'sp-101',
      bookingId: 'bk-A1',
      title: 'Dọn phòng sau khi trả phòng (R101)',
      description: 'Thay ga giường, vệ sinh toàn bộ biệt thự',
      type: 'housekeeping',
      priority: 'high',
      status: 'todo',
      assignedTo: 'p-3',
      dueAt: '2026-08-22T14:00:00Z',
      checklist: [{ id: 'chk-clean', text: 'Thay vỏ chăn ga', completed: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tasks.push(turnoverTask);

    expect(spaces[0].housekeepingStatus).toBe('dirty');

    // 5. Complete turnover housekeeping -> Space clean and vacant
    turnoverTask.status = 'completed';
    spaces[0].housekeepingStatus = 'clean';
    logs.push(createAuditLog('Phạm Văn Buồng Phòng', 'housekeeping', 'HOUSEKEEPING_COMPLETED', `Phòng R101 đã dọn sạch`));

    expect(spaces[0].occupancyStatus).toBe('vacant');
    expect(spaces[0].housekeepingStatus).toBe('clean');
    expect(logs.length).toBe(4);
  });

  it('Scenario B — Booking conflict prevention', () => {
    // Existing active booking on Space 101
    bookings.push({
      id: 'bk-existing',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceIds: ['sp-101'],
      customer: { name: 'Khách A', email: 'a@gmail.com', phone: '0901' },
      guestCount: 2,
      startDateTime: '2026-08-20T14:00:00Z',
      endDateTime: '2026-08-25T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      pricing: { baseAmount: 10000000, totalAmount: 10000000, currency: 'VND' },
      createdBy: 'p-2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Attempt overlapping Booking B
    const validation = validateBookingRequest(
      spaces,
      bookings,
      '2026-08-22T14:00:00Z',
      '2026-08-24T12:00:00Z',
      ['sp-101']
    );

    expect(validation.valid).toBe(false);
    expect(validation.errorMessage).toContain('đã có lịch đặt');
  });

  it('Scenario C — Maintenance conflict', () => {
    // Report serious issue for Space 102
    const issue: MaintenanceIssue = {
      id: 'iss-1',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceId: 'sp-102',
      description: 'Hệ thống điện bị chập cháy',
      severity: 'critical',
      status: 'reported',
      reportedBy: 'p-2',
      reportedAt: new Date().toISOString(),
    };
    issues.push(issue);

    // Mark Space 102 as maintenance
    spaces[1].operationalStatus = 'maintenance';

    // Attempt normal booking for Space 102
    const validation = validateBookingRequest(
      spaces,
      bookings,
      '2026-08-20T14:00:00Z',
      '2026-08-22T12:00:00Z',
      ['sp-102']
    );

    expect(validation.valid).toBe(false);
    expect(validation.errorMessage).toContain('Bảo trì');

    // Resolve maintenance issue
    issue.status = 'resolved';
    issue.resolution = 'Thay thế toàn bộ CB aptomat và dây nguồn chính';
    spaces[1].operationalStatus = 'active';

    // Retry booking -> should succeed
    const validationAfterResolve = validateBookingRequest(
      spaces,
      bookings,
      '2026-08-20T14:00:00Z',
      '2026-08-22T12:00:00Z',
      ['sp-102']
    );

    expect(validationAfterResolve.valid).toBe(true);
  });

  it('Scenario D — Operational issue during stay', () => {
    // Guest checked in
    const activeBooking: Booking = {
      id: 'bk-stay',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceIds: ['sp-101'],
      customer: { name: 'Khách Đang Ở', email: 'khach@gmail.com', phone: '0909' },
      guestCount: 2,
      startDateTime: '2026-08-10T14:00:00Z',
      endDateTime: '2026-08-15T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'checked_in',
      paymentStatus: 'paid',
      pricing: { baseAmount: 5000000, totalAmount: 5000000, currency: 'VND' },
      createdBy: 'p-2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    bookings.push(activeBooking);
    spaces[0].occupancyStatus = 'occupied';

    // Asset problem reported
    assets[0] = recordAssetConditionChange(assets[0], 'damaged', 'Máy lạnh chảy nước');

    // Issue created
    const issue: MaintenanceIssue = {
      id: 'iss-ac-1',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceId: 'sp-101',
      assetId: 'ast-ac1',
      description: 'Điều hòa Daikin chảy nước dầm dề phòng 101',
      severity: 'high',
      status: 'assigned',
      reportedBy: 'p-2',
      assignedTo: 'p-4',
      reportedAt: new Date().toISOString(),
    };
    issues.push(issue);

    // Task assigned to technician
    const task: Task = {
      id: 'tsk-maint-1',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceId: 'sp-101',
      assetId: 'ast-ac1',
      issueId: 'iss-ac-1',
      title: 'Xử lý chảy nước điều hòa phòng 101',
      description: 'Thông ống thoát nước ngưng và vệ sinh phin lọc',
      type: 'maintenance',
      priority: 'urgent',
      status: 'in_progress',
      assignedTo: 'p-4',
      dueAt: '2026-08-12T18:00:00Z',
      checklist: [{ id: '1', text: 'Thông ống ngưng', completed: true }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tasks.push(task);

    // Technician completes task and resolves issue
    task.status = 'completed';
    issue.status = 'resolved';
    issue.resolution = 'Đã thông ống xả ngưng và lau khô sàn';
    assets[0] = recordAssetConditionChange(assets[0], 'good', 'Đã sửa xong chảy nước');

    logs.push(
      createAuditLog('Hoàng Văn Kỹ Thuật', 'maintenance', 'ISSUE_RESOLVED', `Đã giải quyết sự cố chảy nước điều hòa R101`)
    );

    expect(assets[0].condition).toBe('good');
    expect(issues[0].status).toBe('resolved');
    expect(tasks[0].status).toBe('completed');
    expect(logs.length).toBe(1);
  });

  it('Scenario E — Multi-space booking', () => {
    // Booking requiring both Space 101 and Space 102
    const multiSpaceBooking: Booking = {
      id: 'bk-multi',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceIds: ['sp-101', 'sp-102'],
      customer: { name: 'Đoàn Khách Gia Đình', email: 'doankhach@gmail.com', phone: '0977777777' },
      guestCount: 12,
      startDateTime: '2026-08-28T14:00:00Z',
      endDateTime: '2026-08-30T12:00:00Z',
      type: 'event',
      source: 'direct',
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      pricing: { baseAmount: 16000000, totalAmount: 16000000, currency: 'VND' },
      createdBy: 'p-2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    bookings.push(multiSpaceBooking);

    // Reserve both spaces
    spaces[0].occupancyStatus = 'reserved';
    spaces[1].occupancyStatus = 'reserved';

    // Verify conflicting single booking on Space 102 is rejected
    const conflictValidation = validateBookingRequest(
      spaces,
      bookings,
      '2026-08-29T14:00:00Z',
      '2026-08-31T12:00:00Z',
      ['sp-102']
    );
    expect(conflictValidation.valid).toBe(false);

    // Cancel multi-space booking
    multiSpaceBooking.bookingStatus = 'cancelled';
    spaces[0].occupancyStatus = 'vacant';
    spaces[1].occupancyStatus = 'vacant';

    // Verify both spaces are released and single booking is now allowed
    const validationAfterCancel = validateBookingRequest(
      spaces,
      bookings,
      '2026-08-29T14:00:00Z',
      '2026-08-31T12:00:00Z',
      ['sp-102']
    );
    expect(validationAfterCancel.valid).toBe(true);
  });

  it('Scenario F — Edge case regression: Double Check-in, Double Check-out, Invalid Transitions', () => {
    const booking: Booking = {
      id: 'bk-edge',
      organizationId: 'org-1',
      locationId: 'loc-saigon',
      spaceIds: ['sp-101'],
      customer: { name: 'Nguyễn Văn Edge', email: 'edge@gmail.com', phone: '0911' },
      guestCount: 2,
      startDateTime: '2026-08-15T14:00:00Z',
      endDateTime: '2026-08-17T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      pricing: { baseAmount: 2000000, totalAmount: 2000000, currency: 'VND' },
      createdBy: 'p-2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 1. Initial check-in allowed
    let checkIn = canCheckIn(booking, spaces);
    expect(checkIn.allowed).toBe(true);

    booking.bookingStatus = 'checked_in';

    // 2. Second check-in blocked
    let secondCheckIn = canCheckIn(booking, spaces);
    expect(secondCheckIn.allowed).toBe(false);
    expect(secondCheckIn.reason).toContain('Checked-in');

    // 3. First check-out allowed
    let checkOut = canCheckOut(booking);
    expect(checkOut.allowed).toBe(true);

    booking.bookingStatus = 'checked_out';

    // 4. Second check-out blocked
    let secondCheckOut = canCheckOut(booking);
    expect(secondCheckOut.allowed).toBe(false);
    expect(secondCheckOut.reason).toContain('Checked-out');

    // 5. Check-in on checked_out blocked
    let checkInOnOut = canCheckIn(booking, spaces);
    expect(checkInOnOut.allowed).toBe(false);
  });

  it('Scenario G — Role capability and location boundary enforcement', () => {
    // 1. Housekeeping role cannot manage bookings or organization
    expect(hasPermission('housekeeping', 'manage_bookings')).toBe(false);
    expect(hasPermission('housekeeping', 'manage_organization')).toBe(false);
    expect(hasPermission('housekeeping', 'manage_housekeeping')).toBe(true);

    // 2. Reception role can manage bookings and check-in/out but not organization or maintenance management
    expect(hasPermission('reception', 'manage_bookings')).toBe(true);
    expect(hasPermission('reception', 'check_in_out')).toBe(true);
    expect(hasPermission('reception', 'manage_organization')).toBe(false);

    // 3. Location scoping check for Location Manager assigned strictly to loc-saigon
    expect(hasPermission('location_manager', 'manage_spaces', ['loc-saigon'], 'loc-saigon')).toBe(true);
    expect(hasPermission('location_manager', 'manage_spaces', ['loc-saigon'], 'loc-hanoi')).toBe(false);
  });

  it('Scenario H — Asset location-space consistency check', () => {
    const asset: Asset = {
      id: 'ast-test',
      organizationId: 'org-1',
      code: 'AST-TEST-01',
      name: 'Tivi Sony 65 inch',
      category: 'Điện tử',
      locationId: 'loc-saigon',
      spaceId: 'sp-101',
      condition: 'good',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Asset belongs to loc-saigon and space sp-101
    expect(asset.locationId).toBe('loc-saigon');
    expect(asset.spaceId).toBe('sp-101');

    // Moving to space sp-102 (same location)
    const moved = recordAssetMovement(asset, 'loc-saigon', 'sp-102');
    expect(moved.locationId).toBe('loc-saigon');
    expect(moved.spaceId).toBe('sp-102');
  });
});


import { screens } from './vi.screens';

export const vi = {
  // App Shell & Common Layout
  app: {
    title: 'Location Operations Management',
    subtitle: 'Trụ sở Doanh nghiệp',
    allLocations: 'Tất cả cơ sở (Toàn hệ thống)',
    switchUser: 'Đổi tài khoản người dùng',
    loadingView: 'Đang mở màn hình…',
  },

  // Navigation Tabs
  nav: {
    today: 'Tổng quan hôm nay',
    bookings: 'Đặt chỗ & Nhận phòng',
    locations: 'Cơ sở vật chất',
    locationOverview: 'Tổng quan cơ sở',
    spaces: 'Không gian & Phòng',
    calendar: 'Lịch vận hành',
    tasks: 'Nhiệm vụ & Công việc',
    maintenance: 'Bảo trì & Sự cố',
    assets: 'Tài sản & Thiết bị',
    inventory: 'Vật tư tiêu hao',
    finance: 'Tài chính',
    people: 'Nhân sự & Phân công',
    activity: 'Nhật ký hoạt động',
  },

  mobileTabs: {
    today: 'Hôm nay',
    loc_overview: 'Hôm nay',
    bookings: 'Đặt chỗ',
    loc_bookings: 'Đặt chỗ',
    calendar: 'Lịch',
    loc_calendar: 'Lịch',
    spaces: 'Phòng',
    loc_spaces: 'Phòng',
    tasks: 'Công việc',
    loc_tasks: 'Công việc',
    maintenance: 'Sự cố',
    loc_maintenance: 'Sự cố',
    assets: 'Tài sản',
    loc_assets: 'Tài sản',
    inventory: 'Kho',
    loc_inventory: 'Kho',
    people: 'Danh bạ',
    loc_people: 'Danh bạ',
  },

  // Status Labels & Dimensions
  statuses: {
    // Operational Status
    active: 'Đang hoạt động',
    maintenance: 'Đang bảo trì',
    unavailable: 'Tạm ngưng',
    inactive: 'Ngưng hoạt động',

    // Occupancy Status
    vacant: 'Phòng trống',
    reserved: 'Đã đặt chỗ',
    occupied: 'Đang có khách',

    // Housekeeping Status
    clean: 'Sạch',
    dirty: 'Cần dọn',
    inspecting: 'Đang kiểm tra',

    // Booking Status
    draft: 'Bản nháp',
    inquiry: 'Đang hỏi giá',
    pending: 'Chờ xác nhận',
    confirmed: 'Đã xác nhận',
    checked_in: 'Đã nhận phòng',
    checked_out: 'Đã trả phòng',
    cancelled: 'Đã hủy',
    no_show: 'Khách không đến',

    // Payment Status
    unpaid: 'Chưa thanh toán',
    partial: 'Đã cọc',
    paid: 'Đã thanh toán đủ',
    deposit_paid: 'Đã cọc',
    fully_paid: 'Đã thanh toán đủ',
    refunded: 'Đã hoàn tiền',

    // Priorities / Severities
    low: 'Thấp',
    normal: 'Bình thường',
    high: 'Cao',
    urgent: 'Khẩn cấp',
    critical: 'Nghiêm trọng',

    // Task Status
    todo: 'Cần làm',
    in_progress: 'Đang thực hiện',
    blocked: 'Đang nghẽn',
    completed: 'Hoàn thành',

    // Issue Status
    reported: 'Đã báo cáo',
    triaged: 'Đã phân loại',
    assigned: 'Đã phân công',
    resolved: 'Đã giải quyết',
    closed: 'Đã đóng',

    // Asset Conditions
    good: 'Tốt',
    needs_attention: 'Cần chú ý',
    damaged: 'Hư hỏng',
    lost: 'Thất lạc',
    disposed: 'Đã thanh lý',

    // Personnel Status
    on_leave: 'Nghỉ phép',

    // Stock Movement Status
    stock_in: 'Nhập kho',
    stock_out: 'Xuất kho',
    transfer: 'Chuyển kho',
    consumption: 'Sử dụng',
    adjustment_in: 'Đ/Chỉnh tăng',
    adjustment_out: 'Đ/Chỉnh giảm',
  },

  // Roles
  roles: {
    owner: 'Chủ sở hữu',
    admin: 'Quản trị viên',
    location_manager: 'Quản lý cơ sở',
    reception: 'Lễ tân',
    housekeeping: 'Buồng phòng',
    maintenance: 'Bảo trì',
    security: 'Bảo vệ',
    accountant: 'Kế toán',
    collaborator: 'Cộng tác viên',
  },

  // Space Types
  spaceTypes: {
    bedroom: 'Phòng ngủ',
    living_room: 'Phòng khách',
    kitchen: 'Nhà bếp',
    garden: 'Sân vườn',
    swimming_pool: 'Hồ bơi',
    meeting_room: 'Phòng họp',
    event_area: 'Khu vực sự kiện',
    bbq_area: 'Khu vực BBQ',
    warehouse: 'Kho / Lưu trữ',
    parking: 'Bãi đỗ xe',
    other: 'Không gian khác',
  },

  // Task Types
  taskTypes: {
    housekeeping: 'Buồng phòng',
    maintenance: 'Bảo trì',
    inspection: 'Kiểm tra',
    guest_service: 'Dịch vụ khách hàng',
    setup: 'Chuẩn bị / Set up',
    other: 'Khác',
  },

  // Common UI Terms
  common: {
    search: 'Tìm kiếm...',
    filter: 'Lọc',
    all: 'Tất cả',
    type: 'Loại',
    status: 'Trạng thái',
    priority: 'Độ ưu tiên',
    actions: 'Thao tác',
    cancel: 'Hủy bỏ',
    save: 'Lưu thay đổi',
    create: 'Tạo mới',
    edit: 'Chỉnh sửa',
    close: 'Đóng',
    confirm: 'Xác nhận',
    details: 'Chi tiết',
    notes: 'Ghi chú',
    location: 'Cơ sở',
    space: 'Không gian',
    assignee: 'Người phụ trách',
    unassigned: 'Chưa phân công',
    dueAt: 'Hạn hoàn thành',
    createdAt: 'Ngày tạo',
    total: 'Tổng cộng',
    viewAll: 'Xem tất cả',
    none: 'Không có',
    required: 'Bắt buộc',
    loading: 'Đang xử lý...',
    saving: 'Đang lưu…',
    retrying: 'Đang thử lại…',
    signingOut: 'Đang đăng xuất…',
    description: 'Mô tả',
    noLocationAccessTitle: 'Tài khoản chưa được phân quyền cơ sở',
    noLocationAccessBody: 'Phiên đăng nhập vẫn hợp lệ nhưng hiện không có cơ sở nào được cấp quyền cho tài khoản này.',
    unsavedDiscardWarning: 'Bạn có thay đổi chưa lưu. Bạn chắc chắn muốn đóng hộp thoại này?',
    searchSelectPlaceholder: 'Tìm nhanh lựa chọn...',
    noMatchingOptions: 'Không tìm thấy lựa chọn phù hợp',
    clearSearch: 'Xóa từ khóa tìm kiếm',
    selectPlaceholder: 'Chọn một mục...',
  },

  // Today View
  today: {
    title: 'Trung tâm điều hành vận hành',
    subtitle: 'Theo dõi thời gian thực các hoạt động nhận/trả phòng, vệ sinh và bảo trì',
    arrivalsToday: 'Lượt đến hôm nay',
    departuresToday: 'Lượt đi hôm nay',
    uncleanedSpaces: 'Không gian chưa dọn',
    activeIssues: 'Sự cố bảo trì',
    pendingCheckIn: 'Chờ nhận phòng',
    checkedIn: 'Đang ở',
    requiresTurnover: 'Cần dọn dẹp',
    unresolvedFaults: 'Chưa khắc phục',
    checkInAction: 'Nhận phòng',
    checkOutAction: 'Trả phòng',
    markClean: 'Đánh dấu sạch',
    quickBooking: 'Tạo đặt chỗ nhanh',
    reportIssueQuick: 'Báo sự cố',
    housekeepingAlerts: 'Cảnh báo Buồng phòng & Dọn dẹp',
    openMaintenance: 'Sự cố bảo trì chưa xử lý',
    guests: 'khách',
    nights: 'đêm',
  },

  // Bookings View
  bookings: {
    title: 'Quản lý Đặt chỗ & Lưu trú',
    subtitle: 'Theo dõi đặt chỗ, quy trình kiểm tra điều kiện nhận phòng và trạng thái thanh toán',
    newBooking: 'Tạo đặt chỗ mới',
    searchPlaceholder: 'Tìm theo tên khách, mã đặt chỗ, email, số điện thoại...',
    table: {
      id: 'Mã đặt chỗ',
      customer: 'Khách hàng',
      spaces: 'Cơ sở & Không gian',
      dates: 'Thời gian lưu trú',
      guests: 'Số khách',
      status: 'Trạng thái đặt chỗ',
      payment: 'Thanh toán',
      total: 'Tổng tiền',
      actions: 'Thao tác',
    },
    modal: {
      createTitle: 'Tạo đặt chỗ mới',
      editTitle: 'Cập nhật thông tin đặt chỗ',
      customerName: 'Họ và tên khách hàng *',
      email: 'Email liên hệ (không bắt buộc)',
      phone: 'Số điện thoại',
      bookingType: 'Loại hình đặt chỗ',
      guestsCount: 'Số lượng khách',
      startDate: 'Ngày & Giờ nhận phòng *',
      endDate: 'Ngày & Giờ trả phòng *',
      selectLocation: 'Chọn cơ sở vật chất *',
      selectSpaces: 'Chọn không gian / phòng gán *',
      nightlyRate: 'Đơn giá theo đêm / giờ (₫)',
      cleaningFee: 'Phí vệ sinh (₫)',
      totalAmount: 'Tổng chi phí (₫)',
      depositAmount: 'Số tiền đặt cọc (₫)',
      bookingStatus: 'Trạng thái đặt chỗ',
      paymentStatus: 'Trạng thái thanh toán',
      notes: 'Ghi chú đặc biệt',
    },
    readiness: {
      blocked: 'Không thể nhận phòng!',
      warning: 'Lưu ý khi nhận phòng:',
    },
  },

  // Locations View
  locations: {
    title: 'Danh mục Cơ sở vật chất',
    subtitle: 'Quản lý villa, văn phòng, nhà chung và khu vực sự kiện',
    addLocation: 'Thêm cơ sở mới',
    openWorkspace: 'Mở workspace',
    searchPlaceholder: 'Tìm theo tên, mã cơ sở, địa chỉ...',
    spacesCount: 'Không gian',
    managers: 'Quản lý',
    noManager: 'Chưa có quản lý',
    checkInTime: 'Nhận phòng',
    checkOutTime: 'Trả phòng',
    status: 'Trạng thái',
    modal: {
      createTitle: 'Đăng ký cơ sở vật chất mới',
      editTitle: 'Chỉnh sửa thông tin cơ sở',
      editSubtitle: 'Cấu hình thông tin địa điểm, múi giờ và thời gian nhận/trả phòng',
      name: 'Tên cơ sở vật chất *',
      code: 'Mã cơ sở *',
      type: 'Loại hình cơ sở',
      status: 'Trạng thái vận hành',
      address: 'Địa chỉ cụ thể',
      description: 'Mô tả tổng quan',
      timezone: 'Múi giờ',
      coverImage: 'Đường dẫn ảnh bìa (URL)',
      checkInTime: 'Giờ nhận phòng chuẩn',
      checkOutTime: 'Giờ trả phòng chuẩn',
    },
  },

  // Location Overview
  locationOverview: {
    spacesCount: 'Tổng không gian',
    arrivalsToday: 'Lượt đến hôm nay',
    departuresToday: 'Lượt đi hôm nay',
    uncleanedSpaces: 'Không gian chưa dọn',
    activeIssues: 'Sự cố bảo trì',
    spacesTitle: 'Danh sách không gian',
    openTasksTitle: 'Nhiệm vụ cần làm',
    allSpaces: 'Tất cả không gian',
    taskBoard: 'Bảng công việc',
    managers: 'Người quản lý:',
    unassigned: 'Chưa phân công',
    usableArea: 'Khu vực sử dụng',
    pendingArrival: 'Chờ nhận phòng',
    inHouse: 'Đang lưu trú',
    needCleaning: 'Cần vệ sinh',
    inProgress: 'Đang xử lý',
  },

  // Spaces View
  spaces: {
    title: 'Danh mục Không gian & Phòng',
    subtitle: 'Các khu vực sử dụng cụ thể tại các cơ sở vật chất',
    operationalSubtitle: 'Trạng thái vận hành của các không gian trong phạm vi cơ sở được phân công',
    spacesCountUnit: 'không gian',
    turnoverNotice: 'Phòng chưa sẵn sàng: còn việc dọn phòng sau khi khách trả phòng. Hoàn thành việc đó để phòng chuyển sang Sạch.',
    awaitingTurnover: 'Chờ dọn sau trả phòng',
    housekeepingStatus: 'Trạng thái vệ sinh',
    addSpace: 'Thêm không gian mới',
    updateStatuses: 'Cập nhật trạng thái',
    saveStatus: 'Lưu trạng thái',
    searchPlaceholder: 'Tìm theo tên không gian hoặc mã phòng...',
    capacity: 'Sức chứa',
    persons: 'người',
    floorZone: 'Tầng / Khu vực',
    amenities: 'Tiện ích',
    dimensions: 'Các chiều trạng thái',
    card: {
      statusTitle: 'Trạng thái 3 chiều',
      updateStatusBtn: 'Cập nhật trạng thái',
    },
    modal: {
      createTitle: 'Thêm không gian mới',
      editTitle: 'Chỉnh sửa không gian',
      editSubtitle: 'Thiết lập thông tin không gian vật lý trong địa điểm',
      updateStatusTitle: 'Cập nhật trạng thái',
      occupancyManagedByBooking: 'do vòng đời Booking quản lý',
      name: 'Tên không gian / phòng *',
      spaceName: 'Tên không gian / phòng *',
      code: 'Mã không gian *',
      type: 'Loại không gian *',
      spaceType: 'Loại không gian',
      capacity: 'Sức chứa tối đa (người)',
      floorZone: 'Tầng / Khu vực',
      description: 'Mô tả không gian',
      amenities: 'Tiện nghi (Phân cách bằng dấu phẩy)',
      operationalStatus: 'Trạng thái vận hành',
      occupancyStatus: 'Trạng thái lưu trú',
      housekeepingStatus: 'Trạng thái vệ sinh',
    },
  },

  // Calendar View
  calendar: {
    title: 'Lịch vận hành tập trung',
    subtitle: 'Ma trận trực quan về đặt phòng, lượt lưu trú và thời gian bảo trì',
    today: 'Hôm nay',
    spacesLocations: 'Không gian & Cơ sở',
    available: 'Còn trống',
    maintenanceBlock: 'Khóa bảo trì',
  },

  // Tasks View
  tasks: {
    title: 'Quản lý Nhiệm vụ & Công việc',
    subtitle: 'Nhiệm vụ buồng phòng, bảo trì và kiểm tra chất lượng',
    createTask: 'Tạo nhiệm vụ',
    complete: 'Hoàn thành',
    done: 'Đã xong',
    kanban: 'Bảng Kanban',
    list: 'Danh sách',
    searchPlaceholder: 'Tìm theo tiêu đề hoặc nội dung nhiệm vụ...',
    due: 'Hạn chót',
    dueAt: 'Hạn hoàn thành',
    completionModalTitle: 'Hoàn thành nhiệm vụ',
    completionNote: 'Ghi chú kết quả / Báo cáo hoàn thành',
    finalize: 'Xác nhận hoàn thành',
    modal: {
      createTitle: 'Tạo nhiệm vụ vận hành mới',
      title: 'Tiêu đề nhiệm vụ *',
      taskTitle: 'Tiêu đề nhiệm vụ *',
      description: 'Mô tả chi tiết',
      type: 'Loại nhiệm vụ',
      taskType: 'Loại nhiệm vụ',
      priority: 'Mức độ ưu tiên',
      assignee: 'Phân công cho',
      dueAt: 'Thời hạn hoàn thành *',
      dueDate: 'Thời hạn hoàn thành *',
      location: 'Cơ sở vật chất *',
      space: 'Không gian / Phòng gán',
      checklist: 'Danh sách công việc (Phân cách bằng dấu phẩy)',
    },
  },

  // Maintenance View
  maintenance: {
    title: 'Quản lý Sự cố & Bảo trì',
    subtitle: 'Báo cáo sự cố vận hành, hỏng hóc thiết bị và phân loại kỹ thuật',
    reportIssue: 'Báo cáo sự cố',
    markResolved: 'Đã khắc phục',
    searchPlaceholder: 'Tìm theo mô tả sự cố hoặc mã phiếu...',
    technician: 'Kỹ thuật viên:',
    resolution: 'Kết quả xử lý:',
    reportedOn: 'Báo cáo ngày',
    resolveModalTitle: 'Xác nhận khắc phục sự cố',
    resolutionSummary: 'Mô tả chi tiết cách khắc phục *',
    confirmResolve: 'Xác nhận đã khắc phục',
    modal: {
      createTitle: 'Báo cáo sự cố bảo trì mới',
      location: 'Cơ sở xảy ra sự cố *',
      severity: 'Mức độ nghiêm trọng *',
      space: 'Không gian (Nếu có)',
      asset: 'Thiết bị / Tài sản hỏng (Nếu có)',
      technician: 'Kỹ thuật viên phụ trách',
      description: 'Mô tả chi tiết sự cố *',
    },
  },

  // Assets View
  assets: {
    title: 'Sổ tài sản & Thiết bị',
    subtitle: 'Theo dõi chi tiết thiết bị, nội thất, đồ điện tử và máy móc',
    registerAsset: 'Đăng ký tài sản',
    addAsset: 'Thêm tài sản mới',
    searchPlaceholder: 'Tìm theo tên tài sản, mã thiết bị, danh mục...',
    value: 'Giá trị ban đầu:',
    category: 'Danh mục:',
    modal: {
      createTitle: 'Đăng ký tài sản mới',
      editTitle: 'Chỉnh sửa hồ sơ tài sản',
      name: 'Tên tài sản / thiết bị *',
      code: 'Mã định danh tài sản *',
      category: 'Danh mục thiết bị',
      condition: 'Tình trạng hiện tại',
      price: 'Giá trị mua (₫)',
      supplier: 'Nhà cung cấp / Thương hiệu',
      location: 'Cơ sở vật chất *',
      space: 'Phân bổ không gian',
    },
  },

  // People View
  people: {
    title: 'Danh bạ Nhân sự & Đội ngũ',
    subtitle: 'Quản lý đội ngũ vận hành, quyền hạn và cơ sở được phân công',
    directoryTitle: 'Danh bạ vận hành',
    directorySubtitle: 'Danh sách nhân sự thuộc phạm vi cơ sở được phân công',
    addMember: 'Thêm nhân sự mới',
    addPerson: 'Thêm nhân sự mới',
    searchPlaceholder: 'Tìm theo tên, email, số điện thoại...',
    assignedLocations: 'Cơ sở phụ trách',
    editProfile: 'Chỉnh sửa hồ sơ & vai trò',
    modal: {
      createTitle: 'Thêm nhân sự mới',
      editTitle: 'Cập nhật hồ sơ & Vai trò',
      name: 'Họ và tên *',
      fullName: 'Họ và tên *',
      email: 'Địa chỉ Email *',
      phone: 'Số điện thoại',
      status: 'Trạng thái nhân sự',
      roles: 'Vai trò vận hành (Có thể chọn nhiều)',
      locations: 'Cơ sở được phân công truy cập',
      assignedLocations: 'Cơ sở phụ trách *',
      availabilityNote: 'Ghi chú lịch làm việc / ca trực',
    },
  },

  // Activity View
  activity: {
    title: 'Nhật ký Hoạt động & Kiểm toán',
    subtitle: 'Lịch sử thay đổi trạng thái, cập nhật đặt chỗ và quy trình bảo trì',
    searchPlaceholder: 'Tìm kiếm nhật ký hoạt động...',
    actor: 'Thực hiện bởi:',
    location: 'Cơ sở:',
  },

  // Inventory View
  inventory: {
    title: 'Quản lý Vật tư tiêu hao',
    subtitle: 'Theo dõi tồn kho tiêu hao, định mức cảnh báo & biến động toàn hệ thống',
    subtitleAll: 'Theo dõi tồn kho tiêu hao, định mức cảnh báo & biến động toàn hệ thống',
    subtitleLocation: (name: string) => `Vật tư tiêu hao tại ${name}`,
    operationalTitle: 'Vật tư tiêu hao',
    operationalSubtitle: 'Tồn kho và lịch sử trong phạm vi cơ sở được phép',
    tabs: {
      items: 'Danh mục vật tư',
      categories: 'Nhóm phân loại',
      stockLocations: 'Vị trí kho lưu trữ',
      movements: 'Lịch sử biến động',
      alerts: 'Cảnh báo định mức',
      settings: 'Cài đặt cơ sở',
      stock: 'Tồn kho',
    },
    actions: {
      recordMovement: 'Biến động kho (Nhập/Xuất/Chuyển)',
      confirmMovement: 'Xác nhận giao dịch',
      recordConsumption: 'Ghi nhận sử dụng vật tư',
      addCategory: 'Thêm nhóm phân loại',
      addItem: 'Thêm vật tư mới',
      addStockLocation: 'Thêm kho/vị trí mới',
      configureParLevels: 'Cấu hình Định mức',
      saveSettings: 'Lưu cấu hình',
    },
    movementTypes: {
      all: 'Tất cả loại biến động',
      stock_in: '📥 Nhập kho',
      stock_out: '📤 Xuất kho',
      consumption: '🧹 Sử dụng buồng phòng / vận hành',
      transfer: '🔄 Chuyển kho nội bộ',
      adjustment_in: '📈 Điều chỉnh tăng',
      adjustment_out: '📉 Điều chỉnh giảm',
      damaged: '⚠️ Ghi nhận hư hỏng',
      lost: '🚨 Ghi nhận thất thoát',
      purchase: 'Nhập mua hàng',
      waste: 'Hao hụt / Hư hỏng',
      loss: 'Thất thoát',
      return_to_vendor: 'Trả lại nhà cung cấp',
      guest_charge: 'Khách sử dụng (Có phí)',
      audit_correction: 'Điều chỉnh kiểm kê',
    },
    levels: {
      out_of_stock: 'Hết hàng (Out of stock)',
      low: 'Sắp hết',
      reorder: 'Cần đặt thêm',
      optimal: 'Đạt chuẩn',
      overstock: 'Vượt định mức',
    },
    status: {
      active: 'Đang dùng',
      inactive: 'Ngưng dùng',
    },
    fields: {
      name: 'Tên vật tư',
      code: 'Mã vật tư',
      category: 'Nhóm vật tư',
      unit: 'Đơn vị tính',
      costPrice: 'Đơn giá ước tính',
      alertThreshold: 'Ngưỡng cảnh báo tối thiểu',
      currentStock: 'Tồn kho hiện tại',
      stockLocation: 'Điểm lưu kho',
      sourceLocation: 'Kho nguồn',
      destinationLocation: 'Kho đích',
      quantity: 'Số lượng',
      reason: 'Lý do / Diễn giải',
      note: 'Ghi chú bổ sung',
      description: 'Mô tả',
    },
    modals: {
      movementTitle: 'Ghi nhận Biến động kho',
      movementSubtitle: 'Số dư được kiểm tra và cập nhật cùng giao dịch kho.',
      newItemTitle: 'Đăng ký Vật tư Tiêu hao Mới',
      newCategoryTitle: 'Tạo Danh mục Vật tư Mới',
      newStockLocationTitle: 'Tạo Vị trí / Kho Lưu trữ Mới',
    },
    empty: {
      noItems: 'Không có vật tư nào trong hệ thống',
      noCategories: 'Chưa có nhóm phân loại nào',
      noStockLocations: 'Chưa có điểm lưu trữ nào',
      noMovements: 'Chưa có biến động kho nào được ghi nhận',
      noAlerts: 'Tất cả vật tư đều đạt mức tồn kho an toàn',
    },
  },

  // Shell & Navigation
  shell: {
    systemTitle: 'Hệ thống Quản lý Vận hành Cơ sở Vật chất Đa chi nhánh',
    organizationLabel: 'Tổ chức:',
    locationLabel: 'Cơ sở:',
    allLocations: 'Tất cả cơ sở',
    selectLocation: 'Chọn cơ sở...',
    logout: 'Đăng xuất',
    openMainMenu: 'Mở menu chính',
    closeMainMenu: 'Đóng menu chính',
    mainMenu: 'Menu chính',
    mainNav: 'Điều hướng chính',
    mobileNav: 'Điều hướng chính trên di động',
    mobileBottomNav: 'Điều hướng nhanh trên di động',
    moreMenu: 'Thêm',
    offlineBanner: 'Đang mất kết nối mạng — chỉ xem được dữ liệu đã tải. Kiểm tra Wi-Fi/4G trước khi lưu thay đổi.',
    fieldModeBadge: 'Chế độ nhân viên',
    receptionModeBadge: 'Ca lễ tân',
    operations: 'Vận hành',
    system: 'Hệ thống',
    sidebarLandmark: 'Thanh điều hướng bên trái',
    collapseSidebar: 'Thu gọn menu',
    expandSidebar: 'Mở rộng menu',
    navGroupOperations: 'Vận hành lưu trú',
    navGroupResources: 'Cơ sở & Kho tài sản',
    navGroupManagement: 'Quản trị & Tài chính',
    workspaceScope: 'Phạm vi làm việc',
    copyright: 'Location Operations Management',
  },

  // Common Filters
  filters: {
    all: 'Tất cả',
    allStatuses: 'Tất cả trạng thái',
    allPriorities: 'Tất cả mức độ ưu tiên',
    allSeverities: 'Tất cả mức độ',
    allCategories: 'Tất cả danh mục',
    allLocations: 'Tất cả cơ sở',
    allRoles: 'Tất cả vai trò',
    allAssignees: 'Tất cả người phụ trách',
    allPaymentStatuses: 'Tất cả trạng thái thanh toán',
    allBookingStatuses: 'Tất cả trạng thái đặt chỗ',
    allConditions: 'Tất cả tình trạng',
    unassigned: 'Chưa phân công',
    unavailableAssignee: 'Người phụ trách không còn khả dụng',
  },

  // Common Empty States
  empty: {
    noData: 'Không có dữ liệu phù hợp',
    noResults: 'Không tìm thấy kết quả nào',
    noDataDescription: 'Chưa có mục nào được tạo trong phạm vi hiện tại.',
    filteredDescription: 'Không có mục nào khớp với từ khóa hoặc bộ lọc đang chọn.',
    noLocations: 'Không tìm thấy cơ sở nào phù hợp',
    noSpaces: 'Không có không gian nào phù hợp',
    noBookings: 'Không tìm thấy đơn đặt chỗ nào',
    noTasks: 'Không có nhiệm vụ nào cần làm',
    noIssues: 'Không tìm thấy sự cố nào',
    noAssets: 'Không có tài sản nào trong danh mục',
    noPeople: 'Không tìm thấy nhân sự nào',
    noLogs: 'Không có nhật ký hoạt động nào',
    clearFilters: 'Xóa bộ lọc',
  },

  // Operational Dashboard / Today
  dashboard: {
    liveStatus: 'Trực tiếp (Thời gian thực)',
    liveConnected: 'Trực tiếp (Đã kết nối)',
    liveConnecting: 'Đang kết nối lại…',
    liveDisconnected: 'Mất kết nối thời gian thực',
    criticalAlertTitle: 'Cảnh báo vận hành cần xử lý ngay',
    overdueTasks: 'nhiệm vụ trễ hạn',
    criticalIssues: 'sự cố bảo trì nghiêm trọng',
    dirtySpaces: 'không gian chưa vệ sinh',
    handleOverdueTasks: 'Xử lý nhiệm vụ quá hạn',
    occupancyRate: 'Tỷ lệ lưu trú',
    totalSpaces: 'Tổng số phòng',
    recentArrivals: 'Nhận phòng gần đây',
    recentDepartures: 'Trả phòng gần đây',
    noArrivalsToday: 'Chưa có lượt nhận phòng hôm nay',
    noDeparturesToday: 'Chưa có lượt trả phòng hôm nay',
    noOpenTasks: 'Không có công việc cần làm',
    noOpenIssues: 'Không có sự cố bảo trì',
    viewAll: 'Xem tất cả',
    guestCount: 'khách',
    nightCount: 'đêm',
  },

  // Days of Week
  daysOfWeek: {
    short: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
    full: ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'],
  },

  // System Messages & Error Localization
  messages: {
    staleEditConflict: (entityName: string) => `${entityName} đã thay đổi trong lúc bạn chỉnh sửa. Dữ liệu mới nhất đã được giữ lại; hãy mở lại biểu mẫu trước khi lưu.`,
    unavailableRecord: (entityName: string) => `${entityName} không còn khả dụng. Dữ liệu hiện tại đã được giữ nguyên.`,
    permissionDenied: 'Bạn không có quyền thực hiện thao tác này.',
    networkError: 'Không thể kết nối với máy chủ. Vui lòng kiểm tra đường truyền.',
    saveSuccess: 'Lưu thay đổi thành công!',
    deleteSuccess: 'Xóa thành công!',
    operationFailed: 'Thao tác thất bại. Vui lòng thử lại.',
    syncErrorNotice: 'Không thể đồng bộ dữ liệu mới nhất lúc này. Dữ liệu đang hiển thị vẫn được giữ nguyên.',
    retryNow: 'Thử đồng bộ lại',
    bookingIntervalInvalid: 'Thời gian trả phòng phải sau thời gian nhận phòng.',
    stayTimesReversed: 'Giờ trả phòng phải sớm hơn hoặc bằng giờ nhận phòng, để hai khách ở liền nhau không bị trùng giờ.',
    bookingConflict: 'Không gian đã được đặt hoặc bị khóa bảo trì trong khoảng thời gian này.',
    bookingClosedLocked: 'Đơn đặt chỗ đã đóng nên không thể sửa thông tin hoặc số tiền.',
    bookingDiscountLimit: 'Giảm giá không được vượt quá tổng tiền tạm tính.',
    bookingDepositLimit: 'Tiền đặt cọc không được vượt quá tổng chi phí đơn.',
    refundExceedsPaid: 'Số tiền hoàn lại vượt quá số tiền thực thu hiện tại.',
    insufficientStock: 'Số lượng tồn kho tại điểm lưu trữ không đủ.',
    duplicateRecord: 'Dữ liệu (mã hoặc email) đã tồn tại trong hệ thống.',
    invalidInputData: 'Dữ liệu nhập không hợp lệ. Vui lòng kiểm tra lại.',
    locationInactive: 'Cơ sở đang ngưng hoạt động hoặc bảo trì nên chưa thể tạo đặt chỗ.',
    spaceUnavailable: 'Không gian đang tạm ngưng phục vụ hoặc bảo trì.',
    lastOwnerLocked: 'Không thể xóa hoặc ngưng hoạt động chủ sở hữu cuối cùng của tổ chức.',
    passwordChangeRequired: 'Tài khoản cần đổi mật khẩu tạm trước khi tiếp tục thao tác.',
    paymentAmountInvalid: 'Số tiền giao dịch phải lớn hơn 0.',
    maintenanceCostInvalid: 'Chi phí sửa chữa phải là số không âm hợp lệ.',
    assetPriceInvalid: 'Giá trị tài sản phải là số không âm hợp lệ.',
    voucherInvalid: 'Mã giảm giá không tồn tại hoặc đang ngưng áp dụng tại cơ sở này.',
    voucherExpired: 'Mã giảm giá chưa đến thời gian hiệu lực hoặc đã hết hạn.',
    voucherExhausted: 'Mã giảm giá đã hết lượt sử dụng.',
    voucherMinNights: 'Số đêm lưu trú chưa đạt mức tối thiểu của mã giảm giá.',
    voucherMinSubtotal: 'Tổng tiền tạm tính chưa đạt mức tối thiểu để áp dụng mã giảm giá.',
    voucherNotAllowedOnHoliday: 'Mã giảm giá này không áp dụng cho kỳ nghỉ / ngày lễ.',
    voucherNotStackable: 'Mã giảm giá không áp dụng cộng dồn với chương trình khuyến mãi.',
    voucherSpaceMismatch: 'Mã giảm giá không áp dụng cho phòng / không gian đã chọn.',
    voucherCodeInvalid: 'Mã voucher không hợp lệ (tối đa 40 ký tự, không chứa khoảng trắng).',
    includedGuestsInvalid: 'Số khách tiêu chuẩn phải từ 1 đến sức chứa tối đa của phòng.',
    guestCountExceedsCapacity: 'Tổng số khách vượt quá sức chứa của các phòng đã chọn.',
    mixedCurrencySpaces: 'Các phòng được chọn phải sử dụng cùng một loại tiền tệ.',
    spaceNotBookable: 'Một hoặc nhiều phòng đã chọn chưa mở đặt trực tuyến hoặc chưa cấu hình giá.',
    invalidDateRange: 'Khoảng ngày áp dụng không hợp lệ (ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc).',
    invalidWeekendDays: 'Danh sách ngày cuối tuần không hợp lệ.',
  },
  confirmActions: {
    cancelBookingTitle: 'Xác nhận hủy đơn đặt chỗ',
    cancelBookingMessage: (name: string, hasPaid: boolean) => hasPaid
      ? `Bạn chắc chắn muốn hủy đơn của "${name}"? Đơn này đã phát sinh thu tiền/cọc — sau khi hủy, cần tạo giao dịch Hoàn tiền tương ứng nếu hoàn trả cho khách.`
      : `Bạn chắc chắn muốn hủy đơn đặt chỗ của "${name}"? Thao tác này không thể hoàn tác.`,
    noShowTitle: 'Xác nhận khách không đến',
    noShowMessage: (name: string) => `Đánh dấu đơn của "${name}" là khách không đến? Phòng sẽ được giải phóng và đơn sẽ đóng lại.`,
    checkoutUnpaidTitle: 'Xác nhận trả phòng khi còn dư nợ',
    checkoutUnpaidMessage: (name: string, due: string) => `Đơn của "${name}" vẫn còn công nợ ${due}. Bạn vẫn muốn xác nhận trả phòng ngay?`,
    deactivateStaffTitle: 'Ngưng hoạt động tài khoản nhân sự',
    deactivateStaffMessage: (name: string) => `Tài khoản của "${name}" sẽ bị khóa đăng nhập và thu hồi quyền truy cập ngay lập tức. Bạn chắc chắn muốn lưu thay đổi?`,
    resetPasswordTitle: 'Xác nhận đặt lại mật khẩu tạm',
    resetPasswordMessage: (name: string) => `Hệ thống sẽ đổi mật khẩu của "${name}" sang mật khẩu tạm mới và buộc đăng nhập lại. Bạn chắc chắn muốn thực hiện?`,
    disposeAssetTitle: (status: string) => `Xác nhận cập nhật tài sản (${status})`,
    disposeAssetMessage: (name: string) => `Đánh dấu "${name}" là hư hỏng nặng/thất lạc/thanh lý có thể khóa chỉnh sửa tài chính về sau. Bạn chắc chắn muốn tiếp tục?`,
    writeOffStockTitle: 'Xác nhận xuất giảm / hao hụt kho',
    writeOffStockMessage: (qty: number, unit: string, item: string, typeLabel: string) => `Bạn sắp ghi nhận ${typeLabel} (${qty} ${unit}) cho "${item}". Số dư kho sẽ bị trừ ngay lập tức.`,
    cancelTaskTitle: 'Xác nhận hủy công việc',
    cancelTaskMessage: (title: string) => `Bạn chắc chắn muốn hủy công việc "${title}"? Thao tác này không thể hoàn tác.`,
  },
  activityActions: {
    BOOKING_CREATED: 'Tạo đặt chỗ',
    BOOKING_UPDATED: 'Cập nhật đặt chỗ',
    BOOKING_STATUS_CHANGED: 'Đổi trạng thái đặt chỗ',
    PAYMENT_RECORDED: 'Ghi nhận thanh toán',
    TASK_CREATED: 'Tạo công việc',
    TASK_UPDATED: 'Cập nhật công việc',
    TASK_COMPLETED: 'Hoàn thành công việc',
    ISSUE_REPORTED: 'Báo cáo sự cố',
    ISSUE_ASSIGNED: 'Phân công bảo trì',
    ISSUE_STATUS_CHANGED: 'Đổi trạng thái sự cố',
    ISSUE_COST_UPDATED: 'Cập nhật chi phí bảo trì',
    ASSET_CREATED: 'Đăng ký tài sản',
    ASSET_UPDATED: 'Cập nhật tài sản',
    PERSON_ADDED: 'Thêm nhân sự',
    PERSON_UPDATED: 'Cập nhật nhân sự',
    STAFF_ACCOUNT_PROVISIONED: 'Cấp tài khoản đăng nhập',
    STAFF_PASSWORD_RESET: 'Đặt lại mật khẩu nhân sự',
    STAFF_DEACTIVATED: 'Khóa tài khoản nhân sự',
    LOCATION_CREATED: 'Tạo cơ sở mới',
    LOCATION_UPDATED: 'Cập nhật cơ sở',
    LOCATION_BOOKING_SETTINGS_UPDATED: 'Cập nhật cấu hình đặt phòng & ngày cuối tuần',
    SPACE_CREATED: 'Tạo không gian mới',
    SPACE_UPDATED: 'Cập nhật không gian',
    SPACE_PRICING_UPDATED: 'Cập nhật bảng giá phòng',
    RATE_RULE_SAVED: 'Lưu quy tắc giá lễ / khuyến mãi',
    RATE_RULE_DELETED: 'Xóa quy tắc giá',
    VOUCHER_SAVED: 'Lưu mã giảm giá / voucher',
    VOUCHER_DELETED: 'Xóa mã giảm giá / voucher',
    INVENTORY_CATEGORY_CREATED: 'Tạo nhóm vật tư',
    INVENTORY_ITEM_CREATED: 'Tạo vật tư tiêu hao',
    INVENTORY_ITEM_UPDATED: 'Cập nhật vật tư',
    STOCK_LOCATION_CREATED: 'Tạo vị trí kho',
    STOCK_LOCATION_UPDATED: 'Cập nhật vị trí kho',
    INVENTORY_SETTING_UPDATED: 'Cập nhật định mức tồn kho',
    STOCK_MOVEMENT_STOCK_IN: 'Nhập kho',
    STOCK_MOVEMENT_STOCK_OUT: 'Xuất kho',
    STOCK_MOVEMENT_TRANSFER: 'Chuyển kho',
    STOCK_MOVEMENT_CONSUMPTION: 'Tiêu hao vận hành',
    STOCK_MOVEMENT_ADJUSTMENT_IN: 'Điều chỉnh tăng kho',
    STOCK_MOVEMENT_ADJUSTMENT_OUT: 'Điều chỉnh giảm kho',
    STOCK_MOVEMENT_DAMAGED: 'Ghi nhận hàng hỏng',
    STOCK_MOVEMENT_LOST: 'Ghi nhận thất thoát kho',
  } as Record<string, string>,

  // Operational home for staff without the booking workspace
  myWork: {
    title: 'Việc của tôi hôm nay',
    empty: 'Không có việc nào được giao cho bạn hôm nay.',
    overdue: 'Trễ hạn',
    due: (time: string) => `Hạn ${time}`,
    checklist: (done: number, total: number) => `${done}/${total} mục`,
    unassigned: (count: number) => `${count} việc hôm nay chưa có người nhận`,
    viewAll: 'Xem tất cả công việc',
    roomsTitle: 'Phòng cần dọn',
    roomsEmpty: 'Không có phòng nào cần dọn.',
    viewRooms: 'Xem bảng phòng',
    shortcuts: 'Lối tắt',
    subtitle: 'Việc cần làm hôm nay và lối tắt theo vai trò của bạn',
    locationSubtitle: (name: string) => `Việc cần làm hôm nay tại ${name}`,
    noShortcuts: 'Không có mục nào khác trong phạm vi quyền của bạn.',
    calendarHint: 'Lịch đặt phòng và bảo trì liên quan đến bạn',
    quickActions: 'Thao tác nhanh',
    reportIssueQuick: 'Báo sự cố nhanh',
    recordConsumptionQuick: 'Xuất vật tư',
    openTaskList: 'Mở bảng công việc',
    tapToWork: 'Chạm để làm việc',
    markCleanQuick: 'Đánh dấu đã dọn',
    markedCleanSuccess: (name: string) => `Đã đánh dấu ${name} sạch.`,
    openTurnoverTask: 'Mở phiếu dọn',
    myIssuesTitle: 'Sự cố được giao cho tôi',
    myIssuesEmpty: 'Không có sự cố bảo trì nào đang giao cho bạn.',
    viewAllIssues: 'Xem tất cả sự cố',
    checklistTitle: 'Danh sách kiểm tra',
    completionNotePlaceholder: 'Ghi chú kết quả công việc (tùy chọn)...',
    quickReportSubtitle: 'Ghi nhận nhanh sự cố tại hiện trường để đội kỹ thuật xử lý',
    reportSubmit: 'Gửi báo cáo sự cố',
    selectLocationLabel: 'Cơ sở',
    selectSpaceOptional: 'Không gian / Phòng (tùy chọn)',
    noSpaceSelected: 'Chung toàn cơ sở',
    severityLabel: 'Mức độ sự cố',
    descriptionLabel: 'Mô tả sự cố *',
    descriptionPlaceholder: 'Ví dụ: Máy lạnh phòng 201 chảy nước, bóng đèn hành lang hỏng...',
    taskCompletedSuccess: 'Đã hoàn thành công việc.',
    issueStartedSuccess: 'Đã bắt đầu xử lý sự cố.',
    issueResolvedSuccess: 'Đã cập nhật sự cố đã giải quyết.',
  },

  // Bounded history (see READ_DEFAULTS)
  history: {
    loadMore: 'Tải thêm',
    loading: 'Đang tải…',
    loadFailed: 'Không tải được dữ liệu cũ hơn. Vui lòng thử lại.',
    activityNote: (count: number) => `Đang hiển thị ${count} hoạt động gần nhất.`,
    stockMovementNote: (count: number) => `Đang hiển thị ${count} giao dịch kho gần nhất.`,
    bookingNote: (from: string, to: string) => `Đang hiển thị đặt phòng từ ${from} đến ${to} và mọi khách đang lưu trú.`,
    bookingOlder: 'Xem thêm 3 tháng trước',
    closedTaskNote: (days: number) => `Công việc đã hoàn thành hoặc đã hủy chỉ hiển thị trong ${days} ngày gần nhất; lịch sử cũ hơn xem tại Nhật ký hoạt động.`,
  },

  // Crash recovery (ErrorBoundary)
  errors: {
    viewTitle: 'Màn hình này đang gặp lỗi',
    viewBody: 'Dữ liệu đã lưu không bị ảnh hưởng. Bạn có thể thử mở lại màn hình, chuyển sang mục khác trên menu, hoặc tải lại trang.',
    appTitle: 'Ứng dụng gặp lỗi',
    appBody: 'Dữ liệu đã lưu không bị ảnh hưởng. Vui lòng tải lại trang. Nếu lỗi lặp lại, hãy báo cho quản lý kèm thời điểm xảy ra.',
    retry: 'Thử lại',
    reload: 'Tải lại trang',
  },

  notifications: {
    openSettings: 'Cài đặt thông báo',
    drawerButton: 'Cài đặt thông báo',
    modalTitle: 'Thông báo (Web Push & Telegram)',
    modalSubtitle: 'Nhận thông báo công việc trên điện thoại và nhóm Telegram nội bộ',
    loadingStatus: 'Đang tải cấu hình thông báo…',
    demoHarnessNotice:
      'Đang ở chế độ xem thử UI (chưa kết nối Supabase). Khi chạy bản thật, bạn có thể bật Web Push trên thiết bị và kết nối Bot Telegram tại đây.',
    deviceSectionTitle: '1. Thông báo Web Push trên thiết bị này',
    deviceSectionHint: 'Bấm cho phép thông báo để nhận nhắc việc trực tiếp trên màn hình khóa.',
    deviceSupported: 'Trình duyệt hỗ trợ Web Push',
    deviceUnsupported: 'Trình duyệt hiện tại chưa hỗ trợ Web Push hoặc chưa đăng ký Service Worker.',
    iosStandaloneHint:
      'Trên iPhone/iPad: mở bằng Safari → Chia sẻ → "Thêm vào Màn hình chính", sau đó mở app từ icon ngoài màn hình chính để bật thông báo.',
    permissionDeniedHint:
      'Bạn đã chặn quyền thông báo cho trang này. Hãy mở Cài đặt trình duyệt hoặc Cài đặt iOS → Thông báo để cho phép lại.',
    serverPushMissing: 'Máy chủ chưa cấu hình VAPID key (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).',
    deviceActiveBadge: 'Đã bật trên máy này',
    deviceInactiveBadge: 'Chưa bật trên máy này',
    enableDevice: 'Bật thông báo trên máy này',
    disableDevice: 'Tắt thông báo trên máy này',
    testPush: 'Gửi thử thông báo',
    pushEnabledSuccess: 'Đã bật thông báo Web Push cho thiết bị này.',
    pushDisabledSuccess: 'Đã tắt thông báo Web Push cho thiết bị này.',
    pushTestSuccess: 'Đã gửi thông báo thử tới thiết bị này.',
    telegramSectionTitle: '2. Nhóm Telegram theo từng cơ sở (Quản lý / Quản trị)',
    telegramSectionHint:
      'Dùng 1 Bot Telegram chung và thêm vào nhóm riêng của từng cơ sở — tin của cơ sở nào chỉ gửi đúng vào nhóm của cơ sở đó.',
    telegramBotReady: 'Bot Telegram đã sẵn sàng',
    telegramBotNotConfigured: 'Chưa cấu hình TELEGRAM_BOT_TOKEN trên Supabase Edge Functions.',
    scopeLabel: 'Cơ sở áp dụng',
    scopeOrgDefaultOption: 'Mặc định dự phòng toàn tổ chức (chỉ dùng cho cơ sở chưa gắn nhóm riêng)',
    scopeLocationHint: 'Chỉ sự kiện phát sinh tại cơ sở này mới gửi vào nhóm Telegram này.',
    scopeOrgDefaultHint: 'Chỉ dùng dự phòng cho cơ sở chưa có cấu hình riêng. Nên giữ tắt nếu mỗi cơ sở hoạt động độc lập.',
    scopeConfiguredBadge: 'Đã cấu hình riêng',
    scopeUnconfiguredBadge: 'Chưa gắn nhóm riêng',
    enableTelegramLabel: 'Bật gửi thông báo qua nhóm Telegram',
    enableWebPushOrgLabel: 'Cho phép nhân viên nhận Web Push (khi máy chủ có VAPID key)',
    chatIdLabel: 'Telegram Chat ID (nhóm hoặc người nhận)',
    chatIdPlaceholder: 'Ví dụ: -1001234567890',
    chatIdHint:
      'ID nhóm Telegram thường bắt đầu bằng dấu trừ (-100...). Xem hướng dẫn tạo Bot & lấy Chat ID trong docs/NOTIFICATIONS_SETUP.md.',
    threadIdLabel: 'Topic / Thread ID (tùy chọn cho nhóm có chủ đề)',
    threadIdPlaceholder: 'Ví dụ: 12',
    eventsTitle: 'Sự kiện kích hoạt thông báo',
    eventPublicBooking: 'Khách đặt phòng mới từ website / CMS',
    eventCheckoutTurnover: 'Khách trả phòng (Check-out) cần buồng phòng dọn',
    eventTaskAssigned: 'Giao công việc mới hoặc đổi người phụ trách',
    eventMaintenanceReported: 'Báo cáo sự cố bảo trì mới',
    eventMaintenanceAssigned: 'Phân công kỹ thuật viên xử lý sự cố',
    testTelegram: 'Gửi tin thử Telegram',
    saveConfig: 'Lưu cấu hình',
    channelSavedSuccess: 'Đã lưu cấu hình thông báo.',
    telegramTestSuccess: 'Đã gửi tin nhắn thử tới nhóm Telegram.',
    errors: {
      notifications_not_authenticated: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      notifications_password_change_required: 'Bạn cần đổi mật khẩu tạm trước khi cấu hình thông báo.',
      notifications_not_authorized: 'Bạn không có quyền thực hiện thao tác cấu hình thông báo này.',
      notifications_invalid_subscription: 'Đăng ký Web Push của trình duyệt không hợp lệ hoặc endpoint không được hỗ trợ.',
      notifications_no_active_subscription: 'Thiết bị này chưa bật đăng ký Web Push.',
      notifications_web_push_not_configured: 'Máy chủ chưa cấu hình VAPID key cho Web Push.',
      notifications_push_delivery_failed: 'Không thể gửi thông báo thử tới trình duyệt. Hãy thử tắt và bật lại.',
      notifications_telegram_not_configured: 'Máy chủ chưa cấu hình TELEGRAM_BOT_TOKEN.',
      notifications_telegram_chat_id_required: 'Vui lòng nhập Telegram Chat ID trước khi bật hoặc gửi tin thử.',
      notifications_invalid_telegram_chat_id: 'Telegram Chat ID không hợp lệ (chỉ gồm số, có thể bắt đầu bằng dấu -).',
      notifications_invalid_telegram_thread_id: 'Topic / Thread ID phải là số nguyên dương.',
      notifications_telegram_delivery_failed:
        'Telegram từ chối gửi tin. Kiểm tra lại Bot Token, Chat ID và quyền gửi tin của Bot trong nhóm.',
      notifications_rate_limited: 'Bạn thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.',
      notifications_location_not_found: 'Không tìm thấy cơ sở trong tổ chức hiện tại.',
      fallback: 'Không thể thực hiện thao tác thông báo. Vui lòng thử lại.',
    } as Record<string, string>,
  },

  /** Per-screen text moved out of components (see vi.screens.ts). */
  screens,
};

export type TranslationKeys = typeof vi;

/**
 * Utility to format currency safely across supported ISO currency codes
 */
export function formatCurrency(amount: number, currency: string = 'VND'): string {
  const normalized = (currency || 'VND').trim().toUpperCase();
  if (!Number.isFinite(amount)) return `0 ${normalized === 'VND' ? '₫' : normalized}`;
  if (normalized === 'VND') {
    return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
  }
  try {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: normalized }).format(amount);
  } catch {
    return `${amount.toLocaleString('vi-VN')} ${normalized}`;
  }
}

/**
 * Utility to format date in Vietnamese standard (dd/MM/yyyy)
 */
export function formatDate(dateStringOrObject: string | Date): string {
  if (!dateStringOrObject) return '';
  const d = new Date(dateStringOrObject);
  if (isNaN(d.getTime())) return String(dateStringOrObject);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Utility to format datetime in Vietnamese standard (HH:mm dd/MM/yyyy)
 */
export function formatDateTime(dateStringOrObject: string | Date): string {
  if (!dateStringOrObject) return '';
  const d = new Date(dateStringOrObject);
  if (isNaN(d.getTime())) return String(dateStringOrObject);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${hours}:${minutes} ${day}/${month}/${year}`;
}

/**
 * Utility to get localized status text for any system identifier
 */
export function getLocalizedStatus(key: string): string {
  if (!key) return '';
  const normalizedKey = key.toLowerCase();
  if (normalizedKey in vi.statuses) {
    return vi.statuses[normalizedKey as keyof typeof vi.statuses];
  }
  if (normalizedKey in vi.roles) {
    return vi.roles[normalizedKey as keyof typeof vi.roles];
  }
  if (normalizedKey in vi.spaceTypes) {
    return vi.spaceTypes[normalizedKey as keyof typeof vi.spaceTypes];
  }
  if (normalizedKey in vi.taskTypes) {
    return vi.taskTypes[normalizedKey as keyof typeof vi.taskTypes];
  }
  return key.replace(/_/g, ' ');
}

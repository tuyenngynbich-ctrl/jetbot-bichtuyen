import { TAG36H11_STANDARD_MATRICES } from './tag36h11Standard';

export const SCENE_SCALE = 10; // 1 meter = 10 scene units (10 cm = 1 unit)

export const CAMERA_WIDTH = 640;
export const CAMERA_HEIGHT = 480;
export const TAG_FAMILY = 'tag36h11';
export const TAG_SIZE_M = 0.15; // 15 cm physical printed tag

// Measured camera calibration from Tiet_26_27_camera_calibration notebook output
export const REAL_CALIBRATION = {
  fx: 308.66561857,
  fy: 306.44246313,
  cx: 332.61782885,
  cy: 240.54560906,
  dist_coeffs: [-0.35650958, 0.16395829, 0.00002714, -0.00001593, -0.02595018],
  rms_error: 0.2826,
};

export interface AprilTagWaypoint {
  tag_id: number;
  role: string;
  position: string;
  direction: 'left' | 'right';
  desired_z_m: number;
  forward_speed: number;
  turn_speed_scan: number;
  approach_turn: number;
  center_margin: number;
  stop_tolerance: number;
  scan_timeout: number;
  approach_timeout: number;
  pause_after: number;
  // Physical world coordinates in meters (center of maze is 0, 0)
  worldX: number;
  worldZ: number;
  // Inward facing angle (radians) — direction the front face of the tag points
  facingYaw: number;
}

// Maze dimensions in meters: 3.0m x 3.0m spacious robotics lab arena
export const MAZE_HALF_SIZE_M = 1.50;

// Exact parameters from APRILTAG_TABLE in apriltag_jetbot.py
// Layout from Tiet_31_32_33_34:
//   TAG 0 (trên giữa / North) -> TAG 1 (phải / East) -> TAG 2 (dưới giữa / South) -> TAG 3 (trái / West - ĐÍCH)
export const DEFAULT_WAYPOINTS: AprilTagWaypoint[] = [
  {
    tag_id: 0,
    role: 'Waypoint 1 — bắt đầu',
    position: 'Trên giữa',
    direction: 'left',
    desired_z_m: 0.40,
    forward_speed: 0.20,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.10,
    stop_tolerance: 0.05,
    scan_timeout: 30.0,
    approach_timeout: 30.0,
    pause_after: 0.8,
    worldX: 0.0,
    worldZ: -MAZE_HALF_SIZE_M + 0.025,
    facingYaw: 0, // faces +Z into arena
  },
  {
    tag_id: 1,
    role: 'Waypoint 2',
    position: 'Phải',
    direction: 'right',
    desired_z_m: 0.40,
    forward_speed: 0.20,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.10,
    stop_tolerance: 0.05,
    scan_timeout: 30.0,
    approach_timeout: 30.0,
    pause_after: 0.8,
    worldX: MAZE_HALF_SIZE_M - 0.025,
    worldZ: 0.0,
    facingYaw: -Math.PI / 2, // faces -X into arena
  },
  {
    tag_id: 2,
    role: 'Waypoint 3',
    position: 'Dưới giữa',
    direction: 'left',
    desired_z_m: 0.40,
    forward_speed: 0.20,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.10,
    stop_tolerance: 0.05,
    scan_timeout: 30.0,
    approach_timeout: 30.0,
    pause_after: 0.8,
    worldX: 0.0,
    worldZ: MAZE_HALF_SIZE_M - 0.025,
    facingYaw: Math.PI, // faces -Z into arena
  },
  {
    tag_id: 3,
    role: 'Waypoint 4 — ĐÍCH',
    position: 'Trái',
    direction: 'left',
    desired_z_m: 0.30,
    forward_speed: 0.15,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.08,
    stop_tolerance: 0.04,
    scan_timeout: 30.0,
    approach_timeout: 30.0,
    pause_after: 0.0,
    worldX: -MAZE_HALF_SIZE_M + 0.025,
    worldZ: 0.0,
    facingYaw: Math.PI / 2, // faces +X into arena
  },
];

// Official AprilRobotics tag36h11 6x6 inner data matrices (1 = black, 0 = white)
// with 1-module black outer border (8x8) and 1-module white quiet zone (10x10).
export const TAG36H11_MATRICES: Record<number, number[][]> = TAG36H11_STANDARD_MATRICES;

export interface HardwarePartSpec {
  id: string;
  name: string;
  category: string;
  summary: string;
  specs: string[];
}

export const HARDWARE_PARTS: Record<string, HardwarePartSpec> = {
  chassis: {
    id: 'chassis',
    name: 'Khung nhôm Anodized xanh lá',
    category: 'Kết cấu chính',
    summary: 'Đế tròn đường kính ~19 cm cắt rãnh hai bên cho bánh chủ động, chịu lực và tản nhiệt tốt.',
    specs: ['Vật liệu: Nhôm CNC anode xanh lá', '2 rãnh hốc bánh trái/phải', 'Bắt 4 trụ đồng cho tầng mạch dưới'],
  },
  wheels: {
    id: 'wheels',
    name: 'Bánh xe chủ động mâm xanh 10 chấu',
    category: 'Hệ truyền động',
    summary: 'Lốp cao su gai địa hình độ bám cao, mâm hợp kim xanh metallic 10 chấu nối trực tiếp trục motor.',
    specs: ['Đường kính: ~66 mm', 'Bản rộng: ~26 mm', 'Khớp nối lục giác đồng thau'],
  },
  motors: {
    id: 'motors',
    name: 'Cặp động cơ DC giảm tốc có Encoder',
    category: 'Hệ truyền động',
    summary: 'Hai motor vỏ thép xi bạc gắn dưới gầm, cấp phản hồi tốc độ qua cáp JST 6 chân luồn lên mạch mở rộng.',
    specs: ['Điện áp: 12V DC giảm tốc kim loại', 'Bố trí đồng trục vi sai (Differential Drive)', 'Gá bằng bát nhôm chữ L xanh lá'],
  },
  casters: {
    id: 'casters',
    name: 'Cặp bánh đa hướng (Caster) trước & sau',
    category: 'Cân bằng',
    summary: 'Hai bánh phụ xoay tự do 360° bố trí trước/sau giúp robot xoay tại chỗ mượt mà khi quét AprilTag.',
    specs: ['Càng thép dập mạ chrome', 'Bánh cao su xám chịu mài mòn', 'Cân bằng 4 điểm tiếp xúc mặt sàn'],
  },
  camera: {
    id: 'camera',
    name: 'Camera CSI IMX219 & Giá đỡ xanh',
    category: 'Thị giác máy tính',
    summary: 'Cảm biến Sony IMX219 góc rộng trên ngàm nhôm nghiêng có ốc vặn tay, kết nối cáp FFC trắng vào CAM0.',
    specs: ['Độ phân giải: 640 × 480 (calibration 10 fps)', 'fx=308.7, fy=306.4, RMS=0.2826 px', 'Nhận diện họ AprilTag tag36h11'],
  },
  expansion: {
    id: 'expansion',
    name: 'Bo mở rộng Waveshare JetBot & Pin 18650',
    category: 'Nguồn & Điều khiển',
    summary: 'Mạch điều khiển động cơ, sạc 12.6V, công tắc ON/OFF, công tắc A1 PWR, nút BOOT/RESET và màn hình OLED.',
    specs: ['Khối pin 18650 (cell xanh dương) dưới gầm', 'Màn hình OLED 0.91" hiển thị trạng thái', 'Chiết áp chỉnh bên hông & header 40 chân'],
  },
  jetson: {
    id: 'jetson',
    name: 'NVIDIA Jetson Nano 4GB + Tản nhiệt quạt',
    category: 'Máy tính nhúng',
    summary: 'Bộ não xử lý OpenCV, giải bài toán solvePnP ước lượng pose AprilTag và điều khiển vòng lặp tự hành.',
    specs: ['Tản nhiệt nhôm đen có cánh + quạt 40mm', '2× USB 3.0 xanh, Ethernet, HDMI/DP', 'Cầu nối USB adapter Waveshare'],
  },
  antennas: {
    id: 'antennas',
    name: 'Cặp ăng-ten WiFi băng tần kép',
    category: 'Kết nối không dây',
    summary: 'Hai ăng-ten SMA bắt góc sau khung nhôm, nối dây đồng trục mảnh vào module WiFi để điều khiển từ xa.',
    specs: ['Đầu nối SMA đồng thau bắt mặt đáy', 'Kết nối JupyterLab & SSH qua WiFi', 'Góc gập linh hoạt sau lưng Jetson'],
  },
  lidar: {
    id: 'lidar',
    name: 'Cảm biến quét laser RPLIDAR A1 (tháo lắp)',
    category: 'Cảm biến 2D',
    summary: 'Module quét 360° gắn tầng trên bằng 4 trụ đen, truyền động bằng dây curoa và motor DC nhỏ phía sau.',
    specs: ['Vòng quét laser 360° (cửa sổ quang học)', 'Cơ cấu puly & dây đai O-ring cao su', 'Cấp nguồn qua công tắc A1 PWR'],
  },
};

export interface CurriculumStage {
  id: string;
  lesson: string;
  title: string;
  detail: string;
  codeRef: string;
}

export const CURRICULUM_STAGES: CurriculumStage[] = [
  {
    id: 'stage1',
    lesson: 'Tiết 25',
    title: 'Cấu hình & Test Camera',
    detail: 'Khởi động camera CSI IMX219 640×480, kiểm tra live feed và giải phóng camera an toàn.',
    codeRef: 'setup_camera()',
  },
  {
    id: 'stage2',
    lesson: 'Tiết 26–27',
    title: 'Hiệu chỉnh Camera',
    detail: 'Chụp 10–15 frame bảng ô cờ (10×7) để tạo camera_calibration.json (RMS 0.2826 px).',
    codeRef: 'CameraCalibrator()',
  },
  {
    id: 'stage3',
    lesson: 'Tiết 28',
    title: 'Nhận diện AprilTag',
    detail: 'Khử méo ảnh, dò tag36h11 (cạnh 0.15 m), vẽ khung xanh, tâm đỏ và tính khoảng cách solvePnP.',
    codeRef: 'AprilTagPerception',
  },
  {
    id: 'stage4',
    lesson: 'Tiết 29–30',
    title: 'Điều hướng đơn mục tiêu',
    detail: 'Chia sẻ TagState duy nhất giữa perception và Navigator với scan_for_tag() và approach_tag().',
    codeRef: 'Navigator.go_to_tag(1)',
  },
  {
    id: 'stage5',
    lesson: 'Tiết 31–34',
    title: 'Thử thách mê cung AprilTag',
    detail: 'Tự động đi qua TAG 0 → TAG 1 → TAG 2 → TAG 3 theo bảng APRILTAG_TABLE và ghi nhận kết quả.',
    codeRef: 'MazeRunner.run_maze()',
  },
];

export interface MazeRunRecord {
  lan: number;
  thoi_gian: number;
  hoan_thanh: boolean;
  dung_o_tag: number | null;
  ghi_chu: string;
}

export const DEFAULT_RUN_HISTORY: MazeRunRecord[] = [
  {
    lan: 1,
    thoi_gian: 63.19,
    hoan_thanh: true,
    dung_o_tag: null,
    ghi_chu: 'Log thực tế Tiết 31–34 (T0: 1.3s · T1: 21.8s · T2: 22.3s · T3: 15.3s)',
  },
];

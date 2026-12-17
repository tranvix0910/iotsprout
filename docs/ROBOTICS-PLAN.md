# Kế hoạch: robot, xe tự lái và drone mô phỏng 3D

Bản nháp ngày 2026-12-18, để chủ dự án duyệt. Khi duyệt xong, các task ở mục 8 sẽ được chuyển vào
`docs/TASKS.md` thành **Phase 15: Robotics và 3D** (milestone M6), mỗi task một issue.

## 1. Mục tiêu

Người học làm trọn một vòng trên trình duyệt:

1. **Thiết kế** robot trong không gian 3D từ linh kiện cơ khí (khung, bánh, khớp, motor, cánh quạt,
   thân tàu, pin, giá gắn cảm biến). Trang tự tính khối lượng, trọng tâm, lực đẩy/khối lượng, thời gian
   chạy hoặc bay ước tính.
2. **Đi dây** trên canvas mạch đang có (Uno, Nano, Mega, Pico, ESP32 + driver, servo, cảm biến).
3. **Viết code** Arduino; firmware thật chạy trong trình mô phỏng như các bài hiện nay.
4. **Chạy trong sa bàn 3D có vật lý.** Motor, servo và ESC nhận tín hiệu từ firmware; cảm biến đọc
   giá trị từ sa bàn.
5. **Được chấm bài tự động** theo kết quả trong sa bàn, ví dụ "tới đích trong 30 s mà không va chạm".

Mọi loại robot dùng chung một lõi: `packages/world` (vật lý), `packages/robot` (thiết kế) và
`features/robot` (giao diện 3D). Mỗi loại robot chỉ thêm linh kiện, mô hình lực riêng, sa bàn mẫu và bài học.

## 2. Hiện trạng dùng lại được (đã đọc code trên `main`)

- `packages/sim-core`: firmware chạy trong Web Worker (`runtime/worker.ts`, `SimulationHost.ts`),
  thời gian tính theo chu kỳ 16 MHz (`CLOCK_HZ`), model thiết bị gắn qua giao diện `ModelRunner`.
- Model có sẵn dùng cho robot: `Hcsr04`, `Mpu6050`, `Bmp280`, `Gps`, `L293d` (đã tích phân tốc độ motor
  theo duty PWM), `A4988`, `Stepper`, `RotaryEncoder`, `Hx711`, `Ir` (remote), `Pir`, `FlameSensor`,
  `Ws2812`. Đợt boards/modules đang chạy thêm module dò line, motor DC, L298N, 28BYJ-48 + ULN2003.
- `packages/grader`: luật chấm theo pin và trạng thái linh kiện, chạy headless trong `grade.worker.ts`.
- `@iotsprout/mqtt` và `services/mqtt` (Phase 11): dùng cho bài nhiều robot và trạm điều khiển mặt đất.
- `services/esp32-sim`: ESP32 chạy bằng QEMU ở server. **Giới hạn:** shim GPIO không thấy I2C/SPI, và
  QEMU không khóa theo thời gian thực. Vì vậy robot cần vòng điều khiển nhanh chạy trước trên Uno,
  Nano, Mega hoặc Pico. Các board này chạy ngay trong worker nên có thể chạy **lockstep** với vật lý:
  CPU chạy 1 ms, vật lý bước 1 ms, cảm biến cập nhật, rồi lặp lại.

## 3. Danh mục robot, drone và xe tự lái

Cột "Đợt" khớp với mục 9. Ký hiệu cột Board: U = Uno/Nano, M = Mega, P = Pico, E = ESP32 (cần T15.30).

### 3.1 Xe và robot đi bằng bánh

| #   | Loại                                             | Cơ cấu                                   | Mô phỏng 3D                                                                     | Board | Đợt |
| --- | ------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------- | ----- | --- |
| W1  | Xe 2 bánh vi sai (2WD)                           | 2 motor TT + bánh tự lựa, L298N          | 2 khớp quay có motor, ma sát lăn, bánh tự lựa là khớp cầu                       | U     | B   |
| W2  | Xe 4 bánh vi sai (4WD)                           | 4 motor, rẽ bằng trượt bánh              | 4 khớp quay, ma sát ngang của lốp quyết định độ trượt                           | U     | B   |
| W3  | Xe lái kiểu ô tô (Ackermann)                     | 1 servo bẻ lái + 1 motor kéo qua vi sai  | khớp lái quay theo góc servo, hình học Ackermann, giảm xóc lò xo                | U     | B   |
| W4  | Xe đua tỉ lệ 1/10 (kiểu F1TENTH)                 | Ackermann + ESC brushless                | như W3, thêm ESC, mô hình lốp có trượt (Pacejka rút gọn)                        | U, E  | D   |
| W5  | Xe bánh Mecanum                                  | 4 bánh con lăn 45°, đi ngang được        | bánh là hình trụ; lực ma sát tách theo hướng con lăn (lực tự tính)              | M     | C   |
| W6  | Xe bánh omni 3 bánh (kiwi)                       | 3 bánh omni lệch nhau 120°               | như W5, con lăn 90°                                                             | U     | C   |
| W7  | Xe xích (tank)                                   | 2 motor, 2 dải xích                      | mỗi bên 5–7 bánh ẩn chịu lực; xích vẽ bằng texture chạy theo tốc độ             | U     | C   |
| W8  | Xe 6 bánh rocker-bogie (kiểu xe tự hành sao Hỏa) | 6 motor + 4 servo lái                    | khớp rocker và bogie tự do, địa hình đá gồ ghề                                  | M     | E   |
| W9  | Robot 2 bánh tự cân bằng                         | 2 motor + MPU6050 + encoder              | con lắc ngược: thân cao, trọng tâm trên trục bánh                               | U     | C   |
| W10 | Ballbot                                          | 3 bánh omni đẩy quả bóng                 | quả bóng là vật thể riêng, bánh omni tiếp xúc trên bóng                         | M     | E   |
| W11 | Xe kéo rơ-moóc                                   | Ackermann + toa kéo                      | khớp cầu nối toa, bài lùi xe có toa                                             | U     | E   |
| W12 | Robot hút bụi                                    | 2WD tròn + bumper + cảm biến chống rơi   | bumper là cảm biến va chạm, chống rơi là raycast xuống sàn, bản đồ vùng đã quét | U     | C   |
| W13 | Xe tuần tra kho (AGV)                            | 2WD hoặc Mecanum + RFID/mã vạch trên sàn | thẻ RC522 đặt trên sàn, đọc khi xe đi qua                                       | U, M  | D   |
| W14 | Robot sumo / thi đấu                             | 2WD nặng, cảm biến line ở viền           | sàn tròn, 2 robot đẩy nhau, robot đối thủ do AI dựng sẵn                        | U     | D   |
| W15 | Xe đạp / xe máy tự cân bằng                      | 1 servo lái + motor + MPU6050            | cân bằng bằng cách bẻ lái, mô hình xe 2 bánh dọc                                | U     | E   |

### 3.2 Kiểu tự lái (áp dụng cho các xe ở 3.1)

| #   | Kiểu                             | Cảm biến                             | Thuật toán dạy                                   | Mô phỏng 3D                                    | Đợt     |
| --- | -------------------------------- | ------------------------------------ | ------------------------------------------------ | ---------------------------------------------- | ------- |
| A1  | Dò line                          | 2–5 mắt hồng ngoại, mảng 8 mắt QTR   | so sánh trái/phải, PID                           | lấy mẫu màu sàn dưới từng mắt từ bản đồ line   | B       |
| A2  | Tránh vật cản                    | HC-SR04, có thể gắn servo để quét    | dừng, quay đầu, chọn hướng trống                 | raycast trong nón 15°                          | B       |
| A3  | Bám tường                        | 1–2 HC-SR04 hoặc VL53L0X bên hông    | PID giữ khoảng cách                              | raycast ngang                                  | B       |
| A4  | Giải mê cung (Micromouse)        | 3–5 cảm biến khoảng cách + encoder   | luật bàn tay trái, flood fill                    | mê cung 16×16 ô sinh ngẫu nhiên có seed        | C       |
| A5  | Odometry, đi tới tọa độ          | encoder + MPU6050                    | tính vị trí từ quãng đường và góc quay           | so với vị trí thật để chấm sai số              | C       |
| A6  | Bám theo vật / người             | HC-SR04 hoặc cảm biến hồng ngoại     | giữ khoảng cách và hướng                         | vật mục tiêu di chuyển theo kịch bản           | C       |
| A7  | Theo GPS waypoint                | GPS + la bàn QMC5883L                | tính hướng và khoảng cách tới điểm kế tiếp       | sa bàn ngoài trời lớn, có tọa độ địa lý        | D       |
| A8  | Lidar 2D, dựng bản đồ, tìm đường | lidar quét 360° (UART)               | lưới chiếm chỗ, A*, SLAM đơn giản                | 360 tia raycast mỗi vòng quay                  | E       |
| A9  | Bám làn bằng camera              | camera ảo                            | ngưỡng ảnh, tìm vạch làn                         | render ảnh nhỏ từ camera gắn trên xe (mục 5.5) | E       |
| A10 | Đọc biển báo, đèn giao thông     | camera ảo hoặc cảm biến màu TCS34725 | nhận màu, dừng khi đèn đỏ                        | biển báo và đèn tín hiệu có kịch bản           | D       |
| A11 | Đỗ xe tự động                    | HC-SR04 bên hông và phía sau         | tìm khoảng trống, lùi theo quỹ đạo               | bãi đỗ có xe đậu sẵn                           | D       |
| A12 | Học theo người lái (end-to-end)  | camera ảo                            | ghi dữ liệu lái tay, mô hình chạy ngoài firmware | ghi ảnh + góc lái, chạy mô hình qua MQTT       | Backlog |
| A13 | Đoàn xe và giao lộ               | các cảm biến trên + MQTT             | chạy theo đoàn, nhường đường                     | nhiều robot trong một sa bàn (T15.27)          | E       |

### 3.3 Robot có chân

| #   | Loại                           | Cơ cấu                       | Mô phỏng 3D                                          | Board       | Đợt |
| --- | ------------------------------ | ---------------------------- | ---------------------------------------------------- | ----------- | --- |
| L1  | Biped nhỏ (kiểu Otto)          | 4 servo SG90                 | chuỗi khớp có motor vị trí, bàn chân phẳng có ma sát | U           | C   |
| L2  | Biped 6–10 bậc                 | 6–10 servo qua PCA9685       | multibody joint, cân bằng tĩnh theo trọng tâm        | U, M        | E   |
| L3  | Quadruped 8 servo              | 4 chân × 2 khớp              | multibody, dáng đi trot/crawl                        | U + PCA9685 | D   |
| L4  | Quadruped 12 servo (robot chó) | 4 chân × 3 khớp + MPU6050    | như L3, động học nghịch 3 khớp                       | M + PCA9685 | E   |
| L5  | Hexapod 12 / 18 servo          | 6 chân × 2–3 khớp            | dáng đi 3 chân luân phiên, đi trên dốc               | M + PCA9685 | E   |
| L6  | Robot nhện kiểu Theo Jansen    | 1–2 motor + cơ cấu thanh nối | chuỗi khép kín bằng impulse joint                    | U           | E   |

### 3.4 Cánh tay và robot cố định

| #   | Loại                                   | Cơ cấu                                | Mô phỏng 3D                                            | Board | Đợt     |
| --- | -------------------------------------- | ------------------------------------- | ------------------------------------------------------ | ----- | ------- |
| R1  | Pan-tilt                               | 2 servo, gắn cảm biến hoặc laser      | 2 khớp quay; tia laser vẽ chấm lên tường               | U     | B       |
| R2  | Cánh tay 2–3 bậc                       | 2–3 servo                             | multibody, động học thuận/nghịch                       | U     | C       |
| R3  | Cánh tay 4–6 bậc có kẹp                | 4–6 servo, kẹp servo                  | kẹp gắp vật nhờ ma sát tiếp xúc, vật có khối lượng     | U, M  | C       |
| R4  | SCARA                                  | 2 khớp quay + trục đứng stepper       | khớp quay + khớp tịnh tiến                             | U     | D       |
| R5  | Máy vẽ XY / plotter                    | 2 stepper A4988 + servo nâng bút      | 2 khớp tịnh tiến, nét bút vẽ lên texture giấy          | U     | B       |
| R6  | Máy CNC / máy khắc laser mini          | 3 stepper, chạy G-code                | như R5 + trục Z, vết cắt hiện trên phôi                | U     | D       |
| R7  | Máy in 3D (mô phỏng di chuyển đầu in)  | 3–4 stepper + gia nhiệt               | đầu in đắp từng lớp sợi nhựa (dựng mesh theo đường đi) | M     | E       |
| R8  | Delta robot                            | 3 servo + tay song song               | chuỗi khép kín, động học song song                     | U     | E       |
| R9  | Băng chuyền phân loại                  | motor + cảm biến màu + servo gạt      | băng chuyền là bề mặt có vận tốc, vật lăn trên băng    | U     | C       |
| R10 | Tháp pháo bám mục tiêu (bắn bóng mềm)  | pan-tilt + motor bắn                  | đạn là vật thể bay theo quỹ đạo                        | U     | D       |
| R11 | Con lắc ngược trên xe ray              | 1 motor + encoder                     | xe chạy trên ray, con lắc gắn khớp tự do               | U     | C       |
| R12 | Bóng cân bằng trên tấm (ball-on-plate) | 2 servo nghiêng tấm + cảm biến vị trí | quả bóng lăn trên tấm nghiêng                          | U     | D       |
| R13 | Robot giải Rubik / chơi cờ             | nhiều servo hoặc stepper              | Backlog: cần mô phỏng nhiều vật nhỏ và nhận diện       | —     | Backlog |

### 3.5 Drone và máy bay

| #   | Loại                            | Cơ cấu                                    | Mô phỏng 3D                                                         | Board | Đợt     |
| --- | ------------------------------- | ----------------------------------------- | ------------------------------------------------------------------- | ----- | ------- |
| D1  | Giá thử 1 trục (gimbal rig)     | 2 motor trên thanh quay quanh 1 trục      | 1 khớp quay; bài nhập môn PID cho drone                             | U, P  | C       |
| D2  | Khí cầu điều khiển (blimp)      | 2–3 motor nhỏ + servo                     | lực nổi gần bằng trọng lượng, lực cản lớn, bay chậm                 | U     | C       |
| D3  | Quadcopter X / +                | 4 motor + ESC, MPU6050                    | lực đẩy k·ω² và mô-men xoắn từng rotor, motor có độ trễ, pin sụt áp | U, P  | D       |
| D4  | Quadcopter giữ độ cao và vị trí | D3 + BMP280 + VL53L0X hướng xuống + GPS   | hiệu ứng mặt đất, gió có nhiễu                                      | P, E  | D       |
| D5  | Tricopter                       | 3 motor + servo xoay motor đuôi           | servo nghiêng vector lực đẩy để xoay hướng                          | P     | E       |
| D6  | Hexacopter / octocopter         | 6–8 motor                                 | thêm bài hỏng 1 motor mà vẫn hạ cánh                                | P     | E       |
| D7  | Đồng trục (coaxial)             | 2 cánh quạt quay ngược + servo nghiêng    | cân mô-men xoắn giữa 2 cánh                                         | P     | E       |
| D8  | Trực thăng 1 rotor              | rotor chính + rotor đuôi + servo          | mô hình rút gọn: collective ra lực nâng, cyclic ra mô-men nghiêng   | P, E  | E       |
| D9  | Máy bay cánh cố định            | 1 motor + servo aileron, elevator, rudder | lực nâng và lực cản theo góc tấn từng mặt cánh, có thất tốc         | P, E  | E       |
| D10 | Cánh bay (flying wing)          | 1 motor + 2 servo elevon                  | như D9, trộn elevon                                                 | P, E  | E       |
| D11 | VTOL lai                        | quad + motor đẩy tiến + cánh              | ghép mô hình D3 và D9, chuyển chế độ bay                            | E     | Backlog |
| D12 | Drone giao hàng                 | D4 + servo thả hàng                       | gói hàng là vật thể gắn bằng khớp, nhả khi servo mở                 | P, E  | E       |
| D13 | Bầy drone                       | nhiều D3 + MQTT                           | bay đội hình, tránh va chạm                                         | E     | Backlog |

### 3.6 Dưới nước và mặt nước

| #   | Loại                    | Cơ cấu                                     | Mô phỏng 3D                                                          | Board | Đợt |
| --- | ----------------------- | ------------------------------------------ | -------------------------------------------------------------------- | ----- | --- |
| S1  | Tàu mặt nước 2 chân vịt | 2 motor vi sai                             | lực nổi tính theo các điểm mẫu trên thân dưới mặt nước, lực cản nước | U     | D   |
| S2  | Tàu lái bằng bánh lái   | 1 motor + servo bánh lái                   | như S1, bánh lái sinh lực ngang theo tốc độ                          | U     | D   |
| S3  | Tàu tự hành theo GPS    | S1 + GPS + la bàn                          | sa bàn hồ có dòng chảy                                               | U, E  | D   |
| S4  | Thuyền buồm             | servo buồm + servo bánh lái + cảm biến gió | lực buồm theo góc gió, bài học chạy ngược gió                        | U     | E   |
| S5  | ROV lặn                 | 4–6 động cơ đẩy + cảm biến độ sâu MS5837   | lực nổi trung tính, lực cản 3 trục, nước tối dần theo độ sâu         | M, P  | E   |
| S6  | Cá robot                | 1–2 servo vẫy đuôi                         | lực đẩy trung bình theo biên độ và tần số vẫy (mô hình rút gọn)      | U     | E   |

### 3.7 Đặc biệt (Backlog)

- Robot leo tường bằng quạt hút, robot leo cáp, robot lăn hình cầu (sphero), robot rắn nhiều khớp,
  khung xương trợ lực, tay giả điều khiển bằng EMG. Lõi đã đủ để làm, nhưng ít bài học phổ thông
  nên để sau.

## 4. Công cụ và framework

### Chọn dùng

| Việc                      | Thư viện                                                                              | License                     | Lý do                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Hiển thị 3D               | **three.js**                                                                          | MIT                         | chuẩn WebGL/WebGPU trên web                                                                                 |
| 3D trong React            | **@react-three/fiber** + **@react-three/drei**                                        | MIT                         | web app là Next 16 + React 19                                                                               |
| Hậu kỳ hình ảnh           | **@react-three/postprocessing** (chỉ bật ở chế độ đẹp)                                | MIT                         | bóng mờ, SSAO                                                                                               |
| Vật lý                    | **Rapier** (`@dimforge/rapier3d-compat`, WASM)                                        | Apache-2.0                  | nhanh, chạy trong worker, tất định trên cùng bản build, có raycast, impulse joint, multibody joint có motor |
| Lực khí động và thủy động | tự viết trong `packages/world`                                                        | MIT (của mình)              | Rapier không có sẵn; áp lực vào rigid body mỗi bước                                                         |
| Mặt nước                  | shader mặt nước tự viết, hoặc `Water` trong three.js examples                         | MIT                         | dùng cho S1–S6                                                                                              |
| Địa hình                  | heightfield collider của Rapier + mesh từ ảnh độ cao                                  |                             | dùng cho W8, A7, D4                                                                                         |
| Model 3D                  | **glTF/.glb**, tối ưu bằng **gltf-transform** (meshopt/Draco, KTX2)                   | MIT                         | file nhỏ, tải nhanh                                                                                         |
| Dựng model                | Blender (chỉ là công cụ, file xuất ra là của mình)                                    | GPL (không ảnh hưởng asset) |                                                                                                             |
| Đầu vào lái tay           | **Gamepad API** của trình duyệt + bàn phím                                            | chuẩn web                   | tay cầm RC ảo cho xe và drone                                                                               |
| Schema robot và sa bàn    | **zod** (đã có)                                                                       | MIT                         | kiểm tra khi lưu và tải                                                                                     |
| Trạng thái UI             | **zustand** (đã có)                                                                   | MIT                         |                                                                                                             |
| Test                      | vitest (vật lý chạy headless trên Node), Playwright + Chromium có WebGL (SwiftShader) |                             |                                                                                                             |
| Import URDF (backlog)     | `urdf-loader`                                                                         | Apache-2.0                  | cho học sinh nâng cao                                                                                       |

Rapier chạy **trong worker mô phỏng**, cùng chỗ với CPU. Luồng chính chỉ nhận pose của các vật thể
(`Float32Array` gửi dạng transferable) rồi nội suy để vẽ. Nhờ vậy grader chạy được cùng code vật lý mà
không cần render.

### Đã cân nhắc và không chọn

- **Babylon.js** (Apache-2.0): engine đầy đủ nhưng nặng và không theo kiểu React.
- **cannon-es**: không tất định, ít bảo trì. **Jolt (WASM)**: nhanh nhưng ít tích hợp React. **Ammo.js**: cũ.
- **MuJoCo WASM** (Apache-2.0): rất hợp cho robot có chân, nhưng bản WASM chưa ổn định và phải tự viết
  lớp nối với React. Đánh giá lại khi làm robot có chân (T15.16); nếu Rapier multibody không giữ được
  dáng đi ổn định thì chuyển riêng các bài có chân sang MuJoCo.
- **Gazebo, Webots, Isaac Sim, AirSim**: ứng dụng desktop/server, không chạy trong trình duyệt học sinh.
- **Không đọc, không chép code** từ ArduPilot, Betaflight, MultiWii, iNav (GPL). PX4 là BSD nhưng vẫn
  tự viết bộ điều khiển mẫu từ tài liệu lý thuyết, đúng rule 3 trong `TASKS.md`.
- Model 3D từ Sketchfab/TurboSquid: rủi ro license. Ưu tiên tự dựng; asset CC-BY nào dùng thì ghi
  nguồn trong `docs/LICENSING.md`.

## 5. Kiến trúc

```
apps/web  (luồng chính)
  features/robot/   RobotBuilder, WorldEditor, Scene3D (R3F), Telemetry, Gamepad
        ▲ pose, telemetry (mỗi khung hình)      │ robot spec, world spec, lệnh, tay cầm
        │                                       ▼
packages/sim-core  worker
  CPU (avr8js / rp2040js) ──PWM, servo, ESC, stepper──▶ packages/world (Rapier, bước cố định 1 ms)
        ▲                                                   │ lực: motor, rotor, cánh, nước, gió
        └──── cảm biến (khoảng cách, line, IMU, la bàn, áp suất, GPS, lidar, camera...) ◀──┘
packages/grader  dùng packages/world headless cho luật theo sa bàn
```

### 5.1 Package mới

- `packages/robot`: schema `RobotSpec` (zod), catalog linh kiện cơ khí, tính khối lượng, trọng tâm,
  quán tính, thrust-to-weight, thời gian chạy hoặc bay. Thuần TypeScript, không cần WebGL.
- `packages/world`: dựng thế giới Rapier từ `RobotSpec` + `WorldSpec`, các mô hình lực, cảm biến,
  vòng lockstep. Thuần TypeScript + WASM, chạy được trên Node để test.

`RobotSpec` nối với mạch bằng id: ví dụ bánh trái `{ motor: "m1", driver: "l298n1", channel: "A" }`
trỏ tới linh kiện `l298n1` trên canvas. Project lưu thêm `robot` và `world` cạnh `circuit`, có
`version` để `packages/migrate` nâng cấp về sau.

### 5.2 Mô hình lực (`packages/world/src/forces/`)

Mỗi mô hình là một hàm `apply(body, state, dt)` có test riêng và mục "Known limits".

| Mô hình       | Dùng cho                          | Nội dung                                                                                                         |
| ------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `dcMotor`     | W1–W15, R9, R11                   | mô-men = k·(V·duty − k_e·ω)/R, stall torque và tốc độ không tải từ datasheet                                     |
| `servo`       | W3, L1–L6, R1–R13, D5, D9, S2, S4 | xung 1–2 ms ra góc mục tiêu, tốc độ quay và mô-men giới hạn theo datasheet                                       |
| `stepper`     | R4–R7                             | góc theo bước từ model `A4988`/`Stepper` có sẵn, mất bước khi quá tải                                            |
| `rollerWheel` | W5, W6, W10                       | tách lực ma sát theo hướng con lăn                                                                               |
| `track`       | W7                                | lực kéo theo dải tiếp xúc của xích                                                                               |
| `tire`        | W3, W4, W11, W15                  | lực ngang theo góc trượt (Pacejka rút gọn)                                                                       |
| `rotor`       | D1–D13                            | lực đẩy T = k_T·ω², mô-men yaw Q = k_Q·ω², motor có hằng số thời gian ~30 ms, ESC 1000–2000 µs, hiệu ứng mặt đất |
| `wing`        | D9–D11                            | lực nâng và lực cản theo góc tấn cho từng mặt cánh, thất tốc trên ~15°, mặt điều khiển nối servo                 |
| `rotorHead`   | D8                                | collective ra lực nâng, cyclic ra mô-men nghiêng, rotor đuôi chống mô-men xoắn                                   |
| `buoyancy`    | D2, S1–S6                         | lực nổi theo thể tích chìm tại các điểm mẫu, lực cản nước tuyến tính + bậc 2                                     |
| `thruster`    | S1, S3, S5                        | lực đẩy chân vịt theo PWM, khác nhau khi quay tiến và lùi                                                        |
| `sail`        | S4                                | lực buồm theo góc gió biểu kiến                                                                                  |
| `fin`         | S6                                | lực đẩy trung bình theo biên độ và tần số vẫy                                                                    |
| `wind`        | D, S                              | gió nền + nhiễu có seed                                                                                          |
| `battery`     | tất cả                            | điện áp sụt theo dòng và dung lượng còn lại; motor yếu dần khi pin cạn                                           |

### 5.3 Cảm biến trong sa bàn

| Cảm biến                             | Đã có model chip?                   | Cách lấy giá trị từ sa bàn                                        |
| ------------------------------------ | ----------------------------------- | ----------------------------------------------------------------- |
| HC-SR04                              | có                                  | raycast trong nón 15°                                             |
| Dò line (TCRT5000, mảng QTR-8)       | đang làm                            | màu sàn ngay dưới từng mắt                                        |
| Cảm biến vật cản hồng ngoại          | mới                                 | raycast ngắn, có ngưỡng                                           |
| VL53L0X / VL53L1X (ToF, I2C)         | **mới**                             | raycast hẹp                                                       |
| Lidar quét 360° (UART, kiểu RPLIDAR) | **mới**                             | 360 tia mỗi vòng, gói UART tự định nghĩa theo datasheet giao thức |
| MPU6050                              | có                                  | gia tốc riêng và vận tốc góc của thân, có nhiễu và bias theo seed |
| QMC5883L / HMC5883L (la bàn)         | **mới**                             | từ trường Trái Đất cố định theo sa bàn, xoay theo hướng robot     |
| BMP280                               | có                                  | áp suất theo độ cao (khí quyển chuẩn)                             |
| MS5837 (độ sâu)                      | **mới**                             | áp suất nước theo độ sâu                                          |
| GPS NEO-6M                           | có                                  | vị trí, tốc độ, hướng; sa bàn có gốc tọa độ địa lý                |
| Encoder bánh                         | có (`RotaryEncoder`)                | xung theo góc bánh                                                |
| Công tắc hành trình / bumper         | có (nút nhấn)                       | sự kiện va chạm của Rapier                                        |
| TCS34725 (cảm biến màu)              | **mới**                             | màu bề mặt hoặc vật trước cảm biến                                |
| HX711 + loadcell                     | có                                  | lực tiếp xúc ở kẹp hoặc trọng lượng trên băng chuyền              |
| INA219 (dòng, áp pin)                | **mới**                             | lấy từ mô hình `battery`                                          |
| RC522 RFID                           | đang làm                            | thẻ đặt trên sàn, đọc khi ở gần                                   |
| Camera ảo                            | **mới**, chỉ cho ESP32-S3 hoặc MQTT | xem 5.5                                                           |
| Bộ thu RC (PPM/SBUS)                 | **mới**                             | lấy từ tay cầm Gamepad API                                        |
| Cảm biến gió (cho S4)                | **mới**                             | hướng và tốc độ gió biểu kiến                                     |

Driver mới: **PCA9685** (16 kênh servo, I2C), bắt buộc cho robot có chân và cánh tay nhiều bậc;
**ESC** (đọc xung servo, có trình tự arm); **TB6612FNG** (driver motor nhỏ phổ biến cho xe mini).

### 5.4 Thế giới và sa bàn

`WorldSpec` gồm: sàn (phẳng, heightfield, texture line), tường và vật cản, vật có thể đẩy hoặc gắp,
vùng đích, mặt nước (mực nước, dòng chảy), gió, tọa độ địa lý gốc, đèn giao thông và biển báo có kịch
bản, vật di chuyển theo đường đi, robot đối thủ dựng sẵn (cho W14). Sa bàn mẫu: đường line, mê cung,
phòng khách (W12), kho hàng (W13), đường phố có giao lộ và bãi đỗ (A10, A11), sàn sumo, địa hình sao
Hỏa (W8), sân bay có cổng bay qua (D3, D4), hồ nước (S1–S4), bể lặn (S5).

### 5.5 Camera ảo

Worker dùng `OffscreenCanvas` để render ảnh nhỏ (ví dụ 80×60 xám, 10 hình/s) từ camera gắn trên robot.
Ảnh không vào được Uno hay Nano. Có hai đường:

1. ESP32-S3 đọc ảnh qua API giả lập `esp_camera` trong shim (cần T15.30).
2. Ảnh gửi qua MQTT tới chương trình ngoài, rồi lệnh lái gửi ngược về board.
   Không render được thì bài camera báo lỗi rõ ràng, không treo.

### 5.6 Tất định

Bước cố định 1 ms, nhiễu dùng PRNG có seed, thứ tự áp lực cố định. Cùng code và cùng sa bàn luôn ra
cùng quỹ đạo, nên grader chấm công bằng và có thể phát lại (replay) lần chạy.

## 6. Giao diện 3D

- **Tab "Sa bàn"** cạnh tab "Mạch", tải lười bằng `next/dynamic` (`ssr: false`). Trang không có robot
  không phải tải three.js hay Rapier.
- **Camera:** quỹ đạo, theo sau robot, góc nhìn thứ nhất, nhìn từ trên xuống (2D) cho máy yếu.
- **Robot Builder:** kéo linh kiện cơ khí, gắn theo snap point, xoay, chỉnh khớp; bảng thông số
  (khối lượng, thrust-to-weight, cảnh báo khi < 2, thời gian bay ước tính).
- **World Editor:** vẽ line bằng spline, đặt tường, vật cản, vùng đích, mặt nước, gió.
- **Lớp phủ:** tia cảm biến, vector lực đẩy, trọng tâm, quỹ đạo đã đi, đồ thị PID theo thời gian.
- **Telemetry:** bảng chữ (vị trí, tốc độ, góc, giá trị cảm biến), đọc được bằng screen reader.
- **Replay:** tua lại lần chạy (lưu input, không lưu video, nhờ tất định).
- **Tay cầm:** Gamepad API hoặc bàn phím, ra tín hiệu bộ thu RC cho firmware.
- **Chế độ nhẹ:** tắt bóng, giới hạn pixel ratio, mesh đơn giản; tôn trọng `prefers-reduced-motion`.

## 7. Bài học và chấm bài

Luật chấm mới trong `packages/grader`: `reachZone`, `noCollision`, `followLine` (tỉ lệ thời gian trên
line), `withinTime`, `pathError` (sai số so với quỹ đạo mẫu), `holdAltitude`, `maxTilt`, `hover`,
`passGates` (bay qua cổng theo thứ tự), `servoAngle`, `objectInZone` (đã gắp vật đúng chỗ),
`drawingMatches` (nét vẽ khớp hình mẫu), `stayAfloat`, `depthHold`, `batteryLeft`.

Khóa học (mỗi khóa 5–8 bài, có lời giải mẫu và lời giải sai mẫu để test luật chấm):

| Khóa                      | Loại robot                              | Đợt |
| ------------------------- | --------------------------------------- | --- |
| Xe tự lái cơ bản          | W1, A1–A3                               | B   |
| Máy vẽ và pan-tilt        | R1, R5                                  | B   |
| Lái kiểu ô tô             | W3, A10, A11                            | B–D |
| Cánh tay robot            | R2, R3, R9                              | C   |
| Điều khiển cân bằng (PID) | W9, R11, R12, D1                        | C–D |
| Định vị và mê cung        | A4, A5, A6, W12                         | C   |
| Bánh đặc biệt             | W5, W6, W7                              | C   |
| Robot có chân             | L1, L3–L5                               | C–E |
| Drone nhập môn            | D1–D4                                   | C–D |
| Máy bay và trực thăng     | D5–D10                                  | E   |
| Tàu và robot dưới nước    | S1–S6                                   | D–E |
| Xe tự hành ngoài trời     | A7, W8, S3                              | D–E |
| Lidar, bản đồ và camera   | A8, A9, A13                             | E   |
| Thi đấu                   | W14, sumo, đua line, đua drone qua cổng | D   |

## 8. Danh sách task

Kích thước: S ≤ nửa ngày, M ≈ 1–2 ngày, L ≈ 3–5 ngày (một người). `[review]` = cần người kiểm tra.

### 8.1 Lõi

- **T15.1 `packages/world` và vòng lockstep** (L)
  - Files: `packages/world/src/` (world, stepper, rng), hook trong `packages/sim-core/src/runtime/worker.ts`.
  - Done when: robot hộp 2 bánh chạy duty cố định đi đúng quãng v·t (sai số < 2%); 2 lần chạy cùng
    input cho cùng hash quỹ đạo; 1 s mô phỏng xe 2WD chạy trên Node trong < 100 ms.
- **T15.2 Cầu nối cơ cấu chấp hành** (M), phụ thuộc T15.1
  - L298N, L293D, TB6612FNG, servo, PCA9685, A4988/28BYJ-48 và ESC xuất `{ duty, direction }`,
    `{ angle }` hoặc `{ steps }` cho `world`. Tách phần tính tốc độ motor đang nằm trong `L293d`.
  - Done when: mỗi driver có unit test đi từ sketch đã biên dịch tới tốc độ hoặc góc trong `world`.
- **T15.3 Cầu nối cảm biến cơ bản** (M), phụ thuộc T15.1
  - HC-SR04, dò line, hồng ngoại vật cản, MPU6050, encoder, bumper, BMP280, GPS.
  - Done when: tường cách 50 cm thì sketch in 50 ± 1 cm; xe nghiêng 10° thì góc từ MPU6050 là 10 ± 0,5°.
- **T15.4 `packages/robot`: schema và tính toán** (M)
  - Done when: khối lượng, trọng tâm, thrust-to-weight của 3 robot mẫu khớp số tính tay.
- **T15.5 Mô hình lực cơ bản** (M), phụ thuộc T15.1: `dcMotor`, `servo`, `stepper`, `battery`.
- **T15.6 `WorldSpec` và sa bàn mẫu đầu tiên** (M): sàn, line, tường, vật cản, vùng đích; sa bàn line và mê cung.

### 8.2 Giao diện

- **T15.7 Scene3D và tab Sa bàn** (L) `[review]`, phụ thuộc T15.1
  - Done when: Playwright mở bài mẫu, bấm Run thì telemetry đổi; bundle của trang không có robot
    không tăng; ≥ 50 fps trên máy chuẩn đã chọn; chế độ 2D chạy được khi không có WebGL.
- **T15.8 Robot Builder** (L) `[review]`, phụ thuộc T15.4, T15.7
  - Done when: e2e dựng xe 2WD từ đầu, lưu, tải lại và chạy được.
- **T15.9 World Editor** (M) `[review]`, phụ thuộc T15.6, T15.7
- **T15.10 Lớp phủ, đồ thị, replay** (M) `[review]`
- **T15.11 Tay cầm và bộ thu RC ảo** (S): Gamepad API, bàn phím, model PPM/SBUS.
- **T15.12 Luật chấm theo sa bàn** (M), phụ thuộc T15.1, T15.3
  - Done when: mỗi luật có test với lời giải đúng và lời giải sai mẫu, chạy headless trong `grade.worker.ts`.

### 8.3 Theo nhóm robot

- **T15.13 Xe bánh cơ bản** (M): W1, W2, W12, linh kiện và .glb, khóa "Xe tự lái cơ bản".
- **T15.14 Xe Ackermann** (M): W3, W11, mô hình `tire`, giảm xóc; khóa "Lái kiểu ô tô".
- **T15.15 Bánh đặc biệt** (M): W5, W6, W7, mô hình `rollerWheel` và `track`.
- **T15.16 Robot có chân** (L): L1–L6, PCA9685, multibody joint. Bắt đầu bằng bản thử 1 ngày: L3 đi
  thẳng ổn định trên Rapier. Không đạt thì đánh giá MuJoCo WASM (mục 4).
- **T15.17 Cánh tay và máy cố định** (L): R1–R12, kẹp gắp, băng chuyền, nét vẽ, đầu in đắp lớp.
- **T15.18 Bài cân bằng** (M): W9, W15, R11, R12.
- **T15.19 Tự lái nâng cao** (M): A4–A6, A10, A11; model TCS34725; sa bàn đường phố và bãi đỗ.
- **T15.20 Ngoài trời và GPS** (M): A7, W8, heightfield, model QMC5883L.
- **T15.21 Drone nhiều rotor** (L), phụ thuộc T15.2, T15.3: D1–D7, D12, mô hình `rotor` và `wind`,
  ESC, VL53L0X hướng xuống. Done when: lời giải mẫu giữ độ cao 1 m ± 10 cm trong 10 s; PID sai thì
  rơi và bị chấm trượt.
- **T15.22 Máy bay và trực thăng** (L): D8–D10, mô hình `wing` và `rotorHead`.
- **T15.23 Mặt nước** (L): S1–S4, S6, `buoyancy`, `thruster`, `sail`, `fin`, shader mặt nước.
- **T15.24 Dưới nước** (M): S5, model MS5837, lực cản 3 trục.
- **T15.25 Thi đấu** (M): W14 với robot đối thủ dựng sẵn, đua line, đua drone qua cổng, bảng xếp hạng.

### 8.4 Cảm biến nâng cao, nhiều robot, ESP32

- **T15.26 Model cảm biến mới** (M): VL53L0X, QMC5883L, MS5837, INA219, TCS34725, IR vật cản;
  mỗi model đọc datasheet, có unit test và ví dụ, như các model ở Phase 14.
- **T15.27 Nhiều robot trong một sa bàn** (L): mỗi robot một CPU, chạy chung `world`; liên lạc qua MQTT.
- **T15.28 Lidar quét 360°** (M): model UART + raycast, bài dựng lưới chiếm chỗ và A*.
- **T15.29 Camera ảo** (L): OffscreenCanvas trong worker, đường MQTT; bài bám làn A9.
- **T15.30 ESP32 lockstep và I2C** (L): QEMU chạy `-icount` để tất định, service dừng QEMU qua QMP mỗi
  1 ms để trao đổi cảm biến; shim thêm `Wire` để MPU6050, BMP280 đọc được. **Task rủi ro nhất:** làm bản
  thử 1–2 ngày trước. Bản thử thất bại thì mọi robot cần vòng điều khiển nhanh chỉ hỗ trợ Uno, Nano,
  Mega, Pico.

### 8.5 Chất lượng

- **T15.31 Hiệu năng, a11y, bảo mật** (M) `[review]`: điều khiển camera bằng bàn phím, telemetry cho
  screen reader, giới hạn kích thước robot và sa bàn khi lưu (zod + giới hạn số vật thể, số khớp,
  số tia) để một project không làm treo worker; ngân sách thời gian mỗi bước vật lý.
- **T15.32 Asset 3D** (L) `[review]`: dựng toàn bộ .glb cho linh kiện ở mục 3 bằng Blender, tối ưu bằng
  gltf-transform, mỗi file < 200 KB, ghi nguồn trong `docs/LICENSING.md`.

### 8.6 Backlog

A12 học theo người lái, D11 VTOL, D13 bầy drone, R13 robot giải Rubik/chơi cờ, các robot ở 3.7,
upload model riêng (glTF/STL, kiểm tra kích thước, parse trong worker), import URDF.

## 9. Thứ tự và thời gian ước tính

| Đợt       | Task                                                                                     | Kết quả cho người học                                               | Ước tính (1 người) |
| --------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------ |
| A         | T15.1–T15.6                                                                              | chưa thấy gì trên giao diện, có test                                | 2–3 tuần           |
| B         | T15.7, T15.9, T15.12, T15.13, T15.14 (phần W3), R1, R5 trong T15.17                      | xe 2WD, xe Ackermann, máy vẽ, pan-tilt chạy trong 3D, có chấm bài   | 3–4 tuần           |
| C         | T15.8, T15.10, T15.11, T15.15, T15.18, T15.19 (A4–A6), T15.17 (phần còn lại), L1, D1, D2 | tự thiết kế robot, cánh tay, robot cân bằng, mê cung, bánh đặc biệt | 4–5 tuần           |
| D         | T15.21, T15.23 (S1–S3), T15.25, T15.26, T15.19 (A10, A11), T15.20, L3                    | drone quad, tàu, thi đấu, ngoài trời                                | 4–5 tuần           |
| E         | T15.16 (đủ), T15.22, T15.23 (S4, S6), T15.24, T15.27–T15.30                              | robot có chân đủ loại, máy bay, dưới nước, lidar, camera, ESP32     | 6–8 tuần           |
| Song song | T15.31, T15.32                                                                           | chạy cùng các đợt                                                   | 2–3 tuần           |

Tổng khoảng 21–28 tuần cho một người. Đợt A là nền chung nên phải làm tuần tự. Từ đợt B trở đi, mỗi
nhóm robot (T15.13–T15.25) gần như độc lập, nên nhiều agent hoặc người có thể làm song song, mỗi
người một nhóm.

## 10. Rủi ro

- **Bundle và máy yếu ở trường học:** three.js + Rapier WASM khoảng 2 MB, chưa tính asset. Chỉ tải ở
  trang có robot, có chế độ 2D thay thế, asset tải theo nhu cầu.
- **Tốc độ mô phỏng:** CPU AVR + vật lý 1 ms phải chạy kịp thời gian thực. Robot nhiều khớp (L4, L5) và
  nhiều robot (T15.27) dễ chậm. Không kịp thì hạ tốc độ hiển thị (slow-motion), không bỏ bước, để giữ tất định.
- **Robot có chân trên Rapier:** multibody có thể rung hoặc trượt chân. Có bản thử và phương án MuJoCo (T15.16).
- **Khí động học và thủy động học:** mô hình ở mức giáo dục, không thay được mô phỏng chuyên dụng.
  Mỗi mô hình có mục "Known limits" như các model hiện có.
- **ESP32:** xem T15.30.
- **Khối lượng asset 3D:** khoảng 150–200 linh kiện cơ khí. Có thể dùng hình khối đơn giản trước rồi thay
  model đẹp sau, vì vật lý chỉ cần collider.

## 11. Cần chủ dự án quyết định

1. Thứ tự các đợt: giữ như mục 9 (xe trước, drone ở đợt D) hay đưa drone lên sớm hơn?
2. Board chính cho drone: Nano/Pico (đề xuất) hay bắt buộc ESP32?
3. Sa bàn 3D là tab riêng cạnh canvas mạch (đề xuất) hay thay hẳn canvas trong bài robot?
4. Có cho học sinh upload model 3D riêng không (cần kiểm duyệt, giới hạn dung lượng)?
5. Có cần chế độ thi đấu trực tuyến giữa các học sinh (T15.25 + bảng xếp hạng) không?

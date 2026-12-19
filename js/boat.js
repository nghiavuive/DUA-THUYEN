// Vật lý thuyền kiểu arcade: ga tiến/lùi, rẽ trái/phải (rẽ chậm hơn khi đi chậm), trôi nhẹ khi rẽ gấp.
const MAX_SPEED = 26; // m/s
const ACCEL = 14;
const BRAKE = 20;
const DRAG = 0.9; // hệ số cản tự nhiên khi không ga
const TURN_RATE = 95; // độ/giây ở tốc độ tối đa
const BOOST_ADD = 13; // tốc độ cộng thêm mỗi lần chạm vạch xuất phát/về đích

export class Boat {
  constructor(x = 0, z = 0, yaw = 0) {
    this.x = x; this.z = z; this.yaw = yaw;
    this.speed = 0;
    this.bobT = Math.random() * 10;
    this.checkpoint = 0; // chốt tiếp theo cần qua
    this.lap = 0;
    this.finished = false;
  }

  /** Chạm vạch xuất phát/về đích: cộng ngay một cú tăng tốc, chơi tiếp thoải mái dù đã về đích hay chưa. */
  boost() { this.speed = Math.min(MAX_SPEED * 1.6, this.speed + BOOST_ADD); }

  /** intent: {throttle: -1..1, steer: -1..1}. Về đích rồi vẫn lái bình thường (để đi tiếp phá kỷ lục vòng), chỉ là
   *  không còn tính vào kết quả đua chính thức nữa (máy chủ tự xử lý phần đó). */
  update(intent, dt) {
    const want = intent.throttle > 0 ? MAX_SPEED * intent.throttle : MAX_SPEED * 0.55 * intent.throttle;
    const accel = intent.throttle !== 0 ? (want > this.speed ? ACCEL : BRAKE) : BRAKE * 0.6;
    this.speed += Math.sign(want - this.speed) * Math.min(Math.abs(want - this.speed), accel * dt);
    this.speed *= 1 - DRAG * dt * 0.15; // cản nước nhẹ ngay cả khi đang ga
    const turnFactor = Math.min(1, Math.abs(this.speed) / (MAX_SPEED * 0.5));
    // Trừ ở đây vì mô hình/camera vẽ góc quay theo chiều ngược (xem main.js: rotation.y = -(yaw*PI/180)).
    this.yaw -= intent.steer * TURN_RATE * turnFactor * dt * Math.sign(this.speed || 1);
    this._drift(dt);
    this.bobT += dt;
  }

  _drift(dt) {
    const rad = (this.yaw * Math.PI) / 180;
    this.x += Math.sin(rad) * this.speed * dt;
    this.z += Math.cos(rad) * this.speed * dt;
  }
}

// Đường đua: một vòng lặp kín gồm các điểm mốc (waypoint). Mốc i là chốt kiểm tra (checkpoint) thứ i;
// qua đủ hết các chốt theo đúng thứ tự rồi quay lại chốt 0 thì tính xong 1 vòng.
export const CHECKPOINT_RADIUS = 9; // bán kính coi là "đã qua" một chốt (mét)
export const LAPS_TO_WIN = 3;

// Toạ độ (x, z) từng chốt, tạo thành một vòng bầu dục (oval) khép kín — giống đường đua ca-nô thật.
// Chốt 0 chính là vạch xuất phát/về đích: chạm lại đúng chốt này mới tính xong 1 vòng, mới được cộng tốc.
const RX = 70; // bán kính ngang
const RZ = 45; // bán kính dọc
const SEGMENTS = 12;
export const WAYPOINTS = Array.from({ length: SEGMENTS }, (_, i) => {
  const a = (i / SEGMENTS) * Math.PI * 2;
  return [Math.sin(a) * RX, -Math.cos(a) * RZ];
});

export function nextCheckpoint(i) { return (i + 1) % WAYPOINTS.length; }

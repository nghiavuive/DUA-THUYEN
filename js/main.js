// Đua Thuyền Online: Three.js cho hình ảnh, Net (WebSocket) cho nhiều người chơi, Boat cho vật lý.
import { Boat } from "./boat.js";
import { Net } from "./net.js";
import { CHECKPOINT_RADIUS, LAPS_TO_WIN, WAYPOINTS, nextCheckpoint } from "./track.js";

const T = window.THREE;
const $ = (id) => document.getElementById(id);
const COLORS = [0x3b82f6, 0xef4444, 0x22c55e, 0xeab308, 0xec4899, 0x06b6d4, 0xf97316, 0xa855f7];

// ================= cảnh 3D =================
const canvas = $("view");
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new T.Scene();
scene.background = new T.Color(0x9fd7ee);
scene.fog = new T.Fog(0x9fd7ee, 140, 420);
const camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 900);

scene.add(new T.HemisphereLight(0xffffff, 0x3a6a7a, 1.1));
const sun = new T.DirectionalLight(0xffffff, 0.9);
sun.position.set(80, 140, 60);
scene.add(sun);

// Mặt nước: một mặt phẳng rộng, gợn sóng nhẹ bằng cách đẩy đỉnh lưới theo sin(thời gian + toạ độ).
const waterGeo = new T.PlaneGeometry(700, 700, 48, 48);
waterGeo.rotateX(-Math.PI / 2);
const waterPos = waterGeo.attributes.position;
const waterBase = waterPos.array.slice();
const water = new T.Mesh(waterGeo, new T.MeshLambertMaterial({ color: 0x1f6f8f }));
scene.add(water);

// Đường đua: nối các chốt bằng một vòng chỉ dẫn mảnh + phao tại mỗi chốt.
const guidePts = [...WAYPOINTS, WAYPOINTS[0]].map(([x, z]) => new T.Vector3(x, 0.3, z));
scene.add(new T.Line(new T.BufferGeometry().setFromPoints(guidePts), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })));
const buoyGeo = new T.ConeGeometry(2.2, 5, 8);
WAYPOINTS.forEach(([x, z], i) => {
  const buoy = new T.Mesh(buoyGeo, new T.MeshLambertMaterial({ color: i === 0 ? 0xffd166 : 0xff5a4d }));
  buoy.position.set(x, 2.5, z);
  scene.add(buoy);
});

/** Dựng một thân thuyền low-poly đơn giản, màu theo người chơi. */
function buildBoatMesh(color) {
  const g = new T.Group();
  const hull = new T.Mesh(new T.BoxGeometry(3.2, 1.1, 7.5), new T.MeshLambertMaterial({ color }));
  hull.position.y = 0.6;
  g.add(hull);
  const bow = new T.Mesh(new T.ConeGeometry(1.7, 3, 4), new T.MeshLambertMaterial({ color }));
  bow.rotation.x = -Math.PI / 2; bow.rotation.y = Math.PI / 4;
  bow.position.set(0, 0.6, -4.6);
  g.add(bow);
  const cabin = new T.Mesh(new T.BoxGeometry(1.8, 1.0, 2.2), new T.MeshLambertMaterial({ color: 0xf2f6fb }));
  cabin.position.set(0, 1.5, 1.2);
  g.add(cabin);
  return g;
}

// ================= trạng thái trận =================
let net = null;
let myBoat = null;
let myColor = 0;
const otherMeshes = new Map(); // id -> {mesh, target: {x,z,yaw}}
let playing = false;
let countdownShown = 0;

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ================= điều khiển bàn phím =================
const keys = new Set();
addEventListener("keydown", (e) => keys.add(e.code));
addEventListener("keyup", (e) => keys.delete(e.code));
function readIntent() {
  const throttle = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  const steer = (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0);
  return { throttle, steer };
}

// ================= menu / phòng chờ =================
$("btn-create").onclick = () => enter({ t: "create", name: $("name").value.trim() });
$("btn-join").onclick = () => enter({ t: "join", name: $("name").value.trim(), code: $("code").value.trim() });
$("btn-leave").onclick = () => location.reload();
$("btn-start").onclick = () => net && net.start();

async function enter(request) {
  $("err").textContent = "";
  try {
    net = await Net.connect(request);
  } catch (e) { $("err").textContent = e.message; return; }
  $("menu").hidden = true;
  $("lobby").hidden = false;
  $("lobby-code").textContent = net.code;
  renderLobby();
  tickLobby();
}

function renderLobby() {
  $("lobby-list").textContent = "";
  for (const [id, b] of net.boats) {
    const li = document.createElement("li");
    li.textContent = b.name + (id === net.me ? " (bạn)" : "") + (id === net.owner ? " · chủ phòng" : "");
    $("lobby-list").appendChild(li);
  }
  $("btn-start").hidden = !net.isOwner;
  $("lobby-wait").hidden = net.isOwner;
}

function tickLobby() {
  if (!net || net.started) return;
  if (net.lost) { location.reload(); return; }
  renderLobby();
  requestAnimationFrame(tickLobby);
}

// Theo dõi khi trận bắt đầu (do roster cập nhật started=true hoặc nhận "start").
setInterval(() => { if (net && net.started && !playing) beginRace(); }, 200);

function beginRace() {
  playing = true;
  $("lobby").hidden = true;
  $("hud").hidden = false;
  const idx = [...net.boats.keys()].indexOf(net.me);
  myColor = COLORS[Math.max(0, idx) % COLORS.length];
  const [sx, sz] = WAYPOINTS[WAYPOINTS.length - 1];
  myBoat = new Boat(sx + idx * 4 - 14, sz, 0);
  for (const [id] of net.boats) {
    if (id === net.me) continue;
    const mesh = buildBoatMesh(COLORS[[...net.boats.keys()].indexOf(id) % COLORS.length]);
    scene.add(mesh);
    otherMeshes.set(id, { mesh, target: { x: 0, z: 0, yaw: 0 } });
  }
  const myMesh = buildBoatMesh(myColor);
  scene.add(myMesh);
  otherMeshes.set("__self__", { mesh: myMesh });
  last = performance.now();
  requestAnimationFrame(frame);
}

// ================= HUD =================
function syncHud() {
  if (!myBoat) return;
  $("hud-lap").textContent = myBoat.finished ? "Về đích!" : `Vòng ${Math.min(myBoat.lap + 1, LAPS_TO_WIN)} / ${LAPS_TO_WIN}`;
  const place = net.standings.find((s) => s.id === net.me)?.place;
  const rank = net.standings.map((s) => `${s.place}. ${s.name}${s.id === net.me ? " (bạn)" : ""} — vòng ${s.lap}`).join("\n");
  $("hud-rank").textContent = place ? `Hạng ${place}/${net.standings.length}\n${rank}` : rank;
  $("hud-rank").style.whiteSpace = "pre-line";
  const left = Math.ceil(net.countdown);
  $("hud-countdown").textContent = left > 0 ? String(left) : "";
  // Kỷ lục vòng nhanh nhất: vẫn hiện dù đã về đích hay chưa, vì ai cũng được chạy tiếp để phá kỷ lục.
  const fmt = (ms) => (ms / 1000).toFixed(2) + "s";
  const records = net.records.map((r, i) => `${i + 1}. ${r.name} — ${fmt(r.bestLap)}`).join("\n");
  const recEl = $("hud-records");
  if (recEl) { recEl.textContent = records ? `🏆 Kỷ lục 1 vòng\n${records}` : ""; recEl.style.whiteSpace = "pre-line"; }
  // Chỉ báo "đua xong" khi chính mình về đích — không chờ người khác, vì mọi người vẫn tiếp tục chạy tự do sau đó.
  if (myBoat.finished && $("hud-finish").hidden) {
    $("hud-finish").hidden = false;
    $("hud-finish").innerHTML = `🏁 Bạn đã về đích!<br>Cứ chạy tiếp để phá kỷ lục vòng nhanh nhất nhé.`;
  }
}

// ================= vòng lặp chính =================
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (net.lost) { location.reload(); return; }

  if (net.countdown <= 0) {
    // Lái được thoải mái dù đã về đích hay chưa — chỉ bị khoá lúc đang đếm ngược trước khi xuất phát.
    myBoat.update(readIntent(), dt);
    net.pose(myBoat.x, myBoat.z, myBoat.yaw);
    const target = WAYPOINTS[myBoat.checkpoint];
    if (Math.hypot(myBoat.x - target[0], myBoat.z - target[1]) < CHECKPOINT_RADIUS) {
      net.checkpoint(myBoat.checkpoint);
      const was = myBoat.checkpoint;
      myBoat.checkpoint = nextCheckpoint(was);
      if (myBoat.checkpoint === 0) {
        // Chạm lại đúng vạch đen xuất phát/về đích: cộng tốc ngay, không reset giờ tổng — về đích rồi vẫn được spam chạy tiếp.
        myBoat.boost();
        if (!myBoat.finished) {
          myBoat.lap += 1;
          if (myBoat.lap >= LAPS_TO_WIN) myBoat.finished = true;
        }
      }
    }
  } else {
    myBoat.update({ throttle: 0, steer: 0 }, dt);
  }

  // thuyền của mình
  const self = otherMeshes.get("__self__");
  self.mesh.position.set(myBoat.x, Math.sin(myBoat.bobT * 1.6) * 0.15, myBoat.z);
  self.mesh.rotation.y = -(myBoat.yaw * Math.PI) / 180;
  self.mesh.rotation.z = Math.sin(myBoat.bobT * 1.3) * 0.03;

  // thuyền người khác: trượt mượt về vị trí mới nhất nhận được
  for (const [id, b] of net.boats) {
    if (id === net.me) continue;
    const o = otherMeshes.get(id);
    if (!o) continue;
    const k = Math.min(1, dt * 8);
    o.mesh.position.x += (b.x - o.mesh.position.x) * k;
    o.mesh.position.z += (b.z - o.mesh.position.z) * k;
    o.mesh.position.y = Math.sin(performance.now() / 500 + id) * 0.15;
    const targetYawRad = -(b.yaw * Math.PI) / 180;
    o.mesh.rotation.y += ((targetYawRad - o.mesh.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * k;
  }

  // mặt nước gợn sóng
  const t = now / 650;
  for (let i = 0; i < waterPos.count; i++) {
    const x = waterBase[i * 3], z = waterBase[i * 3 + 2];
    waterPos.setY(i, Math.sin(x * 0.12 + t) * 0.35 + Math.cos(z * 0.1 + t * 0.8) * 0.35);
  }
  waterPos.needsUpdate = true;
  waterGeo.computeVertexNormals();

  // camera bám sau đuôi thuyền
  const yawRad = (myBoat.yaw * Math.PI) / 180;
  const behind = new T.Vector3(Math.sin(yawRad) * -14, 7, Math.cos(yawRad) * -14);
  camera.position.lerp(new T.Vector3(myBoat.x + behind.x, 7, myBoat.z + behind.z), Math.min(1, dt * 4));
  camera.lookAt(myBoat.x, 1.2, myBoat.z);

  syncHud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

'use strict';

/* ══════════════════════════════════════════
   DRIVO — JavaScript principal
   Versión 1.0 · 2025
══════════════════════════════════════════ */

/* ══════════════════ PAGE NAV ══════════════════ */
function goPage(id, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('on'));
  document.querySelectorAll('.ntab').forEach(b => b.classList.remove('on'));
  document.getElementById('page-' + id).classList.add('on');
  if (btn) btn.classList.add('on');
  window.scrollTo(0, 0);
  if (id === 'client') setTimeout(initMap, 80);
}

/* ══════════════════ COUNTERS ══════════════════ */
function countUp(el, target, sfx) {
  let v = 0;
  const step = target / 70;
  const t = setInterval(() => {
    v += step; if (v >= target) { v = target; clearInterval(t); }
    el.textContent = Math.floor(v).toLocaleString('es-CO') + sfx;
  }, 14);
}
const io = new IntersectionObserver(e => {
  if (e[0].isIntersecting) {
    countUp(document.getElementById('c1'), 9240, '+');
    countUp(document.getElementById('c2'), 41800, '+');
    io.disconnect();
  }
}, { threshold: .5 });
const trustEl = document.querySelector('.hero-trust');
if (trustEl) io.observe(trustEl);

/* ══════════════════ REVEAL ══════════════════ */
const rvObs = new IntersectionObserver(e => {
  e.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); rvObs.unobserve(en.target); } });
}, { threshold: .1 });
document.querySelectorAll('.rv').forEach(el => rvObs.observe(el));

/* ══════════════════ MODAL REG ══════════════════ */
function openReg(role = 'owner') { setRegRole(role); document.getElementById('regBg').classList.add('open'); document.body.style.overflow = 'hidden'; }
function closeReg() { document.getElementById('regBg').classList.remove('open'); document.body.style.overflow = ''; }
function closeRegClick(e) { if (e.target === e.currentTarget) closeReg(); }
function setRegRole(r) {
  ['owner', 'driver', 'client'].forEach(x => {
    document.getElementById('rt-' + x).classList.toggle('on', x === r);
    document.getElementById('rf-' + x).style.display = x === r ? 'block' : 'none';
  });
}
function doRegister() { closeReg(); showToast('✅ ¡Cuenta creada! Revisa tu WhatsApp.'); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeReg(); closeReceipt(); } });

/* ══════════════════ TOAST ══════════════════ */
function showToast(msg, dur = 4000) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), dur);
}

/* ══════════════════════════════════════════════
   GPS TAXÍMETRO — REAL GPS TRACKING
══════════════════════════════════════════════ */
const SURCHARGES = { night: .25, rain: .15, airport: .20, shared: -.20 };
let surState = { night: false, rain: false, airport: false, shared: false };

let tripRunning = false;
let watchId = null;
let prevCoords = null;       // last GPS fix {lat, lng, ts}
let tripKm = 0;              // REAL accumulated km
let tripSec = 0;             // elapsed seconds
let timerInterval = null;    // 1s timer for time tracking
let lastSpeed = null;        // km/h from GPS
let lastAccuracy = null;

/* Haversine — returns km between two GPS points */
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 +
            Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) *
            Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function getFare() {
  const base = parseFloat(document.getElementById('cfgBase').value) || 4500;
  const rKm  = parseFloat(document.getElementById('cfgKm').value)   || 1200;
  const rMin = parseFloat(document.getElementById('cfgMin').value)   || 180;
  const kmCost   = tripKm * rKm;
  const minCost  = (tripSec / 60) * rMin;
  const sub      = base + kmCost + minCost;
  const surPct   = Object.keys(surState).reduce((a,k) => surState[k] ? a + SURCHARGES[k] : a, 0);
  const surAmt   = sub * surPct;
  const total    = sub + surAmt;
  return { base, rKm, rMin, kmCost, minCost, sub, surPct, surAmt, total };
}

function fmtCOP(n) { return '$' + Math.round(n).toLocaleString('es-CO'); }
function fmtTime(s) {
  const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = s%60;
  return h > 0
    ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
    : `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
}

function refreshDisplay() {
  const f = getFare();
  const totalRounded = Math.round(f.total / 100) * 100;
  const main = Math.floor(totalRounded / 100);
  const dec  = String(totalRounded % 100).padStart(2,'0');
  const run  = tripRunning;

  document.getElementById('fareMain').textContent = main.toLocaleString('es-CO');
  document.getElementById('fareDec').textContent  = '.' + dec;
  document.getElementById('fareMain').className   = 'fare-amount' + (run ? ' running' : '');
  document.getElementById('fareSign').className   = 'fare-sign'   + (run ? ' running' : '');
  document.getElementById('fareDec').className    = 'fare-decimals'+ (run ? ' running' : '');

  document.getElementById('valKm').innerHTML   = tripKm.toFixed(3) + '<span class="met-unit">km</span>';
  document.getElementById('valTime').textContent = fmtTime(tripSec);
  document.getElementById('valSpeed').innerHTML = (lastSpeed !== null ? Math.round(lastSpeed) : '–') + '<span class="met-unit">km/h</span>';
  const surPctDisp = Math.round(f.surPct * 100);
  document.getElementById('valSur').textContent = (surPctDisp >= 0 ? '+' : '') + surPctDisp + '%';

  // Breakdown
  document.getElementById('bdBase').textContent   = fmtCOP(f.base);
  document.getElementById('bdKmLabel').textContent = `📍 Distancia (${tripKm.toFixed(3)} km × $${f.rKm.toLocaleString('es-CO')})`;
  document.getElementById('bdKm').textContent     = fmtCOP(f.kmCost);
  document.getElementById('bdTimeLabel').textContent = `⏱ Tiempo (${Math.floor(tripSec/60)} min × $${f.rMin.toLocaleString('es-CO')})`;
  document.getElementById('bdTime').textContent   = fmtCOP(f.minCost);
  document.getElementById('bdSurLabel').textContent = `➕ Recargos (${Math.round(f.surPct*100)}%)`;
  document.getElementById('bdSur').textContent    = fmtCOP(f.surAmt);
  document.getElementById('bdTotal').textContent  = fmtCOP(totalRounded);

  // Progress ring (visual % of a "standard 5km" trip)
  const pct = Math.min(tripKm / 5, 1);
  const circ = 150.8;
  document.getElementById('progressBar').style.strokeDashoffset = circ - pct * circ;
  document.getElementById('progressPct').textContent = Math.round(pct * 100) + '%';

  // Lit metrics
  ['metKm','metTime','metSpeed','metSur'].forEach(id => {
    document.getElementById(id).classList.toggle('lit', run);
  });
}

function calcEstimate() {
  const km = parseFloat(document.getElementById('estKm').value);
  if (!km || km <= 0) { document.getElementById('estResult').textContent = '–'; return; }
  const base = parseFloat(document.getElementById('cfgBase').value) || 4500;
  const rKm  = parseFloat(document.getElementById('cfgKm').value)   || 1200;
  const est  = base + km * rKm;
  document.getElementById('estResult').textContent = fmtCOP(Math.round(est / 100) * 100);
}

/* GPS callbacks */
function onGPSUpdate(pos) {
  const { latitude: lat, longitude: lng, accuracy, speed } = pos.coords;

  // Update GPS info display
  document.getElementById('gpsLat').textContent  = lat.toFixed(6);
  document.getElementById('gpsLng').textContent  = lng.toFixed(6);
  document.getElementById('gpsAcc').textContent  = accuracy ? Math.round(accuracy) + 'm' : '–';

  lastAccuracy = accuracy;

  // GPS speed (m/s → km/h)
  if (speed !== null && speed !== undefined) {
    lastSpeed = speed * 3.6;
  }

  // Badge
  document.getElementById('gpsBadge').className = 'gps-badge gps-active';
  document.getElementById('gpsBadgeText').textContent = 'GPS activo · precisión ' + (accuracy ? Math.round(accuracy) + 'm' : '?');

  // Accumulate distance only while trip is running
  if (tripRunning && prevCoords) {
    // Only count if accuracy is reasonable (< 50m)
    if (!accuracy || accuracy < 80) {
      const d = haversine(prevCoords.lat, prevCoords.lng, lat, lng);
      // Filter tiny noise: only add if > 2m (0.002km)
      if (d > 0.002) {
        tripKm += d;
      }
    }
  }

  if (tripRunning || !prevCoords) {
    prevCoords = { lat, lng };
  }

  refreshDisplay();
}

function onGPSError(err) {
  document.getElementById('gpsBadge').className = 'gps-badge gps-error';
  document.getElementById('gpsBadgeText').textContent = 'GPS no disponible — ' + err.message;
  document.getElementById('gpsAlert').classList.remove('hidden');
}

function startGPSWatch() {
  if (!navigator.geolocation) {
    onGPSError({ message: 'Tu navegador no soporta geolocalización' });
    return;
  }
  document.getElementById('gpsBadge').className = 'gps-badge gps-idle';
  document.getElementById('gpsBadgeText').textContent = 'Obteniendo señal GPS…';
  watchId = navigator.geolocation.watchPosition(onGPSUpdate, onGPSError, {
    enableHighAccuracy: true,
    maximumAge: 2000,
    timeout: 10000
  });
}

function stopGPSWatch() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
}

function toggleTrip() {
  if (!tripRunning) {
    // START
    tripRunning = true;
    prevCoords = null; // will be set on first GPS fix
    document.getElementById('btnGo').textContent = '⏹ Terminar carrera';
    document.getElementById('btnGo').className = 'btn-go stop';
    document.getElementById('meterPill').className = 'meter-pill mp-running';
    document.getElementById('meterPillText').textContent = 'Carrera en curso';
    document.getElementById('progressWrap').style.display = 'block';

    // Start GPS watch if not already watching
    if (watchId === null) startGPSWatch();

    // 1-second timer for time accumulation
    timerInterval = setInterval(() => {
      tripSec++;
      refreshDisplay();
    }, 1000);

  } else {
    // STOP
    tripRunning = false;
    clearInterval(timerInterval);
    timerInterval = null;
    document.getElementById('btnGo').textContent = '▶ Iniciar carrera GPS';
    document.getElementById('btnGo').className = 'btn-go start';
    document.getElementById('meterPill').className = 'meter-pill mp-idle';
    document.getElementById('meterPillText').textContent = 'Carrera terminada';
    refreshDisplay();
    showReceipt();
  }
}

function resetTrip() {
  if (tripRunning) { tripRunning = false; clearInterval(timerInterval); timerInterval = null; }
  tripKm = 0; tripSec = 0; prevCoords = null; lastSpeed = null;
  document.getElementById('btnGo').textContent = '▶ Iniciar carrera GPS';
  document.getElementById('btnGo').className = 'btn-go start';
  document.getElementById('meterPill').className = 'meter-pill mp-idle';
  document.getElementById('meterPillText').textContent = 'En espera';
  document.getElementById('progressWrap').style.display = 'none';
  refreshDisplay();
}

function showReceipt() {
  const f = getFare();
  const totalR = Math.round(f.total / 100) * 100;
  const now = new Date();
  const dateStr = now.toLocaleString('es-CO', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });

  document.getElementById('rcDate').textContent   = dateStr;
  document.getElementById('rcAmount').textContent = fmtCOP(totalR);
  document.getElementById('rcKm').textContent     = tripKm.toFixed(3) + ' km';
  document.getElementById('rcTime').textContent   = fmtTime(tripSec);
  document.getElementById('rcBase').textContent   = fmtCOP(f.base);
  document.getElementById('rcKmVal').textContent  = fmtCOP(f.kmCost);
  document.getElementById('rcTimeVal').textContent= fmtCOP(f.minCost);
  document.getElementById('rcSur').textContent    = fmtCOP(f.surAmt);
  document.getElementById('rcTotal').textContent  = fmtCOP(totalR);

  document.getElementById('receiptModal').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeReceipt() {
  document.getElementById('receiptModal').classList.remove('open');
  document.body.style.overflow = '';
  resetTrip();
}
function shareReceipt() {
  const f = getFare();
  const totalR = Math.round(f.total / 100) * 100;
  const text = `🚗 DRIVO — Comprobante de viaje\n\n📍 Distancia: ${tripKm.toFixed(3)} km\n⏱ Tiempo: ${fmtTime(tripSec)}\n💰 Total: ${fmtCOP(totalR)}\n\nGenerado en drivo.app`;
  if (navigator.share) {
    navigator.share({ title: 'DRIVO – Comprobante', text });
  } else {
    navigator.clipboard.writeText(text).then(() => showToast('📋 Copiado al portapapeles'));
  }
}

function toggleSur(key) {
  surState[key] = !surState[key];
  document.getElementById('sur-' + key).classList.toggle('on', surState[key]);
  refreshDisplay();
}

// Init GPS on load for taxímetro page (to get initial position)
startGPSWatch();
refreshDisplay();

/* ══════════════════════════════════════════════
   MAPA — CANVAS SIMULADO
══════════════════════════════════════════════ */
const DRIVERS = [
  { id:0, name:'Juan C. Vargas', car:'Chevrolet Spark · ABC 123', type:'sedan', status:'available',
    rating:4.9, trips:312, priceKm:1200, eta:3, dist:'1.2',
    av:'https://images.unsplash.com/photo-1607746882042-944635dfe10e?w=100&q=80&fit=crop&crop=face', color:'#16A34A' },
  { id:1, name:'Andrea Muñoz', car:'Renault Sandero · XYZ 456', type:'sedan', status:'available',
    rating:4.8, trips:187, priceKm:1100, eta:5, dist:'2.0',
    av:'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=100&q=80&fit=crop&crop=face', color:'#16A34A' },
  { id:2, name:'Miguel Torres', car:'Toyota Corolla · DEF 789', type:'sedan', status:'incoming',
    rating:5.0, trips:521, priceKm:1400, eta:2, dist:'0.8',
    av:'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&q=80&fit=crop&crop=face', color:'#2563EB' },
  { id:3, name:'Laura Castillo', car:'Kia Sportage · GHI 101', type:'suv', status:'arriving',
    rating:4.7, trips:94, priceKm:1800, eta:1, dist:'0.3',
    av:'https://images.unsplash.com/photo-1546961342-ea5f62d6d06e?w=100&q=80&fit=crop&crop=face', color:'#D97706' },
  { id:4, name:'Camilo Ríos', car:'Hyundai Tucson · JKL 202', type:'suv', status:'busy',
    rating:4.6, trips:203, priceKm:1600, eta:12, dist:'5.1',
    av:'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=100&q=80&fit=crop&crop=face', color:'#A1A1AA' },
  { id:5, name:'Patricia Gómez', car:'Nissan March · MNO 303', type:'rental', status:'available',
    rating:4.9, trips:66, priceKm:null, eta:7, dist:'3.2',
    av:'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=100&q=80&fit=crop&crop=face', color:'#16A34A' },
  { id:6, name:'Sebastián Lara', car:'Mazda 3 · PQR 404', type:'sedan', status:'available',
    rating:4.8, trips:145, priceKm:1250, eta:4, dist:'1.8',
    av:'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&q=80&fit=crop&crop=face', color:'#16A34A' },
];

let mapCars = [];
let canvas, ctx2d, mW, mH, raf;
let selId = null;
let activeFilter = 'all';

function initMap() {
  canvas = document.getElementById('map');
  if (!canvas) return;
  const cont = canvas.parentElement;
  mW = cont.clientWidth; mH = cont.clientHeight;
  canvas.width = mW; canvas.height = mH;

  if (mapCars.length === 0) buildMapCars();
  canvas.removeEventListener('click', handleMapClick);
  canvas.addEventListener('click', handleMapClick);
  cancelAnimationFrame(raf);
  renderList(DRIVERS);
  loop();
}

function buildMapCars() {
  const cx = mW/2, cy = mH/2;
  DRIVERS.forEach((d, i) => {
    const angle = (i / DRIVERS.length) * Math.PI * 2;
    const r = 70 + Math.random() * 160;
    mapCars.push({
      ...d,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      vx: (Math.random() - .5) * .35,
      vy: (Math.random() - .5) * .35,
      pt: Math.random() * Math.PI * 2,
    });
  });
}

function loop() {
  drawMap();
  mapCars.forEach(c => {
    if (c.status === 'busy') return; // busy cars don't move much
    c.x += c.vx; c.y += c.vy;
    c.pt += .04;
    const mg = 28;
    if (c.x < mg || c.x > mW - mg) c.vx *= -1;
    if (c.y < mg || c.y > mH - mg) c.vy *= -1;
    c.x = Math.max(mg, Math.min(mW - mg, c.x));
    c.y = Math.max(mg, Math.min(mH - mg, c.y));
  });
  raf = requestAnimationFrame(loop);
}

function drawMap() {
  if (!ctx2d) ctx2d = canvas.getContext('2d');
  ctx2d.clearRect(0, 0, mW, mH);

  // BG
  ctx2d.fillStyle = '#EEEDEA'; ctx2d.fillRect(0, 0, mW, mH);

  // Streets
  drawGrid();

  // User pin
  const cx = mW/2, cy = mH/2, t = Date.now()/900;
  for (let i = 2; i >= 0; i--) {
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, 14 + i*14 + Math.sin(t+i)*.5, 0, Math.PI*2);
    ctx2d.fillStyle = `rgba(37,99,235,${.12 - i*.035})`; ctx2d.fill();
  }
  ctx2d.beginPath(); ctx2d.arc(cx, cy, 7, 0, Math.PI*2);
  ctx2d.fillStyle = '#2563EB'; ctx2d.fill();
  ctx2d.strokeStyle = 'white'; ctx2d.lineWidth = 2.5; ctx2d.stroke();
  ctx2d.font = 'bold 10px Outfit,sans-serif'; ctx2d.fillStyle = '#2563EB';
  ctx2d.textAlign = 'center'; ctx2d.fillText('Tú', cx, cy - 13);

  // Cars
  mapCars.forEach(drawCar);
}

function drawGrid() {
  // Block fills
  const blocks = [
    [55,38,130,75,'#E3DDD6'],[240,28,100,60,'#DDD7CF'],[380,75,110,70,'#E3DDD6'],
    [55,180,85,110,'#D5EDD5'],[mW-190,38,145,90,'#E3DDD6'],[mW-230,190,100,75,'#D5EDD5'],
    [75,mH-165,120,95,'#E3DDD6'],[260,mH-125,90,70,'#DDD7CF'],[mW-210,mH-175,150,105,'#E3DDD6'],
  ];
  blocks.forEach(([x,y,w,h,c]) => {
    ctx2d.fillStyle = c; ctx2d.beginPath();
    ctx2d.roundRect(x,y,w,h,5); ctx2d.fill();
  });
  // Roads
  [[mH*.25,mH*.5,mH*.75],[0]].forEach(() => {});
  ctx2d.lineWidth = 9; ctx2d.strokeStyle = '#D6D0C8'; ctx2d.lineCap = 'round';
  [mH*.25, mH*.5, mH*.75].forEach(y => { ctx2d.beginPath(); ctx2d.moveTo(0,y); ctx2d.lineTo(mW,y); ctx2d.stroke(); });
  [mW*.25, mW*.5, mW*.75].forEach(x => { ctx2d.beginPath(); ctx2d.moveTo(x,0); ctx2d.lineTo(x,mH); ctx2d.stroke(); });
  ctx2d.lineWidth = 5; ctx2d.strokeStyle = '#DDD7CF';
  [mH*.125, mH*.375, mH*.625, mH*.875].forEach(y => { ctx2d.beginPath(); ctx2d.moveTo(0,y); ctx2d.lineTo(mW,y); ctx2d.stroke(); });
  [mW*.125, mW*.375, mW*.625, mW*.875].forEach(x => { ctx2d.beginPath(); ctx2d.moveTo(x,0); ctx2d.lineTo(x,mH); ctx2d.stroke(); });
  // Labels
  ctx2d.fillStyle='#AAA49C'; ctx2d.font='600 9px Outfit,sans-serif'; ctx2d.textAlign='center';
  ctx2d.fillText('Av. Colombia', mW/2, mH*.25-6);
  ctx2d.fillText('Calle 5ª', mW/2, mH*.5-6);
  ctx2d.fillText('Carrera 100', mW*.75, 16);
}

function drawCar(c) {
  const isSel = c.id === selId;
  ctx2d.save();
  const ps = 1 + Math.sin(c.pt) * .06;

  // Glow for active
  if (c.status !== 'busy') {
    const g = ctx2d.createRadialGradient(c.x,c.y,0,c.x,c.y,22*ps);
    g.addColorStop(0, c.color + '50'); g.addColorStop(1, c.color + '00');
    ctx2d.fillStyle = g; ctx2d.beginPath(); ctx2d.arc(c.x,c.y,22*ps,0,Math.PI*2); ctx2d.fill();
  }

  // Circle
  const r = isSel ? 16 : 13;
  ctx2d.beginPath(); ctx2d.arc(c.x, c.y, r*ps, 0, Math.PI*2);
  ctx2d.fillStyle = isSel ? c.color : c.color; ctx2d.fill();
  if (isSel) { ctx2d.strokeStyle='white'; ctx2d.lineWidth=3; ctx2d.stroke(); }

  // Icon
  ctx2d.font = `${(isSel?14:12)*ps}px serif`;
  ctx2d.textAlign='center'; ctx2d.textBaseline='middle';
  ctx2d.fillText('🚗', c.x, c.y);

  // Name tag
  ctx2d.fillStyle='rgba(9,9,11,.82)';
  const tw = 78; const th = 18;
  ctx2d.beginPath(); ctx2d.roundRect(c.x-tw/2, c.y-36, tw, th, 9); ctx2d.fill();
  ctx2d.fillStyle='white'; ctx2d.font=`600 8.5px Outfit,sans-serif`;
  const nm = c.name.split(' ');
  ctx2d.fillText(`${nm[0]} ${nm[1]?.[0]||''}.`, c.x, c.y-27);

  // ETA bubble
  if (c.status !== 'busy') {
    ctx2d.fillStyle = c.color;
    ctx2d.beginPath(); ctx2d.arc(c.x+14, c.y-r*ps-7, 9, 0, Math.PI*2); ctx2d.fill();
    ctx2d.fillStyle='white'; ctx2d.font='bold 7px Outfit,sans-serif';
    ctx2d.textBaseline='middle'; ctx2d.textAlign='center';
    ctx2d.fillText(c.eta+'m', c.x+14, c.y-r*ps-7);
  }

  ctx2d.restore();
}

function handleMapClick(e) {
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width/rect.width, sy = canvas.height/rect.height;
  const mx = (e.clientX-rect.left)*sx, my = (e.clientY-rect.top)*sy;
  let hit = null;
  mapCars.forEach(c => { const d=Math.hypot(c.x-mx,c.y-my); if(d<20)hit=c; });
  if (hit) {
    selId = hit.id;
    openDrawer(hit);
    document.querySelectorAll('.ditem').forEach(el => el.classList.toggle('sel', +el.dataset.id===hit.id));
    document.getElementById('mpName').textContent = hit.name;
    document.getElementById('mpCar').textContent = hit.car;
    document.getElementById('mpEta').textContent = hit.eta+' min estimado';
    const popup = document.getElementById('mapPopup');
    popup.classList.add('show');
    setTimeout(() => popup.classList.remove('show'), 3500);
  }
}

function zoomMap(f) {
  mapCars.forEach(c => {
    const cx=mW/2, cy=mH/2;
    c.x = cx+(c.x-cx)*f; c.y = cy+(c.y-cy)*f;
  });
}

/* ── Driver List ── */
function renderList(drivers) {
  const list = document.getElementById('driversList');
  list.innerHTML = '';
  document.getElementById('onlineCount').textContent = drivers.filter(d=>d.status!=='busy').length;
  drivers.forEach(d => {
    const etaColors = { available:'eta-green', incoming:'eta-blue', arriving:'eta-amber', busy:'eta-gray' };
    const etaLabels = { available:`⬤ ${d.eta} min`, incoming:`→ ${d.eta} min`, arriving:'¡Llega!', busy:'Ocupado' };
    const priceStr = d.type==='rental' ? '$80.000/día' : '$'+d.priceKm?.toLocaleString('es-CO')+'/km';

    const el = document.createElement('div');
    el.className = 'ditem'; el.dataset.id = d.id;
    el.innerHTML = `
      <img class="d-av" src="${d.av}" alt="${d.name}">
      <div class="d-info">
        <div class="d-name">${d.name}</div>
        <div class="d-car">${d.car}</div>
        <div class="d-meta">
          <span class="d-rat">⭐ ${d.rating}</span>
          <span class="d-eta-badge ${etaColors[d.status]}">${etaLabels[d.status]}</span>
        </div>
      </div>
      <div class="d-price">${priceStr}</div>`;
    el.addEventListener('click', () => {
      selId = d.id;
      document.querySelectorAll('.ditem').forEach(x => x.classList.remove('sel'));
      el.classList.add('sel');
      const car = mapCars.find(m=>m.id===d.id);
      if (car) openDrawer(car); else openDrawer(d);
    });
    list.appendChild(el);
  });
}

function openDrawer(d) {
  const drawer = document.getElementById('detailDrawer');
  drawer.classList.add('open');
  document.getElementById('ddAv').src = d.av;
  document.getElementById('ddName').textContent = d.name;
  document.getElementById('ddCar').textContent = d.car;
  document.getElementById('ddRat').textContent = `⭐ ${d.rating} · ${d.trips} viajes`;
  document.getElementById('ddEta').textContent = d.eta;
  document.getElementById('ddDist').textContent = d.dist;
  document.getElementById('ddPrice').textContent = d.type==='rental'?'Día':'$'+d.priceKm?.toLocaleString('es-CO');
}

function setFilter(type, btn) {
  activeFilter = type;
  document.querySelectorAll('.fchip').forEach(c=>c.classList.remove('on'));
  btn.classList.add('on');
  const q = document.getElementById('searchInput').value.toLowerCase();
  let filtered = type==='all' ? DRIVERS : type==='available' ? DRIVERS.filter(d=>d.status==='available') : DRIVERS.filter(d=>d.type===type);
  if(q) filtered = filtered.filter(d=>d.name.toLowerCase().includes(q)||d.car.toLowerCase().includes(q));
  renderList(filtered);
}

function filterDrivers() {
  const q = document.getElementById('searchInput').value.toLowerCase();
  let base = activeFilter==='all' ? DRIVERS : DRIVERS.filter(d=>d.type===activeFilter||d.status===activeFilter);
  if(q) base = base.filter(d=>d.name.toLowerCase().includes(q)||d.car.toLowerCase().includes(q));
  renderList(base);
}

function requestRide() {
  document.getElementById('detailDrawer').classList.remove('open');
  selId = null;
  showToast('🚗 ¡Conductor notificado! Llegará en breve.');
}

window.addEventListener('resize', () => {
  if (document.getElementById('page-client').classList.contains('on')) {
    mapCars = []; initMap();
  }
});

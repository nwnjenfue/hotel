'use strict';

/* Hotel One v2.1 — локальная учебная CRM гостиницы.
 * Все операции доступны через делегирование событий. Данные хранятся в localStorage.
 */

const STORAGE_KEY = 'hotelOneManagement_v3';
const PREVIOUS_KEYS = ['hotelOneManagement_v2', 'hotelOneManagement_v1'];
const MAX_MONEY = 1_000_000_000_000;
const MIN_AGE = 18;
const moneyFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' });
const longDateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const page = document.getElementById('page-content');
const modalRoot = document.getElementById('modal-root');
const toast = document.getElementById('toast');
const importInput = document.getElementById('import-file');

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDaysISO(value, days) {
  const [y, m, d] = String(value).split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + Number(days)));
  return date.toISOString().slice(0, 10);
}
function validISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function formatDate(value, options = { day: '2-digit', month: 'short' }) {
  if (!validISODate(value)) return '—';
  const [y, m, d] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('ru-RU', options).format(new Date(y, m - 1, d, 12));
}
function money(value) { return `${moneyFmt.format(Math.round(Number(value) || 0))} ₸`; }
function roundMoney(value) { return Math.round((Number(value) + Number.EPSILON) || 0); }
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
}
function makeId(prefix) {
  const suffix = globalThis.crypto?.randomUUID ? crypto.randomUUID().slice(0, 8).toUpperCase() : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${suffix}`;
}
function normalizeStayStatus(status) {
  if (['Отказано', 'Отменено', 'cancelled'].includes(status)) return 'cancelled';
  if (['Заселён', 'Заселен', 'checked_in'].includes(status)) return 'checked_in';
  if (['Завершено', 'checked_out'].includes(status)) return 'checked_out';
  return 'confirmed';
}
function isCancelled(booking) { return normalizeStayStatus(booking.status) === 'cancelled'; }
function stayStatusLabel(booking) {
  const status = normalizeStayStatus(booking.status);
  if (status === 'cancelled') return 'Отменено';
  if (status === 'checked_in') return 'Заселён';
  if (status === 'checked_out') return 'Выезд завершён';
  if (!booking.registered) return 'Ожидает регистрации';
  if (Number(booking.debt) > 0 && Number(booking.paid) > 0) return 'Частичная оплата';
  if (Number(booking.debt) > 0) return 'Ожидает оплаты';
  return 'Оплачено';
}
function statusClass(label) {
  if (['Отменено', 'Архив'].includes(label)) return 'status-cancelled';
  if (['Заселён', 'Оплачено', 'Выезд завершён'].includes(label)) return 'status-paid';
  if (['Ожидает оплаты', 'Ожидает регистрации', 'Частичная оплата', 'На обслуживании'].includes(label)) return 'status-pending';
  return 'status-confirmed';
}
function bookingOverlaps(booking, startDate, endDate, excludedId = null) {
  if (isCancelled(booking) || normalizeStayStatus(booking.status) === 'checked_out' || booking.id === excludedId || !validISODate(booking.checkIn)) return false;
  const end = addDaysISO(booking.checkIn, Number(booking.days) || 1);
  return booking.checkIn < endDate && end > startDate;
}

function createSeedState() {
  const today = todayISO();
  const bookings = [
    { id: 'HT-26041', clientName: 'Алина Садыкова', age: 28, phone: '+7 701 234 56 78', passport: 'TEST-2841', balance: 0, registered: true, roomNumber: 102, roomType: 'Standard', pricePerNight: 24000, checkIn: today, days: 3, discount: 0, total: 72000, paid: 72000, debt: 0, overpayment: 0, status: 'confirmed', createdAt: Date.now() - 3600000 },
    { id: 'HT-26040', clientName: 'Данияр Ахметов', age: 34, phone: '+7 702 111 22 33', passport: 'TEST-9032', balance: 12000, registered: true, roomNumber: 202, roomType: 'Standard', pricePerNight: 26000, checkIn: today, days: 2, discount: 5, total: 49400, paid: 25000, debt: 24400, overpayment: 0, status: 'confirmed', createdAt: Date.now() - 7200000 },
    { id: 'HT-26039', clientName: 'Мария Ким', age: 31, phone: '+7 707 321 45 67', passport: 'TEST-1174', balance: 0, registered: true, roomNumber: 302, roomType: 'Deluxe', pricePerNight: 44000, checkIn: today, days: 4, discount: 10, total: 158400, paid: 0, debt: 158400, overpayment: 0, status: 'confirmed', createdAt: Date.now() - 10800000 },
    { id: 'HT-26038', clientName: 'Ерлан Нуртаев', age: 42, phone: '+7 705 444 55 66', passport: 'TEST-5419', balance: 5000, registered: false, roomNumber: 201, roomType: 'Deluxe', pricePerNight: 42000, checkIn: today, days: 1, discount: 0, total: 42000, paid: 0, debt: 42000, overpayment: 0, status: 'confirmed', createdAt: Date.now() - 14400000 },
    { id: 'HT-26037', clientName: 'София Ибраева', age: 25, phone: '+7 708 777 88 99', passport: 'TEST-7220', balance: 0, registered: true, roomNumber: 103, roomType: 'Deluxe', pricePerNight: 39000, checkIn: today, days: 2, discount: 0, total: 78000, paid: 78000, debt: 0, overpayment: 0, status: 'confirmed', createdAt: Date.now() - 18000000 }
  ];
  const rooms = [
    [101, 'Standard', 24000, 1, 1, true], [102, 'Standard', 24000, 1, 2, true], [103, 'Deluxe', 39000, 1, 1, true],
    [201, 'Deluxe', 42000, 2, 2, true], [202, 'Standard', 26000, 2, 1, true], [203, 'Lux', 68000, 2, 2, true],
    [301, 'Lux', 72000, 3, 2, true], [302, 'Deluxe', 44000, 3, 2, true], [303, 'Standard', 25000, 3, 1, true],
    [401, 'Deluxe', 46000, 4, 2, true], [402, 'Standard', 27000, 4, 1, true], [403, 'Lux', 78000, 4, 2, true]
  ].map(([number, type, price, floor, beds, wifi]) => ({ number, type, price, floor, beds, wifi, status: 'active', notes: '' }));
  bookings.forEach(b => { b.paymentHistory = b.paid > 0 ? [{ id: makeId('PAY'), amount: b.paid, date: b.createdAt, method: 'Начальная оплата', note: 'Демонстрационная запись' }] : []; });
  const clients = deriveClients(bookings);
  bookings.forEach(b => { const c = clients.find(x => x.passport === b.passport); if (c) b.clientId = c.id; });
  return { version: 3, hotel: { name: 'Hotel One Astana', address: 'Астана, Казахстан', phone: '+7 7172 55 00 00', rating: 4.8, category: 'A', isOpen: true, minAge: 18 }, rooms, clients, bookings };
}
function deriveClients(bookings) {
  const map = new Map();
  bookings.forEach(b => {
    const key = String(b.passport || b.phone || b.clientName).trim().toLowerCase();
    if (!map.has(key)) map.set(key, {
      id: b.clientId || makeId('CL'), name: b.clientName, age: b.age || 18, phone: b.phone || '', passport: b.passport || '',
      balance: Number(b.balance) || 0, registered: Boolean(b.registered), archived: false, createdAt: b.createdAt || Date.now(), notes: ''
    });
  });
  return [...map.values()];
}
function normalizeState(saved) {
  const seed = createSeedState();
  if (!saved || typeof saved !== 'object') return seed;
  const rawRooms = Array.isArray(saved.rooms) ? saved.rooms : seed.rooms;
  const rooms = rawRooms.filter(r => r && Number.isFinite(Number(r.number))).map(r => ({
    number: Number(r.number), type: String(r.type || 'Standard'), price: Math.max(0, Number(r.price) || 0),
    floor: Math.max(0, Number(r.floor) || 0), beds: Math.max(1, Number(r.beds) || 1), wifi: Boolean(r.wifi),
    status: ['maintenance', 'archived'].includes(r.status) ? r.status : 'active', notes: String(r.notes || '')
  }));
  const rawBookings = Array.isArray(saved.bookings) ? saved.bookings : [];
  const bookings = rawBookings.filter(b => b && b.id && validISODate(b.checkIn)).map(b => {
    const total = Math.max(0, Number(b.total) || 0);
    const paid = Math.max(0, Number(b.paid) || 0);
    const status = normalizeStayStatus(b.status);
    const history = Array.isArray(b.paymentHistory) ? b.paymentHistory : (paid > 0 ? [{ id: makeId('PAY'), amount: paid, date: b.createdAt || Date.now(), method: 'Начальная оплата', note: 'Перенесено из предыдущей версии' }] : []);
    return {
      ...b, id: String(b.id), clientId: String(b.clientId || ''), clientName: String(b.clientName || 'Без имени'), age: Number(b.age) || 18,
      phone: String(b.phone || ''), passport: String(b.passport || ''), balance: Math.max(0, Number(b.balance) || 0), registered: Boolean(b.registered),
      roomNumber: Number(b.roomNumber), roomType: String(b.roomType || ''), pricePerNight: Math.max(0, Number(b.pricePerNight) || 0),
      checkIn: String(b.checkIn), days: Math.max(1, Math.min(365, Number(b.days) || 1)), discount: Math.max(0, Math.min(100, Number(b.discount) || 0)),
      total, paid, debt: status === 'cancelled' ? 0 : Math.max(0, total - paid), overpayment: Math.max(0, paid - total), status,
      paymentHistory: history.map(p => ({ id: String(p.id || makeId('PAY')), amount: Math.max(0, Number(p.amount) || 0), date: Number(p.date) || Date.now(), method: String(p.method || 'Оплата'), note: String(p.note || '') })),
      createdAt: Number(b.createdAt) || Date.now(), notes: String(b.notes || '')
    };
  });
  const providedClients = Array.isArray(saved.clients) ? saved.clients : [];
  const clients = providedClients.length ? providedClients.filter(c => c && c.id).map(c => ({
    id: String(c.id), name: String(c.name || 'Без имени'), age: Number(c.age) || 18, phone: String(c.phone || ''),
    passport: String(c.passport || ''), balance: Math.max(0, Number(c.balance) || 0), registered: Boolean(c.registered),
    archived: Boolean(c.archived), notes: String(c.notes || ''), createdAt: Number(c.createdAt) || Date.now()
  })) : deriveClients(bookings);
  // Link legacy bookings to client cards using stable passport/phone identifiers.
  bookings.forEach(b => {
    if (!b.clientId) {
      const linked = clients.find(c => (b.passport && c.passport.toLowerCase() === b.passport.toLowerCase()) || (b.phone && c.phone === b.phone));
      if (linked) b.clientId = linked.id;
    }
  });
  const hotel = { ...seed.hotel, ...(saved.hotel || {}) };
  hotel.name = String(hotel.name || seed.hotel.name);
  hotel.address = String(hotel.address || '');
  hotel.phone = String(hotel.phone || '');
  hotel.rating = Math.max(0, Math.min(5, Number(hotel.rating) || 0));
  hotel.category = ['A', 'B', 'C'].includes(String(hotel.category)) ? String(hotel.category) : 'A';
  hotel.isOpen = hotel.isOpen !== false;
  hotel.minAge = MIN_AGE;
  return { version: 3, hotel, rooms, clients, bookings };
}
function loadState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) return normalizeState(JSON.parse(current));
    for (const key of PREVIOUS_KEYS) {
      const legacy = localStorage.getItem(key);
      if (legacy) {
        const migrated = normalizeState(JSON.parse(legacy));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch (error) { console.error('Ошибка чтения данных:', error); }
  return createSeedState();
}
let state = loadState();
let currentView = 'dashboard';
let roomFilter = 'all';
let roomSearch = '';
let roomDate = todayISO();
let bookingFilter = 'all';
let bookingSearch = '';
let clientSearch = '';
let clientFilter = 'all';
let analyticsFrom = addDaysISO(todayISO(), -30);
let analyticsTo = todayISO();
let toastTimer = null;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    updateNavCounters();
    return true;
  } catch (error) {
    console.error('Не удалось сохранить данные:', error);
    showToast('Не удалось сохранить: хранилище браузера переполнено или недоступно.');
    return false;
  }
}
function activeBookingsForRoom(roomNumber) { return state.bookings.filter(b => Number(b.roomNumber) === Number(roomNumber) && !isCancelled(b) && normalizeStayStatus(b.status) !== 'checked_out'); }
function isRoomAvailable(room, startDate = todayISO(), nights = 1, excludedId = null) {
  if (!room || room.status !== 'active' || !validISODate(startDate) || !Number.isInteger(Number(nights)) || Number(nights) < 1) return false;
  const endDate = addDaysISO(startDate, Number(nights));
  return !state.bookings.some(b => Number(b.roomNumber) === Number(room.number) && bookingOverlaps(b, startDate, endDate, excludedId));
}
function availableRooms(startDate = todayISO(), nights = 1, excludedId = null) { return state.rooms.filter(r => isRoomAvailable(r, startDate, nights, excludedId)); }
function roomStatus(room, date = todayISO()) {
  if (room.status === 'maintenance') return 'maintenance';
  if (room.status === 'archived') return 'archived';
  return isRoomAvailable(room, date, 1) ? 'free' : 'busy';
}
function roomStatusLabel(status) { return ({ free: 'Свободен', busy: 'Занят', maintenance: 'На обслуживании', archived: 'В архиве' })[status] || status; }
function roomHasReservation(roomNumber, date = todayISO()) {
  const end = addDaysISO(date, 1);
  return state.bookings.some(b => Number(b.roomNumber) === Number(roomNumber) && bookingOverlaps(b, date, end));
}
function occupiedRoomCount(date = todayISO()) {
  // Номер на обслуживании всё равно учитывается как занятый, если по нему есть действующая бронь.
  return state.rooms.filter(r => r.status !== 'archived' && roomHasReservation(r.number, date)).length;
}
function serviceableRoomCount(date = todayISO()) {
  // Номер на обслуживании включается в базу загрузки только на даты активного проживания/брони.
  return state.rooms.filter(r => r.status === 'active' || (r.status === 'maintenance' && roomHasReservation(r.number, date))).length;
}
function paidRevenue(bookings = state.bookings) { return bookings.reduce((sum, b) => sum + Number(b.paid || 0), 0); }
function totalDebt(bookings = state.bookings) { return bookings.reduce((sum, b) => sum + (!isCancelled(b) ? Number(b.debt || 0) : 0), 0); }
function stayStatusLabel(booking) {
  const s = normalizeStayStatus(booking.status);
  if (s === 'cancelled') return 'Отменено';
  if (s === 'checked_in') return 'Заселён';
  if (s === 'checked_out') return 'Выезд завершён';
  if (!booking.registered) return 'Ожидает регистрации';
  if (Number(booking.debt) > 0 && Number(booking.paid) > 0) return 'Частичная оплата';
  if (Number(booking.debt) > 0) return 'Ожидает оплаты';
  return 'Оплачено';
}
function statusClass(label) {
  if (label === 'Отменено' || label === 'В архиве') return 'status-cancelled';
  if (['Заселён', 'Оплачено', 'Выезд завершён', 'Свободен'].includes(label)) return 'status-paid';
  if (['Ожидает оплаты', 'Ожидает регистрации', 'Частичная оплата', 'На обслуживании', 'Занят'].includes(label)) return 'status-pending';
  return 'status-confirmed';
}
function updateNavCounters() {
  const ids = { 'nav-rooms-count': state.rooms.filter(r => r.status !== 'archived').length, 'nav-bookings-count': state.bookings.filter(b => !isCancelled(b)).length, 'nav-clients-count': state.clients.filter(c => !c.archived).length };
  Object.entries(ids).forEach(([id, value]) => { const el = document.getElementById(id); if (el) el.textContent = String(value); });
  const dot = document.getElementById('notification-dot');
  if (dot) dot.style.display = pendingAttention().length ? 'block' : 'none';
  const hotelName = document.getElementById('sidebar-hotel-name');
  if (hotelName) hotelName.textContent = state.hotel.name;
}
function pendingAttention() {
  return state.bookings.filter(b => !isCancelled(b) && ((!b.registered && normalizeStayStatus(b.status) !== 'checked_out') || b.debt > 0 || (b.checkIn === todayISO() && normalizeStayStatus(b.status) === 'confirmed')));
}
function setNavigation(view, updateHash = true) {
  const valid = ['dashboard', 'rooms', 'bookings', 'clients', 'analytics', 'settings'];
  currentView = valid.includes(view) ? view : 'dashboard';
  if (updateHash && location.hash !== `#${currentView}`) history.pushState(null, '', `#${currentView}`);
  document.querySelectorAll('.nav-item').forEach(button => {
    const active = button.dataset.view === currentView;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  const names = { dashboard: 'Обзор', rooms: 'Номера', bookings: 'Бронирования', clients: 'Клиенты', analytics: 'Аналитика', settings: 'Настройки' };
  document.getElementById('breadcrumb-current').textContent = names[currentView];
  document.getElementById('sidebar').classList.remove('open');
  renderView();
}
function renderView() {
  const renderers = { dashboard: renderDashboard, rooms: renderRooms, bookings: renderBookings, clients: renderClients, analytics: renderAnalytics, settings: renderSettings };
  page.innerHTML = renderers[currentView]();
  updateNavCounters();
}
function getBookingRows(rows = state.bookings) { return [...rows].sort((a, b) => Number(b.createdAt) - Number(a.createdAt)); }
function pageHeading(eyebrow, title, description, actions = '') {
  return `<section class="page-heading"><div><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(title)}</h1><p>${esc(description)}</p></div><div class="heading-actions">${actions}</div></section>`;
}
function emptyState(title, description, action = '') {
  return `<div class="empty-state"><div class="empty-icon">⌕</div><strong>${esc(title)}</strong><p>${esc(description)}</p>${action}</div>`;
}
function statCard(label, value, note, icon = '◈') {
  return `<article class="kpi-card"><div class="kpi-top"><span class="kpi-label">${esc(label)}</span><span class="kpi-icon green">${icon}</span></div><div class="kpi-value">${value}</div><div class="kpi-foot">${note}</div></article>`;
}
function renderDashboard() {
  const today = todayISO();
  const activeRooms = state.rooms.filter(r => r.status !== 'archived');

  const free = availableRooms(today, 1).length;
  const busy = occupiedRoomCount(today);
  const maintenance = state.rooms.filter(r => r.status === 'maintenance').length;
  const serviceable = serviceableRoomCount(today);
  const occupancy = serviceable ? Math.round(busy / serviceable * 100) : 0;
  const activeBookings = state.bookings.filter(b => !isCancelled(b) && normalizeStayStatus(b.status) !== 'checked_out');
  const arrivals = activeBookings.filter(b => b.checkIn === today && normalizeStayStatus(b.status) === 'confirmed');
  const departures = activeBookings.filter(b => addDaysISO(b.checkIn, b.days) === today && normalizeStayStatus(b.status) !== 'checked_out');
  const recent = getBookingRows().slice(0, 5);
  const bars = Array.from({ length: 7 }, (_, i) => {
    const day = addDaysISO(today, i - 3);
    const count = occupiedRoomCount(day);
    return { day, count, pct: serviceableRoomCount(day) ? Math.round(count / serviceableRoomCount(day) * 100) : 0 };
  });
  const revenue = paidRevenue();
  const debt = totalDebt();
  return `${pageHeading('ПАНЕЛЬ УПРАВЛЕНИЯ', 'Обзор гостиницы', `${state.hotel.name} · ${formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`, `<button class="btn btn-ghost" data-action="hotel-settings">Настройки объекта</button><button class="btn btn-primary" data-action="new-booking">＋ Новое бронирование</button>`)}
    <section class="hero-card"><div class="hero-tag">${state.hotel.isOpen ? '● ГОСТИНИЦА ОТКРЫТА' : '● ГОСТИНИЦА ЗАКРЫТА'}</div><div class="hero-copy"><span class="eyebrow">${esc(state.hotel.name.toUpperCase())} · ${esc(state.hotel.address)}</span><h2>Операционная картина<br>вашей гостиницы.</h2><p>Контролируйте номерной фонд, гостей, бронирования и платежи в единой системе.</p><div class="hero-actions"><button class="btn" data-view="rooms">Открыть номерной фонд →</button><span class="hero-meta">${free} свободно · ${busy} занято · ${maintenance} на обслуживании</span></div></div><div class="hero-art" aria-hidden="true"><svg viewBox="0 0 330 210"><path d="M25 194h280M48 194V94l68-42 68 42v100M184 194V69l54-32 54 32v125M66 194v-66h31v66M112 98h17v23h-17zM148 98h17v23h-17zM205 94h18v24h-18zM246 94h18v24h-18zM205 139h18v24h-18zM246 139h18v24h-18z"/></svg></div></section>
    <section class="kpi-grid">${statCard('Номерной фонд', activeRooms.length, `${free} свободно · ${busy} занято`, '▦')}${statCard('Загрузка сегодня', `${occupancy}%`, `${busy} занятых номеров`, '◔')}${statCard('Активные бронирования', activeBookings.length, `${arrivals.length} заездов сегодня`, '▣')}${statCard('Получено оплат', money(revenue), `${money(debt)} текущая задолженность`, '₸')}</section>
    <section class="dashboard-grid"><article class="panel"><div class="panel-head"><div><h3>Загрузка номерного фонда</h3><p>Занятость по дням с учётом бронирований</p></div><span class="legend-text">За 7 дней</span></div><div class="occupancy-summary"><strong>${occupancy}%</strong><span>загрузка сегодня</span></div><div class="chart-area">${bars.map(b => `<div class="chart-col" title="${esc(formatDate(b.day))}: ${b.count} ном."><div class="chart-bar primary" style="height:${b.pct}%"></div><div class="chart-bar secondary" style="height:${100 - b.pct}%"></div></div>`).join('')}</div><div class="chart-days">${bars.map(b => `<span>${esc(formatDate(b.day, { weekday: 'short' }))}</span>`).join('')}</div></article><article class="panel"><div class="panel-head"><div><h3>Требуют внимания</h3><p>Задачи администратора на сегодня</p></div><button class="view-all" data-action="notifications">Все уведомления →</button></div><div class="attention-list"><div class="attention-row"><span class="attention-icon">↗</span><div><strong>Заезды сегодня</strong><small>${arrivals.length} бронирований ожидают заезда</small></div><b>${arrivals.length}</b></div><div class="attention-row"><span class="attention-icon">↙</span><div><strong>Выезды сегодня</strong><small>${departures.length} гостей должны выехать</small></div><b>${departures.length}</b></div><div class="attention-row"><span class="attention-icon">₸</span><div><strong>Задолженность</strong><small>По активным бронированиям</small></div><b>${money(debt)}</b></div><div class="attention-row"><span class="attention-icon">!</span><div><strong>Регистрация</strong><small>${activeBookings.filter(b => !b.registered).length} анкет не завершено</small><b>${activeBookings.filter(b => !b.registered).length}</b></div></div></div></article></section>
    <section class="panel table-panel"><div class="panel-head"><div><h3>Последние бронирования</h3><p>Недавние операции по размещению</p></div><button class="view-all" data-view="bookings">Перейти к списку →</button></div>${renderBookingsTable(recent)}</section>
    <section class="quick-actions"><button class="quick-action" data-action="new-room"><span>＋</span><b>Добавить номер</b><small>Расширить номерной фонд</small></button><button class="quick-action" data-action="new-client"><span>♙</span><b>Добавить клиента</b><small>Создать карточку гостя</small></button><button class="quick-action" data-action="new-booking"><span>▣</span><b>Новое бронирование</b><small>Оформить проживание</small></button><button class="quick-action" data-action="export-json"><span>↓</span><b>Резервная копия</b><small>Сохранить данные системы</small></button></section>`;
}
function renderBookingsTable(rows) {
  if (!rows.length) return emptyState('Бронирований пока нет', 'Создайте первое бронирование, чтобы запись появилась в журнале.', '<button class="btn btn-primary" data-action="new-booking">Создать бронирование</button>');
  return `<div class="table-wrap"><table><thead><tr><th>КЛИЕНТ</th><th>НОМЕР</th><th>ПРОЖИВАНИЕ</th><th>ИТОГО</th><th>ОПЛАЧЕНО</th><th>СТАТУС</th><th></th></tr></thead><tbody>${rows.map(b => {
    const status = stayStatusLabel(b);
    return `<tr><td><div class="guest-cell"><span class="guest-mini">${esc(initials(b.clientName))}</span><span class="guest-name"><strong>${esc(b.clientName)}</strong><small>${esc(b.id)} · ${esc(b.phone)}</small></span></div></td><td>${esc(b.roomNumber)} · ${esc(b.roomType)}</td><td>${esc(formatDate(b.checkIn))} — ${esc(formatDate(addDaysISO(b.checkIn, b.days)))}</td><td><strong>${money(b.total)}</strong></td><td>${money(b.paid)}</td><td><span class="status-pill ${statusClass(status)}">${esc(status)}</span></td><td><button class="table-link" data-action="booking-details" data-id="${esc(b.id)}">Открыть</button></td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function renderRooms() {
  const active = state.rooms.filter(r => r.status !== 'archived');
  const visible = active.filter(r => {
    const status = roomStatus(r, roomDate);
    const query = roomSearch.trim().toLowerCase();
    return (roomFilter === 'all' || status === roomFilter) && (!query || `${r.number} ${r.type} ${r.floor}`.toLowerCase().includes(query));
  }).sort((a, b) => a.number - b.number);
  const free = availableRooms(roomDate, 1).length;
  const busy = occupiedRoomCount(roomDate);
  const maintenance = active.filter(r => r.status === 'maintenance').length;
  const icon = '<svg viewBox="0 0 120 70" aria-hidden="true"><path d="M10 54h100M18 54V34q0-7 7-7h70q7 0 7 7v20M18 40h84M25 27V18h26v9M69 27V18h26v9M18 54v7M102 54v7"/></svg>';
  return `${pageHeading('НОМЕРНОЙ ФОНД', 'Номера гостиницы', 'Добавляйте, редактируйте и обслуживайте номера. Доступность рассчитывается по датам.', `<button class="btn btn-ghost" data-action="export-rooms-csv">Экспорт списка</button><button class="btn btn-primary" data-action="new-room">＋ Добавить номер</button>`)}
    <div class="client-stats"><div class="client-stat"><span>Всего активных номеров</span><strong>${active.length}</strong></div><div class="client-stat"><span>Свободно на ${esc(formatDate(roomDate))}</span><strong class="metric-green">${free}</strong></div><div class="client-stat"><span>Занято / обслуживание</span><strong>${busy} / ${maintenance}</strong></div></div>
    <section class="panel table-panel"><div class="toolbar"><div class="search-box"><span>⌕</span><input id="room-search" type="search" placeholder="Номер, категория или этаж" value="${esc(roomSearch)}"></div><label class="toolbar-date"><span>Дата проверки</span><input id="room-date" type="date" value="${esc(roomDate)}"></label><select class="filter-select" id="room-filter"><option value="all" ${roomFilter === 'all' ? 'selected' : ''}>Все состояния</option><option value="free" ${roomFilter === 'free' ? 'selected' : ''}>Свободные</option><option value="busy" ${roomFilter === 'busy' ? 'selected' : ''}>Занятые</option><option value="maintenance" ${roomFilter === 'maintenance' ? 'selected' : ''}>На обслуживании</option></select></div>
    <div class="rooms-grid">${visible.length ? visible.map(r => {
      const status = roomStatus(r, roomDate);
      const label = roomStatusLabel(status);
      return `<article class="room-card room-card-enhanced"><div class="room-card-top"><div><div class="room-number">${esc(r.number)}</div><div class="room-kind">${esc(r.type)} · ${r.floor} этаж</div></div><span class="status-pill ${statusClass(label)}">${esc(label)}</span></div><div class="room-illustration">${icon}</div><div class="room-meta"><span>${r.beds} ${r.beds === 1 ? 'кровать' : 'кровати'}</span><span>${r.wifi ? 'Wi-Fi' : 'Без Wi-Fi'}</span></div><div class="room-price">${money(r.price)} <small>/ ночь</small></div>${r.notes ? `<p class="room-note">${esc(r.notes)}</p>` : ''}<div class="room-card-footer"><button class="room-action" data-action="room-details" data-room="${r.number}">Карточка номера ↗</button><button class="room-action" data-action="edit-room" data-room="${r.number}">Изменить</button></div><div class="room-card-secondary"><button data-action="toggle-room-status" data-room="${r.number}">${r.status === 'maintenance' ? 'Вернуть в эксплуатацию' : 'На обслуживание'}</button><button data-action="new-booking" data-room="${r.number}" ${status === 'free' ? '' : 'disabled'}>Забронировать</button></div></article>`;
    }).join('') : emptyState('Номера не найдены', 'Измените поиск или фильтр, либо добавьте новый номер.')}</div></section>
    <section class="panel archived-panel"><div class="panel-head"><div><h3>Архив номеров</h3><p>Скрытые из доступного номерного фонда номера с историей операций</p></div><strong>${state.rooms.filter(r => r.status === 'archived').length}</strong></div>${state.rooms.some(r => r.status === 'archived') ? `<div class="archived-list">${state.rooms.filter(r => r.status === 'archived').map(r => `<div><span>№ ${r.number} · ${esc(r.type)}</span><button data-action="restore-room" data-room="${r.number}">Восстановить</button></div>`).join('')}</div>` : '<p class="muted-copy">Архив пуст.</p>'}</section>`;
}
function renderBookings() {
  let rows = getBookingRows();
  if (bookingFilter === 'active') rows = rows.filter(b => !isCancelled(b) && normalizeStayStatus(b.status) !== 'checked_out');
  if (bookingFilter === 'pending') rows = rows.filter(b => !isCancelled(b) && (!b.registered || b.debt > 0));
  if (bookingFilter === 'checked-in') rows = rows.filter(b => normalizeStayStatus(b.status) === 'checked_in');
  if (bookingFilter === 'completed') rows = rows.filter(b => normalizeStayStatus(b.status) === 'checked_out');
  if (bookingFilter === 'cancelled') rows = rows.filter(isCancelled);
  if (bookingSearch.trim()) {
    const q = bookingSearch.toLocaleLowerCase('ru-RU');
    rows = rows.filter(b => `${b.clientName} ${b.id} ${b.roomNumber} ${b.phone} ${b.passport}`.toLocaleLowerCase('ru-RU').includes(q));
  }
  return `${pageHeading('ЖУРНАЛ ОПЕРАЦИЙ', 'Бронирования', 'Полный цикл брони: оформление, оплата, заселение, выезд и отмена.', `<button class="btn btn-ghost" data-action="export-bookings-csv">Экспорт CSV</button><button class="btn btn-primary" data-action="new-booking">＋ Новое бронирование</button>`)}
    <div class="client-stats"><div class="client-stat"><span>Всего записей</span><strong>${state.bookings.length}</strong></div><div class="client-stat"><span>Активные</span><strong>${state.bookings.filter(b => !isCancelled(b) && normalizeStayStatus(b.status) !== 'checked_out').length}</strong></div><div class="client-stat"><span>Задолженность</span><strong>${money(totalDebt())}</strong></div></div>
    <section class="panel table-panel"><div class="toolbar"><div class="search-box"><span>⌕</span><input id="booking-search" type="search" placeholder="Поиск по гостю, ID, телефону, номеру..." value="${esc(bookingSearch)}"></div><select class="filter-select" id="booking-filter"><option value="all" ${bookingFilter === 'all' ? 'selected' : ''}>Все бронирования</option><option value="active" ${bookingFilter === 'active' ? 'selected' : ''}>Активные</option><option value="pending" ${bookingFilter === 'pending' ? 'selected' : ''}>Ожидают действий</option><option value="checked-in" ${bookingFilter === 'checked-in' ? 'selected' : ''}>Заселённые</option><option value="completed" ${bookingFilter === 'completed' ? 'selected' : ''}>Завершённые</option><option value="cancelled" ${bookingFilter === 'cancelled' ? 'selected' : ''}>Отменённые</option></select></div>${renderBookingsTable(rows)}</section>`;
}
function clientBookingCount(client) { return state.bookings.filter(b => b.clientId === client.id || (b.passport && b.passport === client.passport) || (b.phone && b.phone === client.phone)).length; }
function renderClients() {
  let clients = [...state.clients].sort((a, b) => b.createdAt - a.createdAt);
  if (clientFilter === 'registered') clients = clients.filter(c => c.registered && !c.archived);
  if (clientFilter === 'unregistered') clients = clients.filter(c => !c.registered && !c.archived);
  if (clientFilter === 'archived') clients = clients.filter(c => c.archived);
  if (clientFilter === 'all') clients = clients.filter(c => !c.archived);
  if (clientSearch.trim()) {
    const q = clientSearch.toLocaleLowerCase('ru-RU');
    clients = clients.filter(c => `${c.name} ${c.phone} ${c.passport}`.toLocaleLowerCase('ru-RU').includes(q));
  }
  const allActive = state.clients.filter(c => !c.archived);
  return `${pageHeading('БАЗА ГОСТЕЙ', 'Клиенты', 'Самостоятельные карточки клиентов и их история проживания.', `<button class="btn btn-ghost" data-action="export-clients-csv">Экспорт CSV</button><button class="btn btn-primary" data-action="new-client">＋ Добавить клиента</button>`)}
    <div class="client-stats"><div class="client-stat"><span>Всего клиентов</span><strong>${allActive.length}</strong></div><div class="client-stat"><span>Зарегистрированы</span><strong>${allActive.filter(c => c.registered).length}</strong></div><div class="client-stat"><span>Бронирований клиентов</span><strong>${state.bookings.length}</strong></div></div>
    <section class="panel table-panel"><div class="toolbar"><div class="search-box"><span>⌕</span><input id="client-search" type="search" placeholder="Имя, телефон или документ" value="${esc(clientSearch)}"></div><select class="filter-select" id="client-filter"><option value="all" ${clientFilter === 'all' ? 'selected' : ''}>Активные клиенты</option><option value="registered" ${clientFilter === 'registered' ? 'selected' : ''}>Зарегистрированные</option><option value="unregistered" ${clientFilter === 'unregistered' ? 'selected' : ''}>Без регистрации</option><option value="archived" ${clientFilter === 'archived' ? 'selected' : ''}>Архив</option></select></div>${clients.length ? `<div class="table-wrap"><table><thead><tr><th>КЛИЕНТ</th><th>ТЕЛЕФОН</th><th>ВОЗРАСТ</th><th>ДОКУМЕНТ</th><th>БАЛАНС</th><th>РЕГИСТРАЦИЯ</th><th>БРОНИ</th><th></th></tr></thead><tbody>${clients.map(c => `<tr><td><div class="guest-cell"><span class="guest-mini">${esc(initials(c.name))}</span><span class="guest-name"><strong>${esc(c.name)}</strong><small>${esc(c.id)}</small></span></div></td><td>${esc(c.phone)}</td><td>${c.age}</td><td>${esc(c.passport)}</td><td>${money(c.balance)}</td><td><span class="status-pill ${c.registered ? 'status-confirmed' : 'status-pending'}">${c.registered ? 'Да' : 'Нет'}</span></td><td>${clientBookingCount(c)}</td><td><button class="table-link" data-action="client-details" data-client="${esc(c.id)}">Открыть</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('Клиенты не найдены', 'Добавьте клиента отдельно или измените фильтр.', '<button class="btn btn-primary" data-action="new-client">Добавить клиента</button>')}</section>`;
}
function renderAnalytics() {
  const from = analyticsFrom;
  const to = analyticsTo;
  const validRange = validISODate(from) && validISODate(to) && from <= to;
  const rows = validRange ? state.bookings.filter(b => b.checkIn >= from && b.checkIn <= to) : [];
  const active = rows.filter(b => !isCancelled(b) && normalizeStayStatus(b.status) !== 'checked_out');
  const paid = paidRevenue(rows);
  const debt = totalDebt(rows);
  const roomTypes = [...new Set(state.rooms.map(r => r.type))].map(type => ({ type, count: state.rooms.filter(r => r.type === type && r.status !== 'archived').length }));
  const totalRooms = Math.max(1, state.rooms.filter(r => r.status !== 'archived').length);
  return `${pageHeading('ПОКАЗАТЕЛИ И ОТЧЁТЫ', 'Аналитика', 'Финансовые и операционные показатели за выбранный период.', `<button class="btn btn-ghost" data-action="export-json">Резервная копия JSON</button><button class="btn btn-primary" data-action="export-bookings-csv">Отчёт CSV</button>`)}
    <section class="panel period-panel"><div><strong>Период отчёта</strong><small>По дате заезда бронирования</small></div><label class="field compact-field"><span>С</span><input id="analytics-from" type="date" value="${esc(from)}"></label><label class="field compact-field"><span>По</span><input id="analytics-to" type="date" value="${esc(to)}"></label><button class="btn btn-ghost" data-action="analytics-apply">Применить</button><button class="btn btn-text" data-action="analytics-reset">30 дней</button></section>
    ${validRange ? '' : '<div class="inline-error">Укажите корректный период: дата начала не должна быть позже даты окончания.</div>'}
    <div class="kpi-grid">${statCard('Бронирования за период', rows.length, `${active.length} активных`, '▣')}${statCard('Получено оплат', money(paid), 'Учтены поступления по выбранным броням', '₸')}${statCard('Задолженность', money(debt), 'По незакрытым бронированиям', '◷')}${statCard('Средняя стоимость', money(active.length ? active.reduce((s, b) => s + b.total, 0) / active.length : 0), 'Средняя сумма действующей брони', '↗')}</div>
    <div class="analytics-grid"><section class="panel"><div class="panel-head"><div><h3>Структура номерного фонда</h3><p>Активные номера по категориям</p></div></div><div class="progress-list">${roomTypes.length ? roomTypes.map(t => `<div class="progress-row"><span>${esc(t.type)}</span><div class="progress-track"><i style="width:${t.count / totalRooms * 100}%"></i></div><b>${t.count}</b></div>`).join('') : '<p class="muted-copy">Нет активных номеров.</p>'}</div></section><section class="panel"><div class="panel-head"><div><h3>Финансовая структура</h3><p>Фактически получено и ожидается к оплате</p></div></div><div class="bar-chart"><div class="bar-group"><i class="dark" style="height:${paid + debt ? paid / (paid + debt) * 100 : 0}%"></i><small>Оплачено</small><b>${money(paid)}</b></div><div class="bar-group"><i style="height:${paid + debt ? debt / (paid + debt) * 100 : 0}%"></i><small>Долг</small><b>${money(debt)}</b></div></div></section></div>
    <section class="panel data-tools"><div class="panel-head"><div><h3>Управление данными</h3><p>Создание резервной копии, восстановление или перенос базы между браузерами.</p></div><span class="status-pill status-confirmed">${state.rooms.length} ном. · ${state.clients.length} клиентов · ${state.bookings.length} броней</span></div><div class="data-actions"><button class="btn btn-primary" data-action="export-json">Скачать резервную копию</button><button class="btn btn-ghost" data-action="import-json">Импортировать копию</button><button class="btn btn-ghost" data-action="export-clients-csv">Экспорт клиентов CSV</button><button class="btn btn-ghost" data-action="export-rooms-csv">Экспорт номеров CSV</button><button class="btn btn-danger" data-action="restore-demo">Восстановить демо-данные</button></div></section>`;
}
function renderSettings() {
  return `${pageHeading('КОНФИГУРАЦИЯ', 'Настройки гостиницы', 'Основные сведения и параметры работы системы.', `<button class="btn btn-ghost" data-action="export-json">Резервная копия ↓</button>`)}
    <div class="settings-grid"><section class="panel"><div class="panel-head"><div><h3>Информация об объекте</h3><p>Эти данные используются в сводке и документах.</p></div></div><form data-form="hotel" id="hotel-settings-form"><div class="form-grid"><label class="field span-2"><span>Название гостиницы *</span><input name="name" required maxlength="80" value="${esc(state.hotel.name)}"></label><label class="field span-2"><span>Адрес *</span><input name="address" required maxlength="140" value="${esc(state.hotel.address)}"></label><label class="field"><span>Телефон *</span><input name="phone" required maxlength="32" value="${esc(state.hotel.phone)}"></label><label class="field"><span>Категория</span><select name="category"><option ${state.hotel.category === 'A' ? 'selected' : ''}>A</option><option ${state.hotel.category === 'B' ? 'selected' : ''}>B</option><option ${state.hotel.category === 'C' ? 'selected' : ''}>C</option></select></label><label class="field"><span>Рейтинг (0–5)</span><input name="rating" type="number" min="0" max="5" step="0.1" value="${state.hotel.rating}"></label><label class="check-field span-2"><input type="checkbox" name="isOpen" ${state.hotel.isOpen ? 'checked' : ''}><span class="fake-check"></span><span><strong>Гостиница работает</strong><small>При закрытом статусе новые бронирования запрещены.</small></span></label></div><div class="form-error" data-error="hotel"></div><div class="modal-actions"><button class="btn btn-primary" type="submit">Сохранить настройки</button></div></form></section>
    <section class="panel"><div class="panel-head"><div><h3>Параметры системы</h3><p>Учебная конфигурация.</p></div></div><div class="settings-fact"><span>Минимальный возраст бронирования</span><strong>${MIN_AGE} лет</strong></div><div class="settings-fact"><span>Валюта</span><strong>Казахстанский тенге (₸)</strong></div><div class="settings-fact"><span>Хранение информации</span><strong>Локально в браузере</strong></div><div class="settings-fact"><span>Активных номеров</span><strong>${state.rooms.filter(r => r.status !== 'archived').length}</strong></div><div class="settings-fact"><span>Карточек клиентов</span><strong>${state.clients.length}</strong></div><div class="settings-fact"><span>История бронирований</span><strong>${state.bookings.length}</strong></div><p class="notice-text">Не используйте реальные паспортные данные в этой демонстрационной версии. Для производственной системы необходимы сервер, база данных, авторизация и разграничение доступа.</p></section></div>`;
}

function openModal(title, subtitle, body, options = {}) {
  modalRoot.innerHTML = `<div class="modal-backdrop show" data-modal-backdrop><section class="modal ${options.wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="dynamic-modal-title"><div class="modal-head"><div><span class="eyebrow">${esc(options.eyebrow || 'HOTEL ONE')}</span><h2 id="dynamic-modal-title">${esc(title)}</h2><p>${esc(subtitle || '')}</p></div><button class="modal-close" data-action="close-modal" aria-label="Закрыть">×</button></div>${body}</section></div>`;
  document.body.style.overflow = 'hidden';
  const first = modalRoot.querySelector('input:not([type="hidden"]),select,button');
  if (first) setTimeout(() => first.focus(), 30);
}
function closeModal() { modalRoot.innerHTML = ''; document.body.style.overflow = ''; }
function formError(form, message) {
  const node = form.querySelector('[data-form-error]');
  if (node) node.textContent = message;
  else showToast(message);
}
function field(name, label, value = '', type = 'text', extra = '') {
  return `<label class="field"><span>${esc(label)}</span><input name="${esc(name)}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}
function openRoomForm(number = null) {
  const room = number == null ? null : state.rooms.find(r => r.number === Number(number));
  if (number != null && !room) return showToast('Номер не найден.');
  const isEdit = Boolean(room);
  const body = `<form data-form="room"><div class="form-grid">${field('number', 'Номер комнаты *', room?.number ?? '', 'number', 'required min="1" max="99999"')}
    <label class="field"><span>Категория *</span><select name="type"><option ${room?.type === 'Standard' ? 'selected' : ''}>Standard</option><option ${room?.type === 'Deluxe' ? 'selected' : ''}>Deluxe</option><option ${room?.type === 'Lux' ? 'selected' : ''}>Lux</option><option ${room && !['Standard','Deluxe','Lux'].includes(room.type) ? 'selected' : ''} value="${esc(room?.type || 'Suite')}">${esc(room?.type || 'Suite')}</option></select></label>
    ${field('price', 'Стоимость за ночь, ₸ *', room?.price ?? '', 'number', 'required min="1" max="1000000000000" step="1"')}${field('floor', 'Этаж *', room?.floor ?? 1, 'number', 'required min="0" max="300"')}${field('beds', 'Количество кроватей *', room?.beds ?? 1, 'number', 'required min="1" max="20"')}
    <label class="field"><span>Состояние</span><select name="status"><option value="active" ${!room || room.status === 'active' ? 'selected' : ''}>Доступен</option><option value="maintenance" ${room?.status === 'maintenance' ? 'selected' : ''}>На обслуживании</option></select></label>
    <label class="check-field span-2"><input name="wifi" type="checkbox" ${room?.wifi !== false ? 'checked' : ''}><span class="fake-check"></span><span><strong>Wi-Fi включён</strong><small>Удобство входит в описание номера.</small></span></label>
    <label class="field span-2"><span>Примечание</span><textarea name="notes" rows="3" maxlength="300" placeholder="Например, вид на город, дополнительное оборудование...">${esc(room?.notes || '')}</textarea></label></div><div class="form-error" data-form-error></div><div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button><button type="submit" class="btn btn-primary">${isEdit ? 'Сохранить изменения' : 'Добавить номер'}</button></div><input type="hidden" name="originalNumber" value="${room?.number ?? ''}"></form>`;
  openModal(isEdit ? `Редактирование номера ${room.number}` : 'Добавить номер', 'Заполните параметры номерного фонда.', body, { wide: true, eyebrow: 'НОМЕРНОЙ ФОНД' });
}
function openClientForm(id = null) {
  const client = id ? state.clients.find(c => c.id === id) : null;
  if (id && !client) return showToast('Клиент не найден.');
  const body = `<form data-form="client"><div class="form-grid">${field('name', 'ФИО клиента *', client?.name || '', 'text', 'required minlength="2" maxlength="100"')}${field('age', 'Возраст *', client?.age || MIN_AGE, 'number', `required min="${MIN_AGE}" max="120"`)}${field('phone', 'Телефон *', client?.phone || '', 'tel', 'required maxlength="30" placeholder="+7 700 000 00 00"')}${field('passport', 'Документ (тестовые данные) *', client?.passport || '', 'text', 'required maxlength="40"')}${field('balance', 'Баланс клиента, ₸', client?.balance ?? 0, 'number', 'min="0" max="1000000000000" step="1"')}
    <label class="check-field span-2"><input type="checkbox" name="registered" ${client?.registered !== false ? 'checked' : ''}><span class="fake-check"></span><span><strong>Клиент зарегистрирован</strong><small>Статус анкеты гостя.</small></span></label><label class="field span-2"><span>Примечание</span><textarea name="notes" rows="3" maxlength="300">${esc(client?.notes || '')}</textarea></label></div><div class="form-error" data-form-error></div><div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button><button type="submit" class="btn btn-primary">${client ? 'Сохранить клиента' : 'Создать карточку клиента'}</button></div><input type="hidden" name="id" value="${esc(client?.id || '')}"></form>`;
  openModal(client ? 'Редактировать клиента' : 'Новый клиент', 'Карточка клиента хранится отдельно от бронирований.', body, { wide: true, eyebrow: 'БАЗА КЛИЕНТОВ' });
}
function roomSelectOptions(checkIn, nights, excludeId, selectedRoom) {
  const available = availableRooms(checkIn, nights, excludeId);
  const allRooms = state.rooms.filter(r => r.status !== 'archived');
  let choices = available.map(r => `<option value="${r.number}" ${Number(selectedRoom) === r.number ? 'selected' : ''}>№ ${r.number} · ${esc(r.type)} · ${money(r.price)}/ночь</option>`).join('');
  if (selectedRoom && !available.some(r => r.number === Number(selectedRoom))) {
    const current = allRooms.find(r => r.number === Number(selectedRoom));
    if (current) choices = `<option value="${current.number}" selected>№ ${current.number} · ${esc(current.type)} · текущий номер</option>` + choices;
  }
  return { html: choices, count: available.length };
}
function openBookingForm(id = null, preferredRoom = null) {
  const booking = id ? state.bookings.find(b => b.id === id) : null;
  if (id && (!booking || isCancelled(booking) || ['checked_in','checked_out'].includes(normalizeStayStatus(booking.status)))) return showToast('Это бронирование уже нельзя редактировать.');
  if (!id && !state.hotel.isOpen) return showToast('Гостиница закрыта. Новые бронирования не принимаются.');
  const isEdit = Boolean(booking);
  const client = booking ? state.clients.find(c => c.id === booking.clientId) : null;
  const checkIn = booking?.checkIn || todayISO();
  const nights = booking?.days || 2;
  const currentRoom = booking?.roomNumber ?? preferredRoom;
  const select = roomSelectOptions(checkIn, nights, booking?.id || null, currentRoom);
  const clientOptions = state.clients.filter(c => !c.archived).map(c => `<option value="${esc(c.id)}" ${c.id === booking?.clientId ? 'selected' : ''}>${esc(c.name)} · ${esc(c.phone)}</option>`).join('');
  const body = `<form data-form="booking" data-edit-id="${esc(booking?.id || '')}"><div class="form-section-title"><span>01</span><div><strong>Данные клиента</strong><small>Можно выбрать клиента из базы или создать нового автоматически</small></div></div>
    <div class="form-grid"><label class="field span-2"><span>Выбрать существующего клиента</span><select name="clientId"><option value="">＋ Новый клиент</option>${clientOptions}</select></label>
    ${field('clientName', 'ФИО клиента *', booking?.clientName || client?.name || '', 'text', 'required maxlength="100"')}${field('age', 'Возраст *', booking?.age || client?.age || MIN_AGE, 'number', `required min="${MIN_AGE}" max="120"`)}${field('phone', 'Телефон *', booking?.phone || client?.phone || '', 'tel', 'required maxlength="30"')}${field('passport', 'Документ (тестовые данные) *', booking?.passport || client?.passport || '', 'text', 'required maxlength="40"')}${field('balance', 'Баланс клиента, ₸', booking?.balance ?? client?.balance ?? 0, 'number', 'min="0" max="1000000000000" step="1"')}
    <label class="check-field span-2"><input name="registered" type="checkbox" ${(booking?.registered ?? client?.registered ?? true) ? 'checked' : ''}><span class="fake-check"></span><span><strong>Клиент зарегистрирован</strong><small>Можно завершить регистрацию позже из карточки бронирования.</small></span></label></div>
    <div class="form-section-title section-gap"><span>02</span><div><strong>Параметры проживания</strong><small>Выберите номер и точный период проживания</small></div></div>
    <div class="form-grid"><label class="field span-2"><span>Номер *</span><select name="roomNumber" required>${select.html || '<option value="">Нет свободных номеров</option>'}</select></label><label class="field"><span>Дата заезда *</span><input name="checkIn" type="date" min="${todayISO()}" value="${esc(checkIn)}" required></label>${field('days', 'Количество ночей *', nights, 'number', 'required min="1" max="365"')}${field('discount', 'Скидка, %', booking?.discount || 0, 'number', 'min="0" max="100" step="0.1"')}${isEdit ? '' : field('initialPayment', 'Первоначальная оплата, ₸', 0, 'number', 'min="0" max="1000000000000" step="1"')}</div>
    <div class="price-preview"><div><span>Предварительная стоимость</span><small data-price-detail>${nights} ночи · скидка ${booking?.discount || 0}%</small></div><strong data-price-total>${money(booking?.total || 0)}</strong></div><div class="form-error" data-form-error></div><div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button><button type="submit" class="btn btn-primary">${isEdit ? 'Сохранить бронирование' : 'Создать бронирование'}</button></div></form>`;
  openModal(isEdit ? `Редактировать ${booking.id}` : 'Новое бронирование', 'Проверьте доступность номера и финансовые параметры.', body, { wide: true, eyebrow: 'БРОНИРОВАНИЕ' });
  const bookingForm = modalRoot.querySelector('form[data-form="booking"]');
  if (bookingForm) updateBookingModalRooms(bookingForm);
  updateBookingModalPrice();
}
function updateBookingModalRooms(form) {
  const date = form.elements.checkIn.value;
  const nights = Number(form.elements.days.value);
  const excludeId = form.dataset.editId || null;
  const selected = Number(form.elements.roomNumber.value);
  const { html, count } = roomSelectOptions(date, nights, excludeId, selected);
  form.elements.roomNumber.innerHTML = html || '<option value="">Нет доступных номеров</option>';
  if (selected && [...form.elements.roomNumber.options].some(o => Number(o.value) === selected)) form.elements.roomNumber.value = String(selected);
  else if (form.elements.roomNumber.options.length) form.elements.roomNumber.selectedIndex = 0;
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = !count && !form.dataset.editId;
  if (!count && !form.dataset.editId) formError(form, 'На выбранные даты нет свободных номеров. Измените дату или количество ночей.');
  else formError(form, '');
  updateBookingModalPrice();
}
function updateBookingModalPrice() {
  const form = modalRoot.querySelector('form[data-form="booking"]');
  if (!form) return;
  const room = state.rooms.find(r => r.number === Number(form.elements.roomNumber.value));
  const nights = Math.max(1, Number(form.elements.days.value) || 1);
  const discount = Math.max(0, Math.min(100, Number(form.elements.discount.value) || 0));
  const total = room ? roundMoney(room.price * nights * (1 - discount / 100)) : 0;
  const price = form.querySelector('[data-price-total]');
  const detail = form.querySelector('[data-price-detail]');
  if (price) price.textContent = money(total);
  if (detail) detail.textContent = `${nights} ноч. · ${discount}% скидка · ${room ? money(room.price) + '/ночь' : 'номер не выбран'}`;
}
function openPaymentForm(bookingId) {
  const b = state.bookings.find(x => x.id === bookingId);
  if (!b || isCancelled(b) || Number(b.debt) <= 0) return showToast('Для этой записи нет задолженности к оплате.');
  const body = `<form data-form="payment" data-booking-id="${esc(b.id)}"><div class="payment-summary"><span>Остаток к оплате</span><strong>${money(b.debt)}</strong><small>Общая сумма ${money(b.total)} · внесено ${money(b.paid)}</small></div><div class="form-grid">${field('amount', 'Сумма поступления, ₸ *', b.debt || '', 'number', 'required min="1" max="1000000000000" step="1"')}<label class="field"><span>Способ оплаты</span><select name="method"><option>Наличные</option><option>Банковская карта</option><option>Банковский перевод</option><option>Другое</option></select></label><label class="field span-2"><span>Комментарий</span><input name="note" maxlength="160" placeholder="Необязательно"></label></div><div class="form-error" data-form-error></div><div class="modal-actions"><button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button><button class="btn btn-primary" type="submit">Зафиксировать оплату</button></div></form>`;
  openModal('Добавить оплату', `Бронирование ${b.id}`, body, { eyebrow: 'ФИНАНСОВЫЕ ОПЕРАЦИИ' });
}

function showRoomDetails(number) {
  const room = state.rooms.find(r => r.number === Number(number));
  if (!room) return showToast('Номер не найден.');
  const history = getBookingRows(state.bookings.filter(b => Number(b.roomNumber) === Number(room.number))).slice(0, 8);
  const status = roomStatus(room, roomDate);
  const body = `<div class="detail-facts"><div><small>СОСТОЯНИЕ НА ${esc(formatDate(roomDate).toUpperCase())}</small><span class="status-pill ${statusClass(roomStatusLabel(status))}">${roomStatusLabel(status)}</span></div><div><small>КАТЕГОРИЯ</small><strong>${esc(room.type)}</strong></div><div><small>СТОИМОСТЬ ЗА НОЧЬ</small><strong>${money(room.price)}</strong></div><div><small>ЭТАЖ / КРОВАТИ</small><strong>${room.floor} / ${room.beds}</strong></div><div><small>WI-FI</small><strong>${room.wifi ? 'Есть' : 'Нет'}</strong></div><div><small>СТАТУС УПРАВЛЕНИЯ</small><strong>${room.status === 'maintenance' ? 'Обслуживание' : room.status === 'archived' ? 'Архив' : 'Активен'}</strong></div></div>${room.notes ? `<p class="detail-note">${esc(room.notes)}</p>` : ''}<section class="history-section"><h3>История бронирований номера</h3>${history.length ? `<div class="mini-history">${history.map(b => `<div><span><b>${esc(b.clientName)}</b><small>${formatDate(b.checkIn)} – ${formatDate(addDaysISO(b.checkIn,b.days))}</small></span><span class="status-pill ${statusClass(stayStatusLabel(b))}">${esc(stayStatusLabel(b))}</span><button class="table-link" data-action="booking-details" data-id="${esc(b.id)}">Открыть</button></div>`).join('')}</div>` : '<p class="muted-copy">Истории бронирований пока нет.</p>'}</section><div class="modal-actions"><button class="btn btn-danger" data-action="delete-room" data-room="${room.number}">Удалить / архивировать</button><button class="btn btn-ghost" data-action="toggle-room-status" data-room="${room.number}">${room.status === 'maintenance' ? 'Вернуть в эксплуатацию' : 'На обслуживание'}</button><button class="btn btn-ghost" data-action="edit-room" data-room="${room.number}">Редактировать</button><button class="btn btn-primary" data-action="close-modal">Готово</button></div>`;
  openModal(`Номер ${room.number}`, `${room.type} · ${room.floor} этаж`, body, { wide: true, eyebrow: 'КАРТОЧКА НОМЕРА' });
}
function showClientDetails(clientId) {
  const c = state.clients.find(x => x.id === clientId);
  if (!c) return showToast('Клиент не найден.');
  const history = getBookingRows(state.bookings.filter(b => b.clientId === c.id || (b.passport && b.passport === c.passport))).slice(0, 10);
  const body = `<div class="detail-facts"><div><small>ФИО</small><strong>${esc(c.name)}</strong></div><div><small>ВОЗРАСТ</small><strong>${c.age} лет</strong></div><div><small>ТЕЛЕФОН</small><strong>${esc(c.phone)}</strong></div><div><small>ДОКУМЕНТ (ТЕСТ)</small><strong>${esc(c.passport)}</strong></div><div><small>БАЛАНС</small><strong>${money(c.balance)}</strong></div><div><small>РЕГИСТРАЦИЯ</small><strong>${c.registered ? 'Зарегистрирован' : 'Не зарегистрирован'}</strong></div><div><small>СОСТОЯНИЕ КАРТОЧКИ</small><strong>${c.archived ? 'В архиве' : 'Активна'}</strong></div></div>${c.notes ? `<p class="detail-note">${esc(c.notes)}</p>` : ''}<section class="history-section"><h3>История проживаний и бронирований</h3>${history.length ? `<div class="mini-history">${history.map(b => `<div><span><b>${esc(b.id)} · № ${b.roomNumber}</b><small>${formatDate(b.checkIn)} – ${formatDate(addDaysISO(b.checkIn,b.days))} · ${money(b.total)}</small></span><span class="status-pill ${statusClass(stayStatusLabel(b))}">${esc(stayStatusLabel(b))}</span><button class="table-link" data-action="booking-details" data-id="${esc(b.id)}">Открыть</button></div>`).join('')}</div>` : '<p class="muted-copy">У клиента пока нет бронирований.</p>'}</section><div class="modal-actions">${c.archived ? `<button class="btn btn-primary" data-action="restore-client" data-client="${esc(c.id)}">Восстановить</button>` : `<button class="btn btn-danger" data-action="delete-client" data-client="${esc(c.id)}">Удалить / архивировать</button><button class="btn btn-ghost" data-action="new-booking-for-client" data-client="${esc(c.id)}">Создать бронь</button>`}<button class="btn btn-ghost" data-action="edit-client" data-client="${esc(c.id)}">Редактировать</button><button class="btn btn-primary" data-action="close-modal">Готово</button></div>`;
  openModal(c.name, `${c.id} · карточка клиента`, body, { wide: true, eyebrow: 'КЛИЕНТ' });
}
function showBookingDetails(id) {
  const b = state.bookings.find(x => x.id === id);
  if (!b) return showToast('Бронирование не найдено.');
  const status = stayStatusLabel(b);
  const operational = normalizeStayStatus(b.status);
  const checkout = addDaysISO(b.checkIn, b.days);
  const canEdit = !['checked_in','checked_out','cancelled'].includes(operational);
  const actions = [];
  if (!isCancelled(b) && Number(b.debt) > 0) actions.push(`<button class="btn btn-primary" data-action="add-payment" data-id="${esc(b.id)}">＋ Добавить оплату</button>`);
  if (!b.registered && !isCancelled(b) && operational !== 'checked_out') actions.push(`<button class="btn btn-ghost" data-action="mark-registered" data-id="${esc(b.id)}">Завершить регистрацию</button>`);
  if (operational === 'confirmed' && b.registered && b.checkIn <= todayISO() && checkout > todayISO()) actions.push(`<button class="btn btn-ghost" data-action="check-in" data-id="${esc(b.id)}">Заселить гостя</button>`);
  if (operational === 'checked_in') actions.push(`<button class="btn btn-ghost" data-action="check-out" data-id="${esc(b.id)}">Оформить выезд</button>`);
  if (canEdit) actions.push(`<button class="btn btn-ghost" data-action="edit-booking" data-id="${esc(b.id)}">Редактировать бронь</button>`);
  if (operational === 'confirmed') actions.push(`<button class="btn btn-danger" data-action="cancel-booking" data-id="${esc(b.id)}">Отменить бронь</button>`);
  const payments = (b.paymentHistory || []).slice().sort((a, c) => c.date - a.date);
  const body = `<div class="detail-status-row"><span class="status-pill ${statusClass(status)}">${esc(status)}</span><span>Создано ${esc(new Date(b.createdAt).toLocaleString('ru-RU'))}</span></div><div class="detail-facts"><div><small>КЛИЕНТ</small><strong>${esc(b.clientName)}</strong><span>${esc(b.phone)} · ${b.age} лет</span><span>Документ: ${esc(b.passport)}</span><span>${b.registered ? 'Регистрация завершена' : 'Регистрация не завершена'}</span></div><div><small>ПРОЖИВАНИЕ</small><strong>Номер ${esc(b.roomNumber)} · ${esc(b.roomType)}</strong><span>Заезд: ${formatDate(b.checkIn, {day:'numeric',month:'long',year:'numeric'})}</span><span>Выезд: ${formatDate(checkout, {day:'numeric',month:'long',year:'numeric'})}</span><span>${b.days} ноч. · ${money(b.pricePerNight)} / ночь</span></div></div><div class="details-finance"><div><span>Стоимость без скидки</span><strong>${money(b.pricePerNight * b.days)}</strong></div><div><span>Скидка</span><strong>${b.discount}%</strong></div><div><span>Итого</span><strong>${money(b.total)}</strong></div><div><span>Получено</span><strong>${money(b.paid)}</strong></div><div><span>Задолженность</span><strong>${money(isCancelled(b) ? 0 : b.debt)}</strong></div><div><span>Переплата</span><strong>${money(b.overpayment)}</strong></div></div><section class="history-section"><h3>История платежей</h3>${payments.length ? `<div class="mini-history">${payments.map(p => `<div><span><b>${money(p.amount)} · ${esc(p.method)}</b><small>${esc(new Date(p.date).toLocaleString('ru-RU'))}${p.note ? ' · ' + esc(p.note) : ''}</small></span></div>`).join('')}</div>` : '<p class="muted-copy">Платежей пока нет.</p>'}</section>${b.notes ? `<p class="detail-note">${esc(b.notes)}</p>` : ''}<div class="modal-actions wrap-actions">${actions.join('')}<button class="btn btn-ghost" data-action="print-booking" data-id="${esc(b.id)}">Печать</button><button class="btn btn-ghost" data-action="close-modal">Закрыть</button></div>`;
  openModal(b.id, `${state.hotel.name} · подробная карточка`, body, { wide: true, eyebrow: 'БРОНИРОВАНИЕ' });
}

function saveRoom(form) {
  const data = new FormData(form);
  const number = Number(data.get('number'));
  const original = String(data.get('originalNumber') || '');
  const price = Number(data.get('price'));
  const floor = Number(data.get('floor'));
  const beds = Number(data.get('beds'));
  const type = String(data.get('type') || '').trim();
  if (!Number.isInteger(number) || number < 1 || number > 99999 || !Number.isFinite(price) || price <= 0 || price > MAX_MONEY || !Number.isInteger(floor) || floor < 0 || !Number.isInteger(beds) || beds < 1 || beds > 20 || !type) return formError(form, 'Проверьте номер, категорию, цену, этаж и количество кроватей.');
  const duplicate = state.rooms.find(r => r.number === number && String(r.number) !== original);
  if (duplicate) return formError(form, `Номер ${number} уже существует.`);
  const existing = original ? state.rooms.find(r => r.number === Number(original)) : null;
  if (existing && Number(original) !== number && activeBookingsForRoom(Number(original)).length) return formError(form, 'Нельзя изменить номер комнаты: в истории есть бронирования. Создайте новый номер и архивируйте старый.');
  const nextStatus = data.get('status') === 'maintenance' ? 'maintenance' : 'active';
  if (existing && nextStatus === 'maintenance' && existing.status !== 'maintenance') {
    const futureReservations = activeBookingsForRoom(existing.number).filter(b => addDaysISO(b.checkIn, b.days) > todayISO());
    if (futureReservations.length && !confirm('У номера есть текущие или будущие бронирования. Статус обслуживания запретит новые брони, но не отменит существующие. Продолжить?')) return;
  }
  const record = { number, type, price: roundMoney(price), floor, beds, wifi: data.get('wifi') === 'on', status: nextStatus, notes: String(data.get('notes') || '').trim() };
  if (existing) Object.assign(existing, record); else state.rooms.push(record);
  saveState(); closeModal(); renderView(); showToast(existing ? `Номер ${number} обновлён` : `Номер ${number} добавлен`);
}
function deleteRoom(number) {
  const room = state.rooms.find(r => r.number === Number(number));
  if (!room) return showToast('Номер не найден.');
  const history = state.bookings.filter(b => Number(b.roomNumber) === Number(room.number));
  const activeStays = history.filter(b => !isCancelled(b) && normalizeStayStatus(b.status) !== 'checked_out' && addDaysISO(b.checkIn, b.days) > todayISO());
  if (activeStays.length) return showToast('Нельзя архивировать номер: по нему есть текущие или будущие бронирования. Сначала завершите проживание или перенесите брони.');
  if (history.length) {
    if (!confirm(`У номера ${room.number} есть история бронирований. Переместить его в архив? История останется сохранена.`)) return;
    room.status = 'archived'; saveState(); closeModal(); renderView(); showToast(`Номер ${room.number} архивирован.`);
  } else {
    if (!confirm(`Удалить номер ${room.number}?`)) return;
    state.rooms = state.rooms.filter(r => r.number !== room.number); saveState(); closeModal(); renderView(); showToast(`Номер ${room.number} удалён.`);
  }
}
function toggleRoomStatus(number) {
  const room = state.rooms.find(r => r.number === Number(number));
  if (!room) return showToast('Номер не найден.');
  if (room.status === 'archived') return showToast('Сначала восстановите номер из архива.');
  if (room.status === 'maintenance') room.status = 'active';
  else {
    const hasFuture = activeBookingsForRoom(room.number).some(b => addDaysISO(b.checkIn, b.days) > todayISO());
    if (hasFuture && !confirm('У номера есть активные бронирования. Перевести его на обслуживание? Это не отменит уже созданные брони, но запретит новые.')) return;
    room.status = 'maintenance';
  }
  saveState(); closeModal(); renderView(); showToast(room.status === 'maintenance' ? 'Номер переведён на обслуживание.' : 'Номер возвращён в эксплуатацию.');
}
function restoreRoom(number) {
  const room = state.rooms.find(r => r.number === Number(number));
  if (!room || room.status !== 'archived') return;
  room.status = 'active'; saveState(); renderView(); showToast(`Номер ${number} восстановлен.`);
}
function saveClient(form) {
  const d = new FormData(form);
  const id = String(d.get('id') || '');
  const name = String(d.get('name') || '').trim();
  const age = Number(d.get('age'));
  const phone = String(d.get('phone') || '').trim();
  const passport = String(d.get('passport') || '').trim();
  const balance = Number(d.get('balance') || 0);
  if (name.length < 2 || !phone || !passport) return formError(form, 'Заполните ФИО, телефон и тестовый номер документа.');
  if (!Number.isInteger(age) || age < MIN_AGE || age > 120) return formError(form, `Возраст клиента должен быть от ${MIN_AGE} до 120 лет.`);
  if (!Number.isFinite(balance) || balance < 0 || balance > MAX_MONEY) return formError(form, 'Укажите корректный баланс клиента.');
  const duplicate = state.clients.find(c => c.id !== id && (c.phone === phone || c.passport.toLowerCase() === passport.toLowerCase()));
  if (duplicate) return formError(form, `Клиент с таким телефоном или документом уже существует: ${duplicate.name}.`);
  const record = { name, age, phone, passport, balance: roundMoney(balance), registered: d.get('registered') === 'on', notes: String(d.get('notes') || '').trim(), archived: false };
  let client = state.clients.find(c => c.id === id);
  if (client) Object.assign(client, record);
  else state.clients.push({ id: makeId('CL'), ...record, createdAt: Date.now() });
  const target = state.clients.find(c => c.id === id) || state.clients[state.clients.length - 1];
  // Обновляем снимки клиента в уже существующих бронированиях, не меняя их финансовые данные.
  state.bookings.filter(b => b.clientId === target.id).forEach(b => Object.assign(b, { clientName: target.name, age: target.age, phone: target.phone, passport: target.passport, registered: target.registered, balance: target.balance }));
  saveState(); closeModal(); renderView(); showToast(client ? 'Карточка клиента обновлена.' : 'Клиент добавлен в базу.');
}
function deleteClient(id) {
  const client = state.clients.find(c => c.id === id);
  if (!client) return;
  if (clientBookingCount(client)) {
    if (!confirm(`У клиента ${client.name} есть история бронирований. Переместить карточку в архив?`)) return;
    client.archived = true; saveState(); closeModal(); renderView(); showToast('Карточка клиента архивирована.');
  } else {
    if (!confirm(`Удалить клиента ${client.name}?`)) return;
    state.clients = state.clients.filter(c => c.id !== id); saveState(); closeModal(); renderView(); showToast('Клиент удалён.');
  }
}
function validateBookingData(data, form, excludeId = null) {
  const name = String(data.get('clientName') || '').trim();
  const age = Number(data.get('age'));
  const phone = String(data.get('phone') || '').trim();
  const passport = String(data.get('passport') || '').trim();
  const room = state.rooms.find(r => r.number === Number(data.get('roomNumber')));
  const checkIn = String(data.get('checkIn') || '');
  const days = Number(data.get('days'));
  const discount = Number(data.get('discount') || 0);
  const paid = Number(data.get('initialPayment') || 0);
  const balance = Number(data.get('balance') || 0);
  if (name.length < 2 || !phone || !passport) return formError(form, 'Заполните ФИО, телефон и тестовый номер документа.'), null;
  if (!Number.isInteger(age) || age < MIN_AGE || age > 120) return formError(form, `Возраст для бронирования — от ${MIN_AGE} до 120 лет.`), null;
  if (!validISODate(checkIn) || checkIn < todayISO()) return formError(form, 'Дата заезда должна быть сегодня или в будущем.'), null;
  if (!Number.isInteger(days) || days < 1 || days > 365 || !Number.isFinite(discount) || discount < 0 || discount > 100 || !Number.isFinite(balance) || balance < 0 || balance > MAX_MONEY || (!excludeId && (!Number.isFinite(paid) || paid < 0 || paid > MAX_MONEY))) return formError(form, 'Проверьте ночи, скидку и денежные значения.'), null;
  if (!state.hotel.isOpen) return formError(form, 'Нельзя оформить бронирование: гостиница закрыта.'), null;
  if (!room || !isRoomAvailable(room, checkIn, days, excludeId)) return formError(form, 'Номер недоступен на выбранный период. Измените даты или номер.'), null;
  const selectedClientId = String(data.get('clientId') || '');
  const duplicate = state.clients.find(c => (c.passport.toLowerCase() === passport.toLowerCase() || c.phone === phone) && c.id !== selectedClientId);
  if (duplicate) return formError(form, `Клиент уже есть в базе: ${duplicate.name}. Выберите существующую карточку.`), null;
  return { name, age, phone, passport, room, checkIn, days, discount, paid, balance, registered: data.get('registered') === 'on', selectedClientId: String(data.get('clientId') || '') };
}
function saveBooking(form) {
  const data = new FormData(form);
  const editId = form.dataset.editId || '';
  const existing = editId ? state.bookings.find(b => b.id === editId) : null;
  const values = validateBookingData(data, form, editId || null);
  if (!values) return;
  let client = values.selectedClientId ? state.clients.find(c => c.id === values.selectedClientId) : null;
  if (client) {
    Object.assign(client, { name: values.name, age: values.age, phone: values.phone, passport: values.passport, balance: values.balance, registered: values.registered });
  } else {
    client = state.clients.find(c => c.phone === values.phone || c.passport.toLowerCase() === values.passport.toLowerCase());
    if (client) Object.assign(client, { name: values.name, age: values.age, phone: values.phone, passport: values.passport, balance: values.balance, registered: values.registered });
    else {
      client = { id: makeId('CL'), name: values.name, age: values.age, phone: values.phone, passport: values.passport, balance: values.balance, registered: values.registered, notes: '', archived: false, createdAt: Date.now() };
      state.clients.push(client);
    }
  }
  const total = roundMoney(values.room.price * values.days * (1 - values.discount / 100));
  if (existing) {
    Object.assign(existing, { clientId: client.id, clientName: client.name, age: client.age, phone: client.phone, passport: client.passport, balance: client.balance, registered: client.registered, roomNumber: values.room.number, roomType: values.room.type, pricePerNight: values.room.price, checkIn: values.checkIn, days: values.days, discount: values.discount, total, debt: Math.max(0, total - existing.paid), overpayment: Math.max(0, existing.paid - total) });
  } else {
    const paymentHistory = values.paid > 0 ? [{ id: makeId('PAY'), amount: roundMoney(values.paid), date: Date.now(), method: 'Первоначальная оплата', note: 'При создании бронирования' }] : [];
    state.bookings.push({ id: makeId('HT'), clientId: client.id, clientName: client.name, age: client.age, phone: client.phone, passport: client.passport, balance: client.balance, registered: client.registered, roomNumber: values.room.number, roomType: values.room.type, pricePerNight: values.room.price, checkIn: values.checkIn, days: values.days, discount: values.discount, total, paid: roundMoney(values.paid), debt: Math.max(0, total - values.paid), overpayment: Math.max(0, values.paid - total), status: 'confirmed', paymentHistory, notes: '', createdAt: Date.now() });
  }
  saveState(); closeModal(); renderView(); showToast(existing ? `Бронирование ${existing.id} обновлено.` : 'Бронирование успешно создано.');
}
function addPayment(form) {
  const id = form.dataset.bookingId;
  const b = state.bookings.find(x => x.id === id);
  const d = new FormData(form);
  const amount = Number(d.get('amount'));
  if (!b || isCancelled(b) || Number(b.debt) <= 0 || !Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY) return formError(form, 'Укажите корректную сумму платежа по существующей задолженности.');
  const method = String(d.get('method') || 'Оплата');
  b.paid = roundMoney(b.paid + amount);
  b.debt = Math.max(0, b.total - b.paid);
  b.overpayment = Math.max(0, b.paid - b.total);
  b.paymentHistory.push({ id: makeId('PAY'), amount: roundMoney(amount), date: Date.now(), method, note: String(d.get('note') || '').trim() });
  saveState(); closeModal(); showBookingDetails(id); showToast('Платёж зарегистрирован.');
}
function cancelBooking(id) {
  const b = state.bookings.find(x => x.id === id);
  if (!b || isCancelled(b) || ['checked_in','checked_out'].includes(normalizeStayStatus(b.status))) return showToast('Заселённое или завершённое проживание нельзя отменить. Оформите выезд.');
  const refundNote = b.paid > 0 ? ` Получено ${money(b.paid)} — сумма сохранена в истории; возврат нужно оформить отдельно.` : '';
  if (!confirm(`Отменить бронирование ${b.id}?${refundNote}`)) return;
  b.status = 'cancelled'; b.cancelledAt = Date.now(); b.debt = 0;
  saveState(); closeModal(); renderView(); showToast('Бронирование отменено. История платежей сохранена.');
}
function markRegistered(id) {
  const b = state.bookings.find(x => x.id === id);
  if (!b || isCancelled(b) || normalizeStayStatus(b.status) === 'checked_out') return;
  b.registered = true;
  const c = state.clients.find(x => x.id === b.clientId); if (c) c.registered = true;
  saveState(); showBookingDetails(id); showToast('Регистрация клиента завершена.');
}
function checkInBooking(id) {
  const b = state.bookings.find(x => x.id === id);
  if (!b || isCancelled(b) || normalizeStayStatus(b.status) !== 'confirmed') return;
  if (!b.registered) return showToast('Сначала завершите регистрацию клиента.');
  if (todayISO() < b.checkIn || todayISO() >= addDaysISO(b.checkIn, b.days)) return showToast('Заселение возможно только в период проживания.');
  b.status = 'checked_in'; saveState(); showBookingDetails(id); showToast('Гость отмечен как заселённый.');
}
function checkOutBooking(id) {
  const b = state.bookings.find(x => x.id === id);
  if (!b || normalizeStayStatus(b.status) !== 'checked_in') return;
  b.status = 'checked_out'; b.checkedOutAt = Date.now(); saveState(); closeModal(); renderView(); showToast('Выезд оформлен.');
}
function saveHotelSettings(form) {
  const d = new FormData(form);
  const name = String(d.get('name') || '').trim();
  const address = String(d.get('address') || '').trim();
  const phone = String(d.get('phone') || '').trim();
  const rating = Number(d.get('rating'));
  if (!name || !address || !phone || !Number.isFinite(rating) || rating < 0 || rating > 5) {
    const err = form.querySelector('[data-error="hotel"]'); if (err) err.textContent = 'Проверьте название, адрес, телефон и рейтинг от 0 до 5.'; return;
  }
  Object.assign(state.hotel, { name, address, phone, rating, category: String(d.get('category') || 'A'), isOpen: d.get('isOpen') === 'on' });
  saveState(); renderView(); showToast('Настройки гостиницы сохранены.');
}
function exportJSON() {
  const payload = { application: 'Hotel One Management', schemaVersion: 3, exportedAt: new Date().toISOString(), data: state };
  downloadFile(`hotel-one-backup-${todayISO()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  showToast('Резервная копия JSON скачана.');
}
function csvCell(value) { let text = String(value ?? ''); if (/^[\t\r=+@-]/.test(text)) text = `'${text}`; return `"${text.replace(/"/g, '""')}"`; }
function exportCSV(kind) {
  let headers; let rows; let filename;
  if (kind === 'rooms') {
    headers = ['Номер','Категория','Цена за ночь','Этаж','Кроватей','Wi-Fi','Состояние','Примечание'];
    rows = state.rooms.map(r => [r.number,r.type,r.price,r.floor,r.beds,r.wifi ? 'Да':'Нет',r.status,r.notes]); filename = 'hotel-one-rooms';
  } else if (kind === 'clients') {
    headers = ['ID','ФИО','Возраст','Телефон','Документ (тест)','Баланс','Зарегистрирован','Архив'];
    rows = state.clients.map(c => [c.id,c.name,c.age,c.phone,c.passport,c.balance,c.registered ? 'Да':'Нет',c.archived ? 'Да':'Нет']); filename = 'hotel-one-clients';
  } else {
    headers = ['ID бронирования','Клиент','Телефон','Номер','Заезд','Выезд','Ночей','Сумма','Оплачено','Долг','Скидка %','Статус'];
    rows = state.bookings.map(b => [b.id,b.clientName,b.phone,b.roomNumber,b.checkIn,addDaysISO(b.checkIn,b.days),b.days,b.total,b.paid,b.debt,b.discount,stayStatusLabel(b)]); filename = 'hotel-one-bookings';
  }
  const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n');
  downloadFile(`${filename}-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
  showToast('CSV-файл подготовлен.');
}
function downloadFile(name, contents, mime) {
  const blob = new Blob([contents], { type: mime }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function importJSON() { importInput.value = ''; importInput.click(); }
async function handleImportFile(file) {
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const imported = parsed?.data || parsed;
    if (!imported || !Array.isArray(imported.rooms) || !Array.isArray(imported.bookings)) throw new Error('Файл не похож на резервную копию Hotel One.');
    if (!confirm(`Импортировать данные из ${file.name}? Текущие данные будут заменены.`)) return;
    state = normalizeState(imported);
    saveState(); setNavigation('dashboard'); showToast('Резервная копия успешно импортирована.');
  } catch (error) { showToast(`Не удалось импортировать файл: ${error.message}`); }
}
function restoreDemo() {
  if (!confirm('Восстановить демонстрационные данные? Текущие данные будут заменены. Сначала скачайте резервную копию.')) return;
  state = createSeedState(); state.clients = deriveClients(state.bookings); saveState();
  roomFilter = 'all'; roomSearch = ''; bookingFilter = 'all'; bookingSearch = ''; clientFilter = 'all'; clientSearch = '';
  setNavigation('dashboard'); showToast('Демонстрационные данные восстановлены.');
}
function openNotifications() {
  const list = pendingAttention();
  const body = list.length ? `<div class="notification-list">${list.map(b => `<button class="notification-row" data-action="booking-details" data-id="${esc(b.id)}"><span class="notification-mark">!</span><span><strong>${esc(b.clientName)} · № ${b.roomNumber}</strong><small>${esc(b.id)} · ${esc(stayStatusLabel(b))} · долг ${money(b.debt)}</small></span><b>→</b></button>`).join('')}</div>` : '<div class="empty-state"><div class="empty-icon">✓</div><strong>Нет срочных задач</strong><p>На текущий момент бронирования не требуют внимания.</p></div>';
  openModal('Уведомления', `${list.length} записей требуют внимания`, `${body}<div class="modal-actions"><button class="btn btn-primary" data-action="close-modal">Готово</button></div>`, { eyebrow: 'ЦЕНТР УВЕДОМЛЕНИЙ' });
}
function openHelp() {
  const body = `<div class="help-guide"><section><b>01</b><div><strong>Номерной фонд</strong><p>Добавляйте номера, меняйте тарифы и переводите номера на обслуживание. Карточка номера показывает историю бронирований.</p></div></section><section><b>02</b><div><strong>Клиенты</strong><p>Создавайте и редактируйте клиентские карточки независимо от бронирования. Дубликаты телефона и документа блокируются.</p></div></section><section><b>03</b><div><strong>Бронирования</strong><p>Выберите клиента или заполните нового, номер и даты. Система проверит пересечение периода и рассчитает стоимость, скидку и долг.</p></div></section><section><b>04</b><div><strong>Платежи и проживание</strong><p>В карточке брони добавляйте оплаты, завершайте регистрацию, оформляйте заселение, выезд и отмену.</p></div></section><section><b>05</b><div><strong>Резервная копия</strong><p>Скачивайте JSON в разделе «Аналитика» и импортируйте его на другом устройстве. CSV подойдёт для таблиц и отчётов.</p></div></section></div><p class="notice-text">Данные хранятся в браузере текущего устройства. Для демонстрации используйте тестовые персональные данные.</p><div class="modal-actions"><button class="btn btn-primary" data-action="close-modal">Понятно</button></div>`;
  openModal('Инструкция по работе', 'Краткий порядок выполнения основных операций.', body, { wide: true, eyebrow: 'ЦЕНТР ПОМОЩИ' });
}
function printBooking(id) {
  const b = state.bookings.find(x => x.id === id);
  if (!b) return;
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) return showToast('Разрешите всплывающие окна для печати.');
  w.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Бронирование ${esc(b.id)}</title><style>body{font:14px Arial,sans-serif;padding:40px;color:#24352b}h1{font-size:24px}table{width:100%;border-collapse:collapse;margin:24px 0}td{padding:11px;border-bottom:1px solid #ddd}td:first-child{color:#66766d;width:42%}.sum{font-size:22px;font-weight:bold}</style></head><body><h1>${esc(state.hotel.name)}</h1><p>${esc(state.hotel.address)} · ${esc(state.hotel.phone)}</p><h2>Подтверждение бронирования ${esc(b.id)}</h2><table><tr><td>Клиент</td><td>${esc(b.clientName)}</td></tr><tr><td>Телефон</td><td>${esc(b.phone)}</td></tr><tr><td>Номер</td><td>${b.roomNumber} · ${esc(b.roomType)}</td></tr><tr><td>Период</td><td>${formatDate(b.checkIn)} — ${formatDate(addDaysISO(b.checkIn,b.days))}</td></tr><tr><td>Количество ночей</td><td>${b.days}</td></tr><tr><td>Стоимость</td><td>${money(b.total)}</td></tr><tr><td>Оплачено</td><td>${money(b.paid)}</td></tr><tr><td>Долг</td><td>${money(b.debt)}</td></tr><tr><td>Статус</td><td>${esc(stayStatusLabel(b))}</td></tr></table><p class="sum">Итого: ${money(b.total)}</p><p>Документ сформирован ${new Date().toLocaleString('ru-RU')}.</p><script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
function showToast(message) {
  document.getElementById('toast-message').textContent = message;
  toast.classList.add('show'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

// Event delegation: каждый контрол остаётся рабочим после перерисовки раздела.
document.addEventListener('click', event => {
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) { event.preventDefault(); setNavigation(viewButton.dataset.view); return; }
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) {
    if (event.target.matches('[data-modal-backdrop]')) closeModal();
    return;
  }
  const action = actionButton.dataset.action;
  const id = actionButton.dataset.id;
  const room = actionButton.dataset.room;
  const client = actionButton.dataset.client;
  switch (action) {
    case 'new-booking': openBookingForm(null, room ? Number(room) : null); break;
    case 'new-booking-for-client': closeModal(); openBookingForm(); setTimeout(() => { const sel = modalRoot.querySelector('[name="clientId"]'); if (sel) { sel.value = client; sel.dispatchEvent(new Event('change', { bubbles: true })); } }, 40); break;
    case 'edit-booking': openBookingForm(id); break;
    case 'booking-details': showBookingDetails(id); break;
    case 'add-payment': openPaymentForm(id); break;
    case 'mark-registered': markRegistered(id); break;
    case 'check-in': checkInBooking(id); break;
    case 'check-out': checkOutBooking(id); break;
    case 'cancel-booking': cancelBooking(id); break;
    case 'print-booking': printBooking(id); break;
    case 'new-room': openRoomForm(); break;
    case 'room-details': showRoomDetails(room); break;
    case 'edit-room': openRoomForm(room); break;
    case 'toggle-room-status': toggleRoomStatus(room); break;
    case 'delete-room': deleteRoom(room); break;
    case 'restore-room': restoreRoom(room); break;
    case 'new-client': openClientForm(); break;
    case 'client-details': showClientDetails(client); break;
    case 'edit-client': openClientForm(client); break;
    case 'delete-client': deleteClient(client); break;
    case 'restore-client': { const c = state.clients.find(x => x.id === client); if (c) { c.archived = false; saveState(); showClientDetails(client); showToast('Карточка клиента восстановлена.'); } break; }
    case 'hotel-settings': setNavigation('settings'); break;
    case 'help': openHelp(); break;
    case 'notifications': openNotifications(); break;
    case 'export-json': exportJSON(); break;
    case 'export-bookings-csv': exportCSV('bookings'); break;
    case 'export-clients-csv': exportCSV('clients'); break;
    case 'export-rooms-csv': exportCSV('rooms'); break;
    case 'import-json': importJSON(); break;
    case 'restore-demo': restoreDemo(); break;
    case 'analytics-apply': {
      const from = document.getElementById('analytics-from').value;
      const to = document.getElementById('analytics-to').value;
      analyticsFrom = from; analyticsTo = to; renderView(); break;
    }
    case 'analytics-reset': analyticsFrom = addDaysISO(todayISO(), -30); analyticsTo = todayISO(); renderView(); break;
    case 'close-modal': closeModal(); break;
    default: console.warn('Неизвестное действие интерфейса:', action); showToast('Это действие пока не поддерживается.');
  }
});
document.addEventListener('submit', event => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  switch (form.dataset.form) {
    case 'room': saveRoom(form); break;
    case 'client': saveClient(form); break;
    case 'booking': saveBooking(form); break;
    case 'payment': addPayment(form); break;
    case 'hotel': saveHotelSettings(form); break;
    default: showToast('Неизвестная форма.');
  }
});
document.addEventListener('input', event => {
  const t = event.target;
  if (t.id === 'room-search') { roomSearch = t.value; const cursor = t.selectionStart; renderView(); const n = document.getElementById('room-search'); n?.focus(); n?.setSelectionRange(cursor, cursor); }
  if (t.id === 'booking-search') { bookingSearch = t.value; const cursor = t.selectionStart; renderView(); const n = document.getElementById('booking-search'); n?.focus(); n?.setSelectionRange(cursor, cursor); }
  if (t.id === 'client-search') { clientSearch = t.value; const cursor = t.selectionStart; renderView(); const n = document.getElementById('client-search'); n?.focus(); n?.setSelectionRange(cursor, cursor); }
  if (t.form?.dataset.form === 'booking' && ['days','discount','roomNumber','initialPayment'].includes(t.name)) updateBookingModalPrice();
});
document.addEventListener('change', event => {
  const t = event.target;
  if (t.id === 'room-filter') { roomFilter = t.value; renderView(); }
  if (t.id === 'room-date') { roomDate = t.value || todayISO(); renderView(); }
  if (t.id === 'booking-filter') { bookingFilter = t.value; renderView(); }
  if (t.id === 'client-filter') { clientFilter = t.value; renderView(); }
  if (t.form?.dataset.form === 'booking' && ['checkIn','days'].includes(t.name)) updateBookingModalRooms(t.form);
  if (t.form?.dataset.form === 'booking' && t.name === 'clientId' && t.value) {
    const c = state.clients.find(x => x.id === t.value);
    if (c) {
      t.form.elements.clientName.value = c.name; t.form.elements.age.value = c.age; t.form.elements.phone.value = c.phone;
      t.form.elements.passport.value = c.passport; t.form.elements.balance.value = c.balance; t.form.elements.registered.checked = c.registered;
    }
  }
});
importInput.addEventListener('change', event => handleImportFile(event.target.files?.[0]));
document.getElementById('mobile-menu').addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));
document.addEventListener('keydown', event => { if (event.key === 'Escape' && modalRoot.innerHTML) closeModal(); });
window.addEventListener('hashchange', () => setNavigation(location.hash.slice(1), false));
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY && event.newValue) {
    try { state = normalizeState(JSON.parse(event.newValue)); renderView(); showToast('Данные обновлены в другой вкладке.'); }
    catch (error) { console.warn('Ошибка синхронизации:', error); }
  }
});

document.getElementById('current-date').textContent = longDateFmt.format(new Date());
if (!location.hash) history.replaceState(null, '', '#dashboard');
setNavigation(location.hash.slice(1) || 'dashboard', false);

// Набор чистых функций доступен для автоматических тестов проекта.
window.HotelOne = {
  getState: () => state,
  setState: value => { state = normalizeState(value); saveState(); renderView(); },
  normalizeState, validISODate, todayISO, addDaysISO, bookingOverlaps, isRoomAvailable, availableRooms,
  stayStatusLabel, totalDebt, paidRevenue, occupiedRoomCount, serviceableRoomCount, renderView, setNavigation,
  createSeedState, MIN_AGE, STORAGE_KEY,
  saveRoom, saveClient, saveBooking, addPayment, saveHotelSettings,
  deleteRoom, deleteClient, toggleRoomStatus, restoreRoom, cancelBooking,
  markRegistered, checkInBooking, checkOutBooking, restoreDemo, exportCSV
};

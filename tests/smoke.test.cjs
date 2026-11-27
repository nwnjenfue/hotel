const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(v) { this.values.add(v); }
  remove(v) { this.values.delete(v); }
  contains(v) { return this.values.has(v); }
  toggle(v) { if (this.values.has(v)) this.values.delete(v); else this.values.add(v); }
}
class FakeElement {
  constructor(id = '') { this.id=id; this.value=''; this.textContent=''; this.innerHTML=''; this.dataset={}; this.classList=new FakeClassList(); this.style={}; this.attributes={}; this.listeners={}; this.disabled=false; }
  addEventListener(t, fn) { this.listeners[t]=fn; }
  setAttribute(k,v) { this.attributes[k]=v; }
  removeAttribute(k) { delete this.attributes[k]; }
  querySelector() { return new FakeElement('error'); }
  querySelectorAll() { return []; }
  focus() {}
  setSelectionRange() {}
  click() {}
  appendChild() {}
  remove() {}
  closest(selector) { if (selector === '[data-action]' && this.dataset.action) return this; if (selector === '[data-view]' && this.dataset.view) return this; if (selector === 'form[data-form]' && this.dataset.form) return this; return null; }
  matches(selector) { return selector === '[data-modal-backdrop]' && Boolean(this.dataset.modalBackdrop); }
  dispatchEvent() { return true; }
}
const elements = new Map();
const getElement = id => { if(!elements.has(id)) elements.set(id,new FakeElement(id)); return elements.get(id); };
getElement('modal-root').querySelector = selector => selector === 'form[data-form=\"booking\"]' || selector === 'form[data-form=booking]' ? null : new FakeElement('modal-query');
const documentListeners = {};
const document = {
  body: { style: {} },
  getElementById: getElement,
  querySelectorAll: () => [],
  addEventListener(type, fn) { (documentListeners[type] ||= []).push(fn); },
  createElement: () => new FakeElement('created')
};
const local = new Map();
const localStorage = { getItem:k=>local.has(k)?local.get(k):null, setItem:(k,v)=>local.set(k,v), removeItem:k=>local.delete(k) };
const window = { addEventListener(){}, confirm:()=>true, open:()=>null };
class FakeFormData {
  constructor(form) { this.values = form.values || {}; }
  get(key) { return this.values[key] ?? null; }
}
const context = {
  console, document, window, localStorage, FormData: FakeFormData, Intl, Date, Math, Number, String, Object, Array, Map, Set, JSON, RegExp,
  Blob, URL, crypto: webcrypto, globalThis: null, location: { hash: '' }, history: { pushState(){}, replaceState(){} },
  confirm: () => true, setTimeout: () => 1, clearTimeout(){}, Event: class Event { constructor(type){this.type=type;} }
};
context.globalThis = context;
vm.createContext(context);
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
vm.runInContext(source, context, { timeout: 5000 });
const app = context.window.HotelOne;
const mkForm = (values, dataset = {}) => ({ values, dataset, querySelector: () => new FakeElement('form-error'), closest(selector) { return selector === 'form[data-form]' && this.dataset.form ? this : null; } });

// Initialization, migration and base model.
let state = app.getState();
assert.equal(state.version, 3);
assert.equal(state.rooms.length, 12);
assert.equal(state.clients.length, 5, 'demo data must contain standalone client records');
assert.ok(state.bookings.every(b => b.clientId), 'every seeded booking must link to a client');
assert.ok(state.bookings[0].paymentHistory.length, 'seeded payments must have a payment-history record');
assert.equal(app.MIN_AGE, 18);
assert.equal(app.validISODate('2026-12-01'), true);
assert.equal(app.validISODate('2026-02-30'), false);
assert.equal(app.addDaysISO('2026-12-01', 2), '2026-12-03');
const migrated = app.normalizeState({version:1,hotel:{name:'Legacy Hotel'},rooms:[{number:901,type:'Standard',price:1000,floor:9,beds:1,wifi:true}],bookings:[{id:'LEGACY-1',clientName:'Старый Клиент',age:30,phone:'+7 700 901 00 00',passport:'LEGACY-901',roomNumber:901,roomType:'Standard',pricePerNight:1000,checkIn:app.addDaysISO(app.todayISO(),1),days:1,total:1000,paid:300,status:'confirmed',createdAt:Date.now()}]});
assert.equal(migrated.version,3);
assert.equal(migrated.clients.length,1,'legacy booking must create a client card');
assert.ok(migrated.bookings[0].clientId,'legacy booking must link to its migrated client');
assert.equal(migrated.bookings[0].debt,700);
assert.equal(migrated.bookings[0].paymentHistory.length,1,'legacy payment must be represented in the payment ledger');

// Date-overlap semantics and maintenance/archival availability.
const testBooking = { id: 'test-1', roomNumber: 501, checkIn: '2026-12-01', days: 2, status: 'confirmed' };
assert.equal(app.bookingOverlaps(testBooking, '2026-12-02', '2026-12-04'), true);
assert.equal(app.bookingOverlaps(testBooking, '2026-12-03', '2026-12-05'), false, 'checkout day is available for a new arrival');
let testState = app.normalizeState({ hotel:{name:'Test'}, rooms:[{number:501,type:'Standard',price:12000,floor:5,beds:1,wifi:true,status:'active'}], bookings:[testBooking] });
app.setState(testState);
assert.equal(app.isRoomAvailable(testState.rooms[0], '2026-12-02', 1), false);
assert.equal(app.isRoomAvailable(testState.rooms[0], '2026-12-03', 1), true);
app.getState().rooms[0].status = 'maintenance';
assert.equal(app.occupiedRoomCount('2026-12-02'), 1, 'a reserved room on maintenance must still count as occupied');
assert.equal(app.serviceableRoomCount('2026-12-02'), 1, 'an occupied maintenance room remains in the occupancy denominator');
app.getState().bookings[0].status = 'cancelled';
assert.equal(app.isRoomAvailable(app.getState().rooms[0], '2026-12-02', 1), false, 'maintenance blocks booking even when no reservation remains');
assert.equal(app.occupiedRoomCount('2026-12-02'), 0, 'cancellation removes occupancy');
app.getState().rooms[0].status = 'maintenance';
assert.equal(app.isRoomAvailable(app.getState().rooms[0], '2026-12-02', 1), false, 'maintenance room is not bookable');
app.setState(app.createSeedState());

// Room CRUD: create, edit, duplicate protection, maintenance, archive and restore.
app.saveRoom(mkForm({number:'501',type:'Standard',price:'15000',floor:'5',beds:'2',status:'active',wifi:'on',notes:'Панорамный вид'}));
assert.ok(app.getState().rooms.some(r => r.number === 501));
app.saveRoom(mkForm({number:'501',type:'Deluxe',price:'18000',floor:'5',beds:'2',status:'active',wifi:'on',notes:'Обновлён'} , {}));
// The above form has no originalNumber, so duplicate is rejected and the original room remains intact.
assert.equal(app.getState().rooms.find(r=>r.number===501).price,15000);
app.saveRoom(mkForm({number:'501',type:'Deluxe',price:'18000',floor:'5',beds:'2',status:'active',wifi:'on',notes:'Обновлён',originalNumber:'501'}));
assert.equal(app.getState().rooms.find(r=>r.number===501).price,18000);
app.toggleRoomStatus(501);
assert.equal(app.getState().rooms.find(r=>r.number===501).status,'maintenance');
app.toggleRoomStatus(501);
assert.equal(app.getState().rooms.find(r=>r.number===501).status,'active');
app.deleteRoom(501);
assert.ok(!app.getState().rooms.some(r=>r.number===501), 'unused room can be deleted');

// Client CRUD: clients are independent from bookings; age and uniqueness validated.
const initialClientCount = app.getState().clients.length;
app.saveClient(mkForm({name:'Тестовый Гость',age:'27',phone:'+7 777 000 11 22',passport:'QA-0001',balance:'12500',registered:'on',notes:'Проверка'}));
assert.equal(app.getState().clients.length, initialClientCount + 1);
const newClient = app.getState().clients.find(c => c.passport === 'QA-0001');
assert.equal(newClient.balance,12500);
app.saveClient(mkForm({name:'Несовершеннолетний Гость',age:'17',phone:'+7 777 000 11 23',passport:'QA-UNDERAGE',balance:'0'}));
assert.equal(app.getState().clients.length, initialClientCount + 1, 'underage standalone client must be rejected');
app.saveClient(mkForm({name:'Другой Гость',age:'30',phone:'+7 777 000 11 22',passport:'QA-0002',balance:'0'}));
assert.equal(app.getState().clients.length, initialClientCount + 1, 'duplicate phone must be rejected');
app.saveClient(mkForm({name:'Тестовый Гость Изменён',age:'28',phone:'+7 777 000 11 22',passport:'QA-0001',balance:'13000',registered:'on',notes:'Изменено',id:newClient.id}));
assert.equal(app.getState().clients.find(c=>c.id===newClient.id).name,'Тестовый Гость Изменён');

// Booking create: underage rejection, availability, pricing and client linking.
const start = app.addDaysISO(app.todayISO(), 10);
const baseBookingCount = app.getState().bookings.length;
app.saveBooking(mkForm({clientId:'',clientName:'Несовершеннолетний',age:'17',phone:'+7 700 000 00 17',passport:'QA-AGE-17',balance:'0',registered:'on',roomNumber:'101',checkIn:start,days:'2',discount:'10',initialPayment:'10000'}));
assert.equal(app.getState().bookings.length,baseBookingCount,'underage guest must not be booked');
app.saveBooking(mkForm({clientId:'',clientName:'Проверочный Клиент',age:'18',phone:'+7 700 000 00 18',passport:'QA-AGE-18',balance:'0',registered:'on',roomNumber:'101',checkIn:start,days:'2',discount:'10',initialPayment:'10000'}));
let created = app.getState().bookings.at(-1);
assert.equal(created.total,43200);
assert.equal(created.paid,10000);
assert.equal(created.debt,33200);
assert.ok(created.clientId);
assert.equal(app.isRoomAvailable(app.getState().rooms.find(r=>r.number===101),start,2),false);
app.deleteRoom(101);
assert.equal(app.getState().rooms.find(r=>r.number===101).status,'active','a room with a current/future booking cannot be archived');
const countAfterFirstBooking = app.getState().bookings.length;
app.saveBooking(mkForm({clientId:'',clientName:'Конфликт Дат',age:'32',phone:'+7 700 000 00 19',passport:'QA-OVERLAP',balance:'0',registered:'on',roomNumber:'101',checkIn:app.addDaysISO(start,1),days:'2',discount:'0',initialPayment:'0'}));
assert.equal(app.getState().bookings.length,countAfterFirstBooking,'overlapping room booking must be rejected');
app.saveBooking(mkForm({clientId:'',clientName:'Следующий Гость',age:'33',phone:'+7 700 000 00 20',passport:'QA-BACK-TO-BACK',balance:'0',registered:'on',roomNumber:'101',checkIn:app.addDaysISO(start,2),days:'1',discount:'0',initialPayment:'0'}));
assert.equal(app.getState().bookings.length,countAfterFirstBooking+1,'arrival on previous checkout date must be allowed');
const backToBackBooking = app.getState().bookings.at(-1);
app.getState().hotel.isOpen = false;
const countWhileClosed = app.getState().bookings.length;
app.saveBooking(mkForm({clientId:'',clientName:'Бронь При Закрытии',age:'32',phone:'+7 700 000 00 21',passport:'QA-CLOSED',balance:'0',registered:'on',roomNumber:'403',checkIn:app.addDaysISO(start,5),days:'1',discount:'0',initialPayment:'0'}));
assert.equal(app.getState().bookings.length,countWhileClosed,'closed hotel must reject new booking');
app.getState().hotel.isOpen = true;
app.cancelBooking(backToBackBooking.id);

// Payment history, debt recalculation, registration, check-in/out and cancellation.
app.addPayment(mkForm({amount:'10000',method:'Наличные',note:'Доплата'},{bookingId:created.id}));
created = app.getState().bookings.find(b=>b.id===created.id);
assert.equal(created.paid,20000);
assert.equal(created.debt,23200);
assert.equal(created.paymentHistory.length,2);
created.registered = false;
app.markRegistered(created.id);
assert.equal(app.getState().bookings.find(b=>b.id===created.id).registered,true);
// Editing a not-yet-started reservation recalculates the full amount but preserves the payment ledger.
const beforeEditClientId = created.clientId;
app.saveBooking(mkForm({clientId:beforeEditClientId,clientName:created.clientName,age:String(created.age),phone:created.phone,passport:created.passport,balance:'0',registered:'on',roomNumber:'101',checkIn:app.addDaysISO(start,1),days:'3',discount:'10',initialPayment:''},{editId:created.id}));
created = app.getState().bookings.find(b=>b.id===created.id);
assert.equal(created.total,64800);
assert.equal(created.paid,20000);
assert.equal(created.debt,44800);
const todayBookingDate = app.todayISO();
const checkinBooking = { ...created, id:'QA-CHECKIN', clientId:created.clientId, checkIn:todayBookingDate, days:3, roomNumber:403, status:'confirmed', registered:true, paymentHistory:[] };
app.getState().bookings.push(checkinBooking);
app.checkInBooking('QA-CHECKIN');
assert.equal(app.getState().bookings.find(b=>b.id==='QA-CHECKIN').status,'checked_in');
app.cancelBooking('QA-CHECKIN');
assert.equal(app.getState().bookings.find(b=>b.id==='QA-CHECKIN').status,'checked_in','an occupied stay cannot be cancelled');
app.checkOutBooking('QA-CHECKIN');
assert.equal(app.getState().bookings.find(b=>b.id==='QA-CHECKIN').status,'checked_out');
assert.equal(app.isRoomAvailable(app.getState().rooms.find(r=>r.number===403),todayBookingDate,1),true,'early checkout releases the room');
// A debt can still be settled after checkout; payment history must remain complete.
app.addPayment(mkForm({amount:'5000',method:'Карта',note:'После выезда'},{bookingId:'QA-CHECKIN'}));
assert.equal(app.getState().bookings.find(b=>b.id==='QA-CHECKIN').paid,25000);
assert.equal(app.getState().bookings.find(b=>b.id==='QA-CHECKIN').debt,39800);
app.cancelBooking(created.id);
created = app.getState().bookings.find(b=>b.id===created.id);
assert.equal(created.status,'cancelled');
assert.equal(created.debt,0);
assert.equal(created.paid,20000,'received payment history must not be erased on cancellation');
assert.equal(app.isRoomAvailable(app.getState().rooms.find(r=>r.number===101),start,2),true);
assert.equal(app.getState().bookings.find(b=>b.id===backToBackBooking.id).status,'cancelled','the back-to-back test reservation was cancelled after validation');

// Room with any booking history is archived instead of hard-deleted.
app.saveRoom(mkForm({number:'777',type:'Lux',price:'50000',floor:'7',beds:'2',status:'active',wifi:'on',notes:''}));
const roomBooking = { ...created, id:'QA-ROOM-HISTORY', roomNumber:777, status:'cancelled', checkIn:start, days:1 };
app.getState().bookings.push(roomBooking);
app.deleteRoom(777);
assert.equal(app.getState().rooms.find(r=>r.number===777).status,'archived');
app.restoreRoom(777);
assert.equal(app.getState().rooms.find(r=>r.number===777).status,'active');
const clientWithHistory = app.getState().clients.find(c=>c.id===created.clientId);
app.deleteClient(clientWithHistory.id);
assert.equal(app.getState().clients.find(c=>c.id===clientWithHistory.id).archived,true,'client with history must be archived, not deleted');
app.getState().clients.find(c=>c.id===clientWithHistory.id).archived = false;

// Hotel settings and analytics/navigation rendering.
app.saveHotelSettings(mkForm({name:'Test Hotel Updated',address:'Астана',phone:'+7 700 000 00 00',rating:'4.5',category:'B',isOpen:'on'}));
assert.equal(app.getState().hotel.name,'Test Hotel Updated');
app.setNavigation('rooms'); assert.match(getElement('page-content').innerHTML,/Номера гостиницы/);
app.setNavigation('bookings'); assert.match(getElement('page-content').innerHTML,/ЖУРНАЛ ОПЕРАЦИЙ/);
app.setNavigation('clients'); assert.match(getElement('page-content').innerHTML,/БАЗА ГОСТЕЙ/);
app.setNavigation('analytics'); assert.match(getElement('page-content').innerHTML,/Аналитика/);
app.setNavigation('settings'); assert.match(getElement('page-content').innerHTML,/Настройки гостиницы/);
app.setNavigation('dashboard'); assert.match(getElement('page-content').innerHTML,/Обзор гостиницы/);
assert.ok(local.has(app.STORAGE_KEY), 'all mutations must persist to localStorage');

// UI action audit: every declared action is mapped in the delegated click switch.
const html = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const js = source;
const declared = new Set([...html.matchAll(/data-action="([^"]+)"/g), ...js.matchAll(/data-action="([^"]+)"/g)].map(m=>m[1]));
const handled = new Set([...js.matchAll(/case '([^']+)'/g)].map(m=>m[1]));
const missing = [...declared].filter(x=>!handled.has(x));
assert.deepEqual(missing, [], `unhandled UI actions: ${missing.join(', ')}`);
const formTypes = new Set([...js.matchAll(/data-form="([^"]+)"/g)].map(m=>m[1]));
const handledForms = new Set([...js.matchAll(/case '([^']+)': (?:save|add)/g)].map(m=>m[1]));
assert.deepEqual([...formTypes].filter(x=>!handledForms.has(x)), [], 'all dynamic forms must have submit handlers');



// Real delegated UI dispatch: button click handlers open the correct independent forms,
// and submit handlers execute the matching persistence operations.
function dispatchClick(dataset) {
  const target = new FakeElement('action-target'); target.dataset = { ...dataset };
  const event = { target, preventDefault() {} };
  (documentListeners.click || []).forEach(handler => handler(event));
}
function dispatchSubmit(form) {
  const event = { target: form, preventDefault() {} };
  (documentListeners.submit || []).forEach(handler => handler(event));
}
app.setState(app.createSeedState());
dispatchClick({ action: 'new-room' });
assert.match(getElement('modal-root').innerHTML, /data-form="room"/, 'Add room button must open the room form');
dispatchSubmit(mkForm({number:'909',type:'Standard',price:'22000',floor:'9',beds:'1',status:'active',wifi:'on',notes:'UI dispatch'} , {form:'room'}));
assert.ok(app.getState().rooms.some(r => r.number === 909), 'room form submit button path must persist a room');
dispatchClick({ action: 'room-details', room: '909' });
assert.match(getElement('modal-root').innerHTML, /КАРТОЧКА НОМЕРА/, 'Room details button must open room details');
dispatchClick({ action: 'edit-room', room: '909' });
assert.match(getElement('modal-root').innerHTML, /data-form=\"room\"/, 'Edit room button must open the edit form');
dispatchSubmit(mkForm({number:'909',type:'Deluxe',price:'23500',floor:'9',beds:'2',status:'active',wifi:'on',notes:'Edited via UI',originalNumber:'909'},{form:'room'}));
assert.equal(app.getState().rooms.find(r=>r.number===909).price,23500, 'edit room form must update the existing room');
dispatchClick({ action: 'new-client' });
assert.match(getElement('modal-root').innerHTML, /data-form="client"/, 'Add client button must open the standalone client form');
dispatchSubmit(mkForm({name:'Клиент через UI',age:'29',phone:'+7 777 909 00 00',passport:'UI-909',balance:'500',registered:'on',notes:''},{form:'client'}));
assert.ok(app.getState().clients.some(c => c.passport === 'UI-909'), 'client form submit button path must persist a client');
const uiClient = app.getState().clients.find(c => c.passport === 'UI-909');
dispatchClick({ action: 'client-details', client: uiClient.id });
assert.match(getElement('modal-root').innerHTML, /UI-909/, 'Client details button must open the requested client');
dispatchClick({ action: 'close-modal' });
assert.equal(getElement('modal-root').innerHTML, '', 'Close button must clear the modal');
const paymentTarget = app.getState().bookings.find(b => b.debt > 0);
const paymentBefore = paymentTarget.paid;
dispatchClick({ action: 'booking-details', id: paymentTarget.id });
assert.match(getElement('modal-root').innerHTML, /ПОДРОБНАЯ КАРТОЧКА|История платежей/, 'Booking details button must open booking details');
dispatchClick({ action: 'add-payment', id: paymentTarget.id });
assert.match(getElement('modal-root').innerHTML, /data-form=\"payment\"/, 'Add payment button must open payment form');
dispatchSubmit(mkForm({amount:'1000',method:'Наличные',note:'UI payment'},{form:'payment',bookingId:paymentTarget.id}));
assert.equal(app.getState().bookings.find(b=>b.id===paymentTarget.id).paid, paymentBefore+1000, 'payment form submit must persist a payment');
dispatchClick({ action: 'new-booking' });
assert.match(getElement('modal-root').innerHTML, /data-form=\"booking\"/, 'New booking button must open the booking form');
dispatchClick({ action: 'close-modal' });
dispatchClick({ view: 'rooms' });
assert.match(getElement('page-content').innerHTML, /Номера гостиницы/, 'Rooms navigation button must render the rooms view');

console.log('PASS: state initialization, legacy-data normalization and occupancy accounting');
console.log('PASS: room CRUD, duplicate checks, maintenance, active-booking archive guard and restore');
console.log('PASS: standalone client CRUD, age validation and duplicate checks');
console.log('PASS: booking calculation, age threshold, date overlap/back-to-back rules, hotel closure and persistence');
console.log('PASS: payment ledger, debt recalculation, registration, check-in, check-out and cancellation');
console.log('PASS: hotel settings, all navigation views and action/form coverage');
console.log('PASS: delegated button clicks, add/edit room, client forms, detail modals, payment form and navigation');

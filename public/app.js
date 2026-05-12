let state = null;

const form = document.querySelector('#bookingForm');
const studentSelect = document.querySelector('#student');
const relationGroup = document.querySelector('#relationGroup');
const relationOther = document.querySelector('#relationOther');
const otherRelationField = document.querySelector('#otherRelationField');
const dateGroup = document.querySelector('#dateGroup');
const timeGroup = document.querySelector('#timeGroup');
const existingBox = document.querySelector('#existingBox');
const pinField = document.querySelector('#pinField');
const pinInput = document.querySelector('#pin');
const pinHint = document.querySelector('#pinHint');
const submitButton = document.querySelector('#submitButton');
const cancelButton = document.querySelector('#cancelButton');
const message = document.querySelector('#message');

function selected(name) {
  return form.elements[name]?.value || '';
}

function setMessage(text, type = '') {
  message.textContent = text;
  message.className = `message ${type}`.trim();
}

function relationLabel() {
  const relation = selected('relation');
  if (relation === '기타') {
    const detail = relationOther.value.trim().slice(0, 20);
    return detail ? `기타:${detail}` : '';
  }
  return relation;
}

function identityKey() {
  return studentSelect.value;
}

function slotKey(dateId, timeId) {
  return `${dateId}|${timeId}`;
}

function currentReservation() {
  const key = identityKey();
  return state?.reservations.find((item) => item.key === key);
}

function splitRelation(label) {
  if (label?.startsWith('기타:')) {
    return { relation: '기타', relationOther: label.slice(3) };
  }
  return { relation: label || '', relationOther: '' };
}

function makeRadio({ name, value, text, note = '', disabled = false, className = 'choice' }) {
  const label = document.createElement('label');
  label.className = className;
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.disabled = disabled;
  const span = document.createElement('span');
  const labelText = document.createElement('b');
  labelText.textContent = text;
  span.append(labelText);
  if (note) {
    const noteText = document.createElement('small');
    noteText.className = 'slot-note';
    noteText.textContent = note;
    span.append(noteText);
  }
  label.append(input, span);
  return label;
}

function renderStaticOptions() {
  studentSelect.append(...state.students.map((student) => {
    const option = document.createElement('option');
    option.value = student;
    option.textContent = student;
    return option;
  }));

  relationGroup.append(...state.relations.map((relation) => makeRadio({
    name: 'relation',
    value: relation,
    text: relation,
    disabled: true
  })));

  dateGroup.append(...state.dates.map((date) => makeRadio({
    name: 'dateId',
    value: date.id,
    text: date.label,
    disabled: true
  })));
}

function renderTimes() {
  const dateId = selected('dateId');
  const selectedTime = selected('timeId');
  const ownReservation = currentReservation();
  const reservedSlots = new Map(state.reservations.map((item) => [slotKey(item.dateId, item.timeId), item]));

  if (!identityKey() || !relationLabel() || !dateId) {
    timeGroup.replaceChildren();
    return;
  }

  const availableTimes = state.times.filter((time) => !state.blockedSlots.includes(slotKey(dateId, time.id)));
  timeGroup.replaceChildren(...availableTimes.map((time) => {
    const key = slotKey(dateId, time.id);
    const reservation = reservedSlots.get(key);
    const isTakenByOther = reservation && reservation.student !== studentSelect.value;
    const radio = makeRadio({
      name: 'timeId',
      value: time.id,
      text: time.label,
      note: isTakenByOther ? '이미 예약된 시간입니다' : '',
      disabled: isTakenByOther,
      className: `slot ${isTakenByOther ? 'taken' : ''}`
    });
    if (time.id === selectedTime && !isTakenByOther) radio.querySelector('input').checked = true;
    if (ownReservation?.dateId === dateId && ownReservation?.timeId === time.id) {
      radio.querySelector('input').checked = true;
    }
    return radio;
  }));
}

function renderExisting() {
  const reservation = currentReservation();
  if (!reservation) {
    existingBox.classList.add('hidden');
    cancelButton.classList.add('hidden');
    submitButton.textContent = '상담 신청 예약';
    return;
  }

  existingBox.textContent = `기존 예약이 있습니다. 변경하거나 취소하려면 기존 예약 때 설정한 PIN 숫자 4자리를 입력해 주세요. 현재 예약: ${reservation.relationLabel}, ${reservation.dateLabel} ${reservation.timeLabel}`;
  existingBox.classList.remove('hidden');
  cancelButton.classList.remove('hidden');
  submitButton.textContent = '예약 변경';
}

function renderAvailability() {
  if (!state) return;
  syncStepAvailability();
  renderExisting();
  renderTimes();
  renderPinField();
}

function renderPinField() {
  const reservation = currentReservation();
  const shouldShow = Boolean(studentSelect.value);
  pinField.classList.toggle('hidden', !shouldShow);
  pinInput.required = shouldShow;
  if (reservation) {
    pinHint.textContent = '예약 변경이나 취소를 위해 기존 예약 때 설정한 PIN 숫자 4자리를 입력하세요.';
  } else {
    pinHint.textContent = '이후 예약 시간 변경이나 취소를 원하는 경우에 필요한 숫자 4자리를 입력하세요.';
  }
  if (!shouldShow) pinInput.value = '';
}

function syncStepAvailability() {
  const hasStudent = Boolean(studentSelect.value);
  const hasRelation = Boolean(relationLabel());

  relationGroup.querySelectorAll('input[name="relation"]').forEach((input) => {
    input.disabled = !hasStudent;
    if (!hasStudent) input.checked = false;
  });

  if (!hasStudent) {
    relationOther.value = '';
    otherRelationField.classList.add('hidden');
  }

  dateGroup.querySelectorAll('input[name="dateId"]').forEach((input) => {
    input.disabled = !hasRelation;
    if (!hasRelation) input.checked = false;
  });

  if (!hasRelation) {
    const checkedTime = timeGroup.querySelector('input[name="timeId"]:checked');
    if (checkedTime) checkedTime.checked = false;
  }
}

function applyExistingReservationDefaults() {
  const reservation = currentReservation();
  if (!reservation) return;

  const { relation, relationOther: other } = splitRelation(reservation.relationLabel);
  const relationInput = relationGroup.querySelector(`input[name="relation"][value="${CSS.escape(relation)}"]`);
  if (relationInput) relationInput.checked = true;
  relationOther.value = other;
  otherRelationField.classList.toggle('hidden', relation !== '기타');

  const dateInput = dateGroup.querySelector(`input[name="dateId"][value="${CSS.escape(reservation.dateId)}"]`);
  if (dateInput) dateInput.checked = true;
  renderAvailability();

  const timeInput = timeGroup.querySelector(`input[name="timeId"][value="${CSS.escape(reservation.timeId)}"]`);
  if (timeInput) timeInput.checked = true;
}

function clearReservationSelections() {
  relationGroup.querySelectorAll('input[name="relation"]').forEach((input) => {
    input.checked = false;
  });
  dateGroup.querySelectorAll('input[name="dateId"]').forEach((input) => {
    input.checked = false;
  });
  relationOther.value = '';
  otherRelationField.classList.add('hidden');
  timeGroup.replaceChildren();
}

function payload() {
  return {
    student: studentSelect.value,
    relation: selected('relation'),
    relationOther: relationOther.value.trim(),
    dateId: selected('dateId'),
    timeId: selected('timeId'),
    pin: pinInput.value.trim()
  };
}

async function sendJson(url, options) {
  const response = await fetch(url, {
    ...options,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload())
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || '요청을 처리하지 못했습니다.');
  return body;
}

form.addEventListener('change', (event) => {
  if (event.target.name === 'relation') {
    otherRelationField.classList.toggle('hidden', event.target.value !== '기타');
    if (event.target.value !== '기타') relationOther.value = '';
  }
  if (event.target.name === 'dateId') {
    const checkedTime = timeGroup.querySelector('input[name="timeId"]:checked');
    if (checkedTime) checkedTime.checked = false;
  }
  renderAvailability();
  setMessage('');
});

relationOther.addEventListener('input', renderAvailability);
studentSelect.addEventListener('change', () => {
  pinInput.value = '';
  clearReservationSelections();
  renderAvailability();
  applyExistingReservationDefaults();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('');
  if (!studentSelect.value) {
    setMessage('학생 이름을 선택해 주세요.', 'error');
    return;
  }
  if (!relationLabel()) {
    setMessage('관계를 선택해 주세요.', 'error');
    return;
  }
  if (!selected('dateId') || !selected('timeId')) {
    setMessage('날짜와 시간을 선택해 주세요.', 'error');
    return;
  }
  if (!/^\d{4}$/.test(pinInput.value.trim())) {
    setMessage('PIN 숫자 4자리를 입력해 주세요.', 'error');
    return;
  }

  submitButton.disabled = true;
  try {
    const result = await sendJson('/api/reservations', { method: 'POST' });
    state = result.state;
    renderAvailability();
    setMessage(result.action === '예약 변경' ? '예약이 변경되었습니다.' : '예약되었습니다.', 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    submitButton.disabled = false;
  }
});

cancelButton.addEventListener('click', async () => {
  if (!studentSelect.value) return;
  if (!/^\d{4}$/.test(pinInput.value.trim())) {
    setMessage('PIN 숫자 4자리를 입력해 주세요.', 'error');
    return;
  }
  cancelButton.disabled = true;
  try {
    const result = await sendJson('/api/reservations', { method: 'DELETE' });
    state = result.state;
    renderAvailability();
    setMessage('기존 예약이 취소되었습니다.', 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    cancelButton.disabled = false;
  }
});

async function boot() {
  const response = await fetch('/api/state');
  state = await response.json();
  renderStaticOptions();
  renderAvailability();

  const events = new EventSource('/api/events');
  events.onmessage = (event) => {
    state = JSON.parse(event.data);
    renderAvailability();
  };
}

boot().catch((error) => setMessage(error.message, 'error'));

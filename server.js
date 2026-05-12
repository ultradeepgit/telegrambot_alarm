import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { auth, sheets } from '@googleapis/sheets';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'reservations.json');

const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID || '1BCmS85tXN4UZS0EQcN2BFEaBCvpAXk96k6SfLkId13Y';
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME || '';

const students = [
  '김민지', '강건우', '김가영', '김수진', '김영민', '김은빈', '김준혁', '나건수',
  '박경필', '박수연', '박유하', '박현준', '양지석', '오규민', '이정우', '이진호',
  '장은서', '장하리', '정윤서', '정윤우', '조소영', '최서래', '황다현', '백시우'
];

const dates = [
  { id: '2026-05-11', label: '2026년 5월 11일(월)', column: 'B' },
  { id: '2026-05-12', label: '2026년 5월 12일(화)', column: 'C' },
  { id: '2026-05-13', label: '2026년 5월 13일(수)', column: 'D' },
  { id: '2026-05-14', label: '2026년 5월 14일(목)', column: 'E' }
];

const times = [
  { id: '09:10-10:00', label: '09:10-10:00', row: 2 },
  { id: '10:10-11:00', label: '10:10-11:00', row: 3 },
  { id: '11:10-12:00', label: '11:10-12:00', row: 4 },
  { id: '12:10-13:00', label: '12:10-13:00', row: 5 },
  { id: '13:10-14:00', label: '13:10-14:00', row: 6 },
  { id: '14:00-14:50', label: '14:00-14:50', row: 7 },
  { id: '15:00-15:50', label: '15:00-15:50', row: 8 },
  { id: '16:00-16:50', label: '16:00-16:50', row: 9 },
  { id: '17:00-17:50', label: '17:00-17:50', row: 10 }
];

const blockedSlots = new Set([
  '2026-05-14|09:10-10:00',
  '2026-05-11|10:10-11:00',
  '2026-05-12|10:10-11:00',
  '2026-05-13|10:10-11:00',
  '2026-05-11|11:10-12:00',
  '2026-05-12|12:10-13:00',
  '2026-05-13|12:10-13:00',
  '2026-05-11|13:10-14:00',
  '2026-05-12|13:10-14:00',
  '2026-05-13|13:10-14:00',
  '2026-05-14|13:10-14:00',
  '2026-05-11|14:00-14:50',
  '2026-05-13|14:00-14:50',
  '2026-05-14|14:00-14:50',
  '2026-05-12|15:00-15:50',
  '2026-05-14|15:00-15:50'
]);

let queue = Promise.resolve();
const clients = new Set();

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-store');
  }
}));

function slotKey(dateId, timeId) {
  return `${dateId}|${timeId}`;
}

function normalizeRelation(relation, relationOther) {
  if (!['부', '모', '부모 둘 다', '기타'].includes(relation)) return null;
  if (relation !== '기타') return relation;
  const detail = String(relationOther || '').trim().slice(0, 20);
  return detail ? `기타:${detail}` : null;
}

function displayValue(student, relationLabel) {
  return `${student}-${relationLabel}`;
}

function validatePin(pin) {
  const normalized = String(pin || '').trim();
  if (!/^\d{4}$/.test(normalized)) {
    const error = new Error('PIN 숫자 4자리를 입력해 주세요.');
    error.status = 400;
    throw error;
  }
  return normalized;
}

function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pin, salt, 32).toString('hex');
  return { pinSalt: salt, pinHash: hash };
}

function verifyPin(pin, reservation) {
  if (!reservation.pinSalt || !reservation.pinHash) return false;
  const actual = Buffer.from(scryptSync(pin, reservation.pinSalt, 32).toString('hex'), 'hex');
  const expected = Buffer.from(reservation.pinHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function assertReservationPin(body, reservation) {
  const pin = validatePin(body.pin);
  if (!verifyPin(pin, reservation)) {
    const error = new Error('PIN이 일치하지 않습니다.');
    error.status = 403;
    throw error;
  }
  return pin;
}

function isValidSlot(dateId, timeId) {
  return dates.some((date) => date.id === dateId)
    && times.some((time) => time.id === timeId)
    && !blockedSlots.has(slotKey(dateId, timeId));
}

async function ensureData() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, JSON.stringify({ reservations: [] }, null, 2));
  }
}

async function readData() {
  await ensureData();
  const raw = await fs.readFile(DATA_FILE, 'utf8');
  return normalizeData(JSON.parse(raw));
}

async function writeData(data) {
  await ensureData();
  const tempFile = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(data, null, 2));
  await fs.rename(tempFile, DATA_FILE);
}

function withLock(work) {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

function publicReservation(item) {
  return {
    student: item.student,
    relationLabel: item.relationLabel,
    key: item.key,
    dateId: item.dateId,
    timeId: item.timeId,
    dateLabel: dates.find((date) => date.id === item.dateId)?.label || item.dateId,
    timeLabel: item.timeId
  };
}

function normalizeData(data) {
  const seen = new Set();
  const reservations = [];
  for (const item of data.reservations || []) {
    if (!item.student || seen.has(item.student)) continue;
    seen.add(item.student);
    reservations.push({ ...item, key: item.student });
  }
  return { ...data, reservations };
}

function publicState(data) {
  const reservations = data.reservations.map(publicReservation);

  return {
    students,
    relations: ['부', '모', '부모 둘 다', '기타'],
    dates,
    times,
    blockedSlots: [...blockedSlots],
    reservations
  };
}

function broadcast(data) {
  const payload = `data: ${JSON.stringify(publicState(data))}\n\n`;
  for (const client of clients) client.write(payload);
}

function getSheetsClient() {
  const email = process.env.GOOGLE_CLIENT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!email || !privateKey) return null;

  const googleAuth = new auth.GoogleAuth({
    credentials: { client_email: email, private_key: privateKey },
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });
  return sheets({ version: 'v4', auth: googleAuth });
}

async function updateSheetCell(reservation, value) {
  const client = getSheetsClient();
  if (!client) return { skipped: true };

  const date = dates.find((item) => item.id === reservation.dateId);
  const time = times.find((item) => item.id === reservation.timeId);
  if (!date || !time) return { skipped: true };

  const sheetTitle = SHEET_NAME || await getFirstSheetTitle(client);
  await client.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${quoteSheetName(sheetTitle)}!${date.column}${time.row}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[value]] }
  });
  return { skipped: false };
}

async function getFirstSheetTitle(client) {
  const response = await client.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
    fields: 'sheets.properties(sheetId,title)'
  });
  const gidZero = response.data.sheets?.find((sheet) => sheet.properties?.sheetId === 0);
  return gidZero?.properties?.title || response.data.sheets?.[0]?.properties?.title || 'Sheet1';
}

function quoteSheetName(name) {
  return `'${String(name).replaceAll("'", "''")}'`;
}

async function notifyTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { skipped: true };

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Telegram notification failed: ${response.status} ${body}`);
  }
  return { skipped: false };
}

async function runIntegration(label, work) {
  try {
    return await work();
  } catch (error) {
    console.error(`${label} failed:`, error);
    return { failed: true };
  }
}

function validateStudent(body) {
  const student = String(body.student || '').trim();
  if (!students.includes(student)) {
    const error = new Error('학생 이름을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  return { student, key: student };
}

function validateReservationInput(body) {
  const { student, key } = validateStudent(body);
  const relationLabel = normalizeRelation(body.relation, body.relationOther);
  if (!relationLabel) {
    const error = new Error('관계를 선택해 주세요.');
    error.status = 400;
    throw error;
  }
  return { student, relationLabel, key };
}

app.get('/api/state', async (_req, res, next) => {
  try {
    const data = await readData();
    res.json(publicState(data));
  } catch (error) {
    next(error);
  }
});

app.get('/api/events', async (_req, res, next) => {
  try {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    clients.add(res);
    res.write(`data: ${JSON.stringify(publicState(await readData()))}\n\n`);
    res.on('close', () => clients.delete(res));
  } catch (error) {
    next(error);
  }
});

app.post('/api/reservations', async (req, res, next) => {
  try {
    const result = await withLock(async () => {
      const identity = validateReservationInput(req.body);
      const dateId = String(req.body.dateId || '').trim();
      const timeId = String(req.body.timeId || '').trim();
      if (!isValidSlot(dateId, timeId)) {
        const error = new Error('선택할 수 없는 상담 시간입니다.');
        error.status = 400;
        throw error;
      }

      const data = await readData();
      const key = slotKey(dateId, timeId);
      const occupyingReservation = data.reservations.find((item) => slotKey(item.dateId, item.timeId) === key);
      if (occupyingReservation && occupyingReservation.key !== identity.key) {
        const error = new Error('방금 다른 예약자가 선택한 시간입니다. 다른 시간을 선택해 주세요.');
        error.status = 409;
        throw error;
      }

      const previous = data.reservations.find((item) => item.key === identity.key);
      const previousSlot = previous ? { ...previous } : null;
      const pin = previous ? assertReservationPin(req.body, previous) : validatePin(req.body.pin);
      const pinFields = previous
        ? { pinSalt: previous.pinSalt, pinHash: previous.pinHash }
        : hashPin(pin);
      const nextReservation = {
        ...identity,
        dateId,
        timeId,
        ...pinFields,
        updatedAt: new Date().toISOString()
      };

      if (previous) Object.assign(previous, nextReservation);
      else data.reservations.push(nextReservation);

      await writeData(data);
      broadcast(data);

      const value = displayValue(identity.student, identity.relationLabel);
      const action = previous ? '예약 변경' : '새 예약';
      const dateLabel = dates.find((date) => date.id === dateId).label;
      await runIntegration('Google Sheets update', async () => {
        if (previousSlot && (previousSlot.dateId !== dateId || previousSlot.timeId !== timeId)) {
          await updateSheetCell(previousSlot, '');
        }
        await updateSheetCell(nextReservation, value);
      });
      await runIntegration('Telegram notification', () => (
        notifyTelegram(buildTelegramMessage(action, identity, dateLabel, timeId, previousSlot))
      ));

      return { reservation: publicReservation(nextReservation), state: publicState(data), action };
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/reservations', async (req, res, next) => {
  try {
    const result = await withLock(async () => {
      const identity = validateStudent(req.body);
      const data = await readData();
      const index = data.reservations.findIndex((item) => item.key === identity.key);
      if (index === -1) {
        const error = new Error('취소할 기존 예약이 없습니다.');
        error.status = 404;
        throw error;
      }

      assertReservationPin(req.body, data.reservations[index]);
      const [removed] = data.reservations.splice(index, 1);
      await writeData(data);
      broadcast(data);
      await runIntegration('Google Sheets clear', () => updateSheetCell(removed, ''));

      const dateLabel = dates.find((date) => date.id === removed.dateId)?.label || removed.dateId;
      await runIntegration('Telegram notification', () => (
        notifyTelegram(`${removed.student}의 ${removed.relationLabel}가 ${dateLabel} ${removed.timeId} 상담 예약을 취소했습니다.`)
      ));

      return { state: publicState(data) };
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ message: error.message || '서버 오류가 발생했습니다.' });
});

function buildTelegramMessage(action, identity, dateLabel, timeId, previousSlot) {
  if (action === '예약 변경' && previousSlot) {
    const previousDate = dates.find((date) => date.id === previousSlot.dateId)?.label || previousSlot.dateId;
    return `${identity.student}의 ${identity.relationLabel}가 상담 예약을 변경했습니다.\n기존: ${previousSlot.relationLabel}, ${previousDate} ${previousSlot.timeId}\n변경: ${identity.relationLabel}, ${dateLabel} ${timeId}`;
  }
  return `${identity.student}의 ${identity.relationLabel}가 ${dateLabel} ${timeId}에 상담을 신청했습니다.`;
}

await ensureData();
app.listen(PORT, () => {
  console.log(`Booking app listening on http://localhost:${PORT}`);
});

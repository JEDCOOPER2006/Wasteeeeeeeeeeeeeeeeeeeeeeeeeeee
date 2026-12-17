import express from 'express';
import cors from 'cors';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, doc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { firebaseConfig } from './src/lib/firebase';

const app = express();
app.use(cors());
app.use(express.json());

const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
const db = getFirestore(fbApp);

const GATEWAY_EMAIL = 'zaickzaick41@gmail.com';
const GATEWAY_PASSWORD = 'blackmamba';
const DEFAULT_BARANGAY = 'Aplaya';

// Outbound SMS queue held in memory for MacroDroid to send via your phone's SIM
interface QueuedSms {
  id: string;
  to: string;
  text: string;
}
const smsOutbox: QueuedSms[] = [];

function formatPHNumber(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length === 12) return '0' + digits.slice(2);
  if (digits.startsWith('9') && digits.length === 10) return '0' + digits;
  return digits || 'Unknown';
}

async function ensureAuth() {
  if (!auth.currentUser) {
    await signInWithEmailAndPassword(auth, GATEWAY_EMAIL, GATEWAY_PASSWORD);
  }
}

// =========================================================
// 1. INBOUND SMS: Resident reports trash/concern -> Firestore
// =========================================================
app.post('/api/sms-webhook', async (req, res) => {
  try {
    const { sender, message } = req.body;
    if (!sender || !message) {
      return res.status(400).json({ error: 'Missing sender or message' });
    }

    await ensureAuth();

    const phone = formatPHNumber(sender);
    const nowIso = new Date().toISOString();
    const id = String(Date.now());

    await setDoc(doc(db, 'concerns', id), {
      resident: `SMS Sender (${phone})`.slice(0, 80),
      area: DEFAULT_BARANGAY,
      subject: `SMS from ${phone}`.slice(0, 120),
      details: String(message).trim().slice(0, 500),
      status: 'Pending',
      createdBy: GATEWAY_EMAIL,
      createdAt: nowIso,
      source: 'sms',
      senderPhone: phone,
      verified: false,
      receivedAt: nowIso,
    });

    console.log(`[INBOUND SMS SAVED] From ${phone} (${DEFAULT_BARANGAY}): ${message}`);
    return res.status(200).json({ success: true, id });
  } catch (err) {
    console.error('Inbound webhook error:', err);
    return res.status(500).json({ error: 'Failed to save SMS concern' });
  }
});

// =========================================================
// 2. OUTBOUND SMS: Garbage Collector notifies residents
// =========================================================
app.post('/api/notify-residents', async (req, res) => {
  try {
    const { area, status, customMessage } = req.body;
    if (!area || !status) {
      return res.status(400).json({ error: 'Missing area or status' });
    }

    await ensureAuth();

    // Find all registered residents in that barangay who consented to SMS
    const q = query(
      collection(db, 'residents'),
      where('barangay', '==', area),
      where('consent', '==', true)
    );
    const snap = await getDocs(q);

    const text =
      customMessage ||
      (status === 'In Progress'
        ? `VILLANUEVA WASTE ALERT: Our garbage collection truck is ON THE WAY to Brgy. ${area}. Please prepare your waste.`
        : `VILLANUEVA WASTE ALERT: Garbage collection for Brgy. ${area} is CANCELLED / NOT COMING today.`);

    let count = 0;
    snap.forEach((docSnap) => {
      const resident = docSnap.data();
      if (resident.mobile) {
        smsOutbox.push({
          id: `${Date.now()}-${count}`,
          to: formatPHNumber(resident.mobile),
          text,
        });
        count++;
      }
    });

    console.log(`[OUTBOUND QUEUED] ${count} SMS messages queued for Brgy. ${area} (${status})`);
    return res.status(200).json({ success: true, queued: count, message: text });
  } catch (err) {
    console.error('Notify residents error:', err);
    return res.status(500).json({ error: 'Failed to queue resident notifications' });
  }
});

// MacroDroid calls this endpoint to pick up the next SMS to send from your SIM
app.get('/api/next-sms', (_req, res) => {
  const next = smsOutbox.shift();
  if (!next) {
    return res.status(200).send('NONE');
  }
  console.log(`[SENDING VIA PHONE] To ${next.to}: ${next.text}`);
  return res.status(200).send(`${next.to}|${next.text}`);
});


const PORT = 4000;
app.listen(PORT, () => {
  console.log(`2-Way SMS Gateway running on http://localhost:${PORT}`);
});

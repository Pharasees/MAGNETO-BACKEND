// server.js
const express = require('express');
const fetch = require('node-fetch');
const bodyParser = require('body-parser');
require('dotenv').config();

const app = express();
app.use(bodyParser.json());

// Health check
app.get('/health', (req, res) => res.json({ ok: true, service: 'MAGNETO Power Hub Backend' }));

// MAILCHIMP
app.post('/api/subscribe', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Missing email' });

  const API_KEY = process.env.MAILCHIMP_API_KEY;
  const LIST_ID = process.env.MAILCHIMP_LIST_ID;
  if (!API_KEY || !LIST_ID) return res.status(500).json({ error: 'Mailchimp not configured' });

  const dc = API_KEY.split('-')[1];
  const url = `https://${dc}.api.mailchimp.com/3.0/lists/${LIST_ID}/members`;

  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `apikey ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_address: email, status: 'subscribed' })
    });
    const data = await r.json();
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// PAYSTACK
app.post('/api/paystack/init', async (req, res) => {
  const { email, amount } = req.body;
  const KEY = process.env.PAYSTACK_SECRET_KEY;
  if (!KEY) return res.status(500).json({ error: 'Paystack not configured' });

  try {
    const r = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        amount: Math.round(Number(amount) * 100),
        callback_url: process.env.PAYSTACK_CALLBACK || ''
      })
    });
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/paystack/verify', async (req, res) => {
  const ref = req.query.reference;
  const KEY = process.env.PAYSTACK_SECRET_KEY;
  if (!ref) return res.status(400).json({ error: 'Missing reference' });
  try {
    const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
      headers: { Authorization: `Bearer ${KEY}` }
    });
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// M-PESA DARAJA SANDBOX
async function getMpesaToken() {
  const key = process.env.MPESA_CONSUMER_KEY;
  const secret = process.env.MPESA_CONSUMER_SECRET;
  const auth = Buffer.from(`${key}:${secret}`).toString('base64');
  const res = await fetch('https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials', {
    headers: { Authorization: `Basic ${auth}` }
  });
  const j = await res.json();
  return j.access_token;
}

app.post('/api/mpesa/stk', async (req, res) => {
  const { phone, amount } = req.body;
  try {
    const token = await getMpesaToken();
    const shortCode = process.env.MPESA_SHORTCODE;
    const passkey = process.env.MPESA_PASSKEY;
    const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
    const password = Buffer.from(shortCode + passkey + timestamp).toString('base64');

    const body = {
      BusinessShortCode: shortCode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(Number(amount)),
      PartyA: phone.startsWith('0') ? '254' + phone.slice(1) : phone,
      PartyB: shortCode,
      PhoneNumber: phone.startsWith('0') ? '254' + phone.slice(1) : phone,
      CallBackURL: process.env.MPESA_CALLBACK_URL || 'https://example.com/callback',
      AccountReference: 'MAGNETO',
      TransactionDesc: 'Donation'
    };

    const r = await fetch('https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`MAGNETO backend running on ${PORT}`));

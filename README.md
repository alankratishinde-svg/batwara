# Batwara — split the bill by saying who had what

**Live:** https://batwara-ruddy.vercel.app

Snap a bill. Say *"everyone shared the pizza, only A and B had the paneer, add 300 for the cab, A and C only."*
Batwara turns that into exact shares, explains every rupee, and tells you the fewest UPI transfers that settle it.

## How it works (receipt → settlement)

```
photo ──► /api/scan ──► open-weight vision model (Gemma 4 via OpenRouter, free)
                         returns lines, GST, discounts, total + "unsure" flags
                         server checks: lines + charges vs printed total → warnings
voice ──► /api/listen ─► Deepgram Nova-3 (multilingual: English + Hinglish, names as keyterms)
text/voice ► /api/command ► model returns OPERATIONS only (set_split, add_extra, ...)
                         never amounts it computed itself; ambiguous → asks one question
browser: applyOps()  ──► validates every person/item reference, all-or-nothing
         compute()   ──► deterministic integer-paise engine, exact fractions,
                         one rounding step per person, totals always reconcile
         PUT /api/expenses/:id ─► Neon Postgres, optimistic version check,
                         full snapshot per change in bw_activity (audit + undo)
reply ──► /api/speak ──► Deepgram Aura reads the answer aloud (voice in → voice out)
```

**The AI never does arithmetic.** It only proposes edits. `src/lib/engine.ts` does all money maths in paise.

### Calculation rules
- Each line is split as an exact fraction among its people (equal, quantity, %, or exact ₹).
- Taxes, service charge and discounts follow consumption (proportional to each person's items); tips default to equal. Both can be switched per charge.
- Each person's total is rounded **once**. Leftover paise go to the largest remainders, ties to whoever owes least, so nobody is off by more than 1 paisa and the shares always add up to the bill. The breakdown shows that as a "Rounding" line.
- Settle-up is greedy largest-debtor → largest-creditor, at most n−1 transfers. Recorded payments reduce what is left. Nothing is paid automatically.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in the three keys
node --env-file=.env.local scripts/db-setup.mjs
npm run dev
```

| Variable | What for | Cost |
|---|---|---|
| `OPENROUTER_API_KEY` | bill reading + understanding instructions (free `:free` open-weight models only) | ₹0 |
| `DEEPGRAM_API_KEY` | speech-to-text (Nova-3) and spoken replies (Aura) | $200 free credit |
| `DATABASE_URL` | Neon Postgres connection string | free tier |
| `AI_MODELS` (optional) | comma list of OpenRouter models to try in order | |

Secrets stay server-side; the browser never sees a key.

## Tests

```bash
npx vitest run   # 15 tests: engine (brief's ₹483.33/₹483.33/₹333.34 example, GST+discount, refunds,
                 # quantity/percent/amount, removed people, multi-payer settle-up) + operation validation
```

Manual QA done on local and production: sample scan → people → full demo sentence → correction → undo → reload (persisted),
non-bill photo (rejected with reason), bad input (400), stale edit (409), 375px mobile layout, voice routes.

## Data model (Neon)
- `bw_expenses` — one row per tab: the validated JSON document (`src/lib/types.ts`) + version.
- `bw_activity` — every change: source (scan/manual/voice/text/undo/settle), summary, full snapshot.
- `bw_ai_log` — model, latency, success. Never the receipt or the user's words.
- `bw_rate` — Postgres rate limiter (hashed IPs).
- `bw_receipts` — scanned bill photos (JPEG, bytea), linked to their tab, served at `/api/receipts/:id` only once claimed by a tab.

**History** (`/history`): every tab opened on this device, with its bill photo, totals, status filters, search, and every payment (pending and marked paid).

## Demo script (2 minutes)
1. Home → **Try a sample dinner bill**. The scan line runs; the model reads 3 items, CGST, SGST, ₹1,260.
2. Add **Aditi, Bilal, Chirag** (tap the quick names). Default: everyone shares everything.
3. Tap the mic and say: *"Split the pizza between all three. Aditi and Bilal shared the paneer, Chirag didn't eat it. Everyone shared the drinks. Add a hundred rupees tip. Also a cab of 300, only Aditi and Chirag, Chirag paid for it."*
4. Watch rows flash and the ticked change list; the reply is spoken back.
5. Tap **Chirag** → every line: pizza ₹200, soda ₹100, GST ₹7.50 + ₹7.50, tip ₹33.33, cab ₹150, rounding ₹0.01 = ₹498.34. Footer: shares add up to ₹1,660 ✓.
6. Say *"Actually Chirag also had some paneer"* → numbers change → **Undo**.
7. Show honesty: say *"split the dessert with Rahul"* → it asks which item, changes nothing.
8. **Settle up** → 2 payments; **Share** sends a WhatsApp-ready summary with the link.

## Design
Direction "The product performs" (taste-skill, seed 1588177549): the home page is the product working. The hero is a live
sample bill split by the real engine as you tap faces or phrases (no AI call). One face (Switzer), flat dark plum ground,
one coral-pink accent on actions, no gradients, glass, shadows or monospace. Gate: `lint.mjs` 0 FAIL, `inspect.mjs` 0 FAIL
on home, bill page and history.

Photos and video (credited in the page footer):
- "Gujrati thali" by tanbis19, CC BY 2.0, Flickr
- "Paneer Tikka" by Jamie from Toronto, CC BY 2.0, Wikimedia Commons
- "Hand holding a cutting glass of Indian masala chai" by Dev Jadiya, CC BY-SA 4.0, Wikimedia Commons (video poster)
- "A Tuktuk, a local auto rickshaw, standing in the street at night" by Satyam Vishwakarma, CC0, WordPress Photo Directory
- Video "Making chai in Kumbakonam" by Arian Zwegers, CC BY 2.0, Wikimedia Commons

## Known limits
- PDFs: the first page is rendered in the browser (pdf.js) and read like a photo. HEIC opens in Safari; other browsers ask for a JPEG. Free models take ~5–15 s per call.
- History is per device (tab links kept in the browser), since there is no login.
- No login: a tab is reachable by its unguessable link, like a shared doc.
- Free OpenRouter models can be rate limited at peak; the app falls back to a second model, then tells the user to retry or type.

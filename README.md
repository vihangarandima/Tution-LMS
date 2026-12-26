# Yasiru Lakpriya, A/L Political Science: tuition LMS

Students can open a class only for the months they have paid for. The teacher can also send WhatsApp messages to many numbers at once.

## Run it

    npm install
    npm run dev

Open http://localhost:3000. If there is no `.env.local`, copy `.env.example` to it and set `ADMIN_PHONE` and `ADMIN_PASSWORD` (at least 8 characters) before the first start. That creates the teacher's login. Changing them later does not change an existing login.

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Put it online with Render

`render.yaml` describes the site and its database. About $13 a month on 26 December 2026: $7 for the site, $6 for the database, plus a little for database storage and for traffic over 5 GB.

1. Put this folder in a **private** GitHub repository.
2. In Render, choose **New > Blueprint** and pick the repository.
3. Fill in the teacher's name, mobile number and a new strong password, and the bank details students pay into.
4. When it finishes, open the `onrender.com` address and log in as the teacher. The online site starts empty.
5. Add the other settings (PayHere, Zoom, WhatsApp) later under the site's **Environment** page.

Render can restore the database to any moment in the last 3 days. Download an export from time to time for longer keeping.

To run the tests on a real, empty PostgreSQL database, set `TEST_DATABASE_URL` and run `npm test`.

## Before going live

Set these in the server's environment. `.env.example` lists every name.

1. **Hosting:** a normal, always-running Node server with HTTPS. Long WhatsApp sends run inside it, so short-lived serverless hosting is not suitable.
2. **Database:** `DATABASE_URL` for PostgreSQL. The local `.data/` database is for development only.
3. **PayHere:** merchant ID and secret for your domain, `APP_URL` set to the public address, and `PAYHERE_SANDBOX=false` when ready for real payments.
4. **Zoom:** a paid account and a Server-to-Server OAuth app that may create meetings and add registrants.
5. **WhatsApp:**
   - A Meta business account, a phone number for the WhatsApp Cloud API, a permanent token, and a payment method.
   - Message templates approved in WhatsApp Manager. Variables may be in the body text only.
   - Webhook `https://YOUR-SITE/api/whatsapp/webhook`, subscribed to `messages`. It brings in delivery reports and STOP replies.

New Meta business accounts can message 250 people in 24 hours. Verifying the business is one way to raise that to 2,000. If Meta stops a send, the page shows why and has a Continue button.

### Registering the WhatsApp number

After the three `WHATSAPP_` values are in `.env.local`:

    npm run whatsapp:check       # looks only, changes nothing
    npm run whatsapp:register    # asks for a 6-digit PIN

Meta allows 10 registration tries per number in 72 hours. After changing the display name, wait for approval and run `npm run whatsapp:register -- --again`.

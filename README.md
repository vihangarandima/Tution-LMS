# Yasiru Lakpriya, A/L Political Science: tuition LMS

Students can open a class only for the months they have paid for. The teacher can also send WhatsApp messages to many numbers at once.

## Run it

    npm install
    npm run dev

Open http://localhost:3000. If there is no `.env.local`, copy `.env.example` to it and set `ADMIN_PHONE` and `ADMIN_PASSWORD` (at least 8 characters) before the first start. That creates the teacher's login. Changing them later does not change an existing login.

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Put it online for free

The site runs on Render's free plan (`render.yaml`) and the database on Neon's free plan. Do not use Render's free database: it is deleted after 30 days.

1. In Neon, create a project in **AWS Asia Pacific (Singapore)** and copy its connection string.
2. In Render, choose **New > Blueprint** and pick the repository.
3. Fill in the connection string, the teacher's name, mobile number and a new strong password, and the bank details students pay into.
4. When it finishes, open the `onrender.com` address and log in as the teacher. The online site starts empty.
5. Add the other settings (PayHere, Zoom, WhatsApp) later under the site's **Environment** page.

Limits of the free plans on 26 December 2026:

- The site sleeps after 15 minutes without visitors. The next visitor waits about a minute.
- The database holds 1 GB, including slips and uploaded files. Share large files and recordings as links.
- Neon can restore only the last 6 hours. Download an export often.
- Render advises against free sites for real business use. Move to a paid plan before taking card payments, because PayHere's payment message can arrive while the site is asleep.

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

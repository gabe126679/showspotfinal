# ShowSpot Web (showspot.albanyfirst.org)

Mini ShowSpot on the web: show pages, flyer QR codes, guest or account tickets, door check-in.
Shares the ShowSpot Supabase project (myqrzbdxvfqhcrsiintm) with the iOS app and the AFM Portal.

## Routes
- `/` upcoming listed shows
- `/s/:slug` show page + reserve (guest or log in / sign up)
- `/t/:code` ticket with QR (code format SS-XXXX-XXXX)
- `/flyer/:slug` printable flyer + downloadable QR
- `/door/:slug` door check-in (camera scanner, needs the show's door PIN)
- `/account` log in / sign up, your tickets
- `/privacy`, `/support` (for the App Store listing)

## Backend
- Tables: `web_shows` (public show listing), `web_show_secrets` (door PINs, service-role only),
  plus `tickets.holder_name/holder_email/source` columns.
- Edge function `web-tickets` (supabase/functions/web-tickets): actions `reserve`, `get`, `checkin`.
  Secrets: `RESEND_API_KEY` (ticket emails), optional `TICKET_FROM_EMAIL`, `WEB_SITE_URL`.
- Demo shows use `shows.show_status = 'demo'` so the iOS app ignores them.

## Dev
npm install && npm run dev
Deploy: Netlify site `showspot-web` (build `npm run build`, publish `dist`).

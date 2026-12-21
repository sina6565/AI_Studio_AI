# Launch campaign (14 days)

- [CAMPAIGN_CALENDAR_EN.md](CAMPAIGN_CALENDAR_EN.md) — English content calendar
- [CAMPAIGN_CALENDAR_FA.md](CAMPAIGN_CALENDAR_FA.md) — تقویم محتوای فارسی

Site side: hero band on `/` and the “Feature of the day” page `/launch` (code in `frontend/src/launch/`, copy in `frontend/src/i18n/locales/campaign.*.json`). Dates come from `LAUNCH_DATE` (`VITE_LAUNCH_DATE` at build time, default 2027-01-03 10:00 Tehran); today's card is picked from the date.
Hark does not post to social networks; posts are for the owner to publish.

Daily drops (2 films/teasers + text posts + images + a partner/investor angle per day): `frontend/src/content/campaign-days.json` is the single source for the site feed (on `/launch` and inside each world). Add a film by putting the file under `frontend/public/` and setting its `src`; `src: null` shows the poster as "Teaser coming". The calendars above list each day's drops for social.

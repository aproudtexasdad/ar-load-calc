# Moving this into Tool Belt

The app is built so it can drop into Tool Belt (`aproudtexasdad/ARS-Forms`) without a rewrite.

**Already shared with Tool Belt**
- Sign-in: Tool Belt's Supabase project and accounts (`js/config.js`).
- Roles: `manager` and `administrator` see everyone's jobs, same as `public.is_manager()`.
- Data: `public.load_jobs` (see `supabase/migration-072-load-jobs.sql`), following the
  `load_calcs` pattern (`user_id → profiles`, `touch_updated_at`, own-row RLS plus a manager policy).
- Colors: Tool Belt's `--navy` / `--red` palette and `ars-logo.png`.

**Framework-free modules (copy as-is into `lib/load-guided/`)**
- `js/calc.js` — the block load math. No DOM.
- `js/questions.js` — the house interview and help-me-decide trees.
- `js/steps.js` — the walk-through for every section.
- `js/report.js` — the PDF. In Tool Belt, swap `loadLib()` for `import { jsPDF } from 'jspdf'`.
- `js/ar.js` — WebXR measuring. Needs `three`.

**What changes on the move**
1. `js/store.js` → replace `window.supabase.createClient(...)` with Tool Belt's
   `createClient()` from `lib/supabase/client.js`. Every query stays the same.
2. `js/app.js` renders with template strings. Wrap it in a client component at
   `app/(app)/load-guided/page.jsx` that mounts it into a `<div>`, or port the screens
   to JSX one at a time. Either way the modules above don't change.
3. Add `'load_guided'` to Tool Belt's tool list so `canUse()` controls who sees it.
4. Run `migration-072-load-jobs.sql` if it hasn't been run already. Jobs saved from the
   standalone app are already in that table, so nothing needs to be moved.

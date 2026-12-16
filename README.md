# Handy Dandy Load Calculator

Standalone AR block-load estimator for Android tablets (Chrome + ARCore via WebXR).
Static site — no build step. Serve over HTTPS (WebXR requires it).

- `js/calc.js` — block load engine. All coefficients in `DEFAULTS` (DFW design conditions).
  Not an ACCA Manual J calculation; never label it as one.
- `js/ar.js` — WebXR measuring: floor corners → outline, wall top → ceiling height, window corners.
- `js/app.js` — screens, local storage, results, print to PDF.
- `node test.mjs` — engine tests (compares against the ARS worksheet).

## Sign-in
Uses Tool Belt's Supabase accounts. Put the project's **anon public** key in `js/config.js`
and run `supabase/migration-072-load-jobs.sql` once in the Supabase SQL editor.
Without the key the app runs on the tablet only.

See `MERGE.md` for moving it into Tool Belt.

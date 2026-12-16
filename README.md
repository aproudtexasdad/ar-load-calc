# Load Calc

Standalone AR block-load estimator for Android tablets (Chrome + ARCore via WebXR).
Static site — no build step. Serve over HTTPS (WebXR requires it).

- `js/calc.js` — block load engine. All coefficients in `DEFAULTS` (DFW design conditions).
  Not an ACCA Manual J calculation; never label it as one.
- `js/ar.js` — WebXR measuring: floor corners → outline, wall top → ceiling height, window corners.
- `js/app.js` — screens, local storage, results, print to PDF.
- `node test.mjs` — engine tests (compares against the ARS worksheet).

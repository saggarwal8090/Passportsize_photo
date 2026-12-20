# Passport Photo Studio

Browser-local React + TypeScript photo editor built with Vite, Tailwind CSS, Canvas, React Easy Crop, MediaPipe, IMG.LY, jsPDF and JSZip.

## Run

Requires Node.js 22 or newer.

    npm install
    npm run dev
    npm test
    npm run build
    npm run preview

Deploy the `dist` directory. Vercel and Netlify build configuration is included. Webcam requires HTTPS or localhost and explicit browser camera permission.

## Implemented

Multiple JPG/PNG/WebP uploads with browser EXIF decoding; webcam capture; selection and deletion; manual cropping, zoom and rotation; horizontal/vertical export flips; brightness, contrast, saturation and grayscale; AI background removal and face positioning; preset/custom dimensions in mm/cm/inches/pixels; custom DPI; solid/dashed/double borders; optional expanded borders; PNG/JPEG/WebP/PDF export; iterative target-size encoding; ZIP export; mixed-photo multipage PDF sheets; paper presets and custom dimensions; theme and responsive layout; bounded settings history.

JPEG exports write JFIF density; PNG exports write pHYs with CRC. PDF image dimensions derive from actual output pixels and DPI. Rounding to whole pixels can differ slightly from the entered physical size. Maximum output is 40 million pixels and 16384 per side. Sources are limited to 30 MB and 60 million pixels. Photos exist only in current tab memory and are not stored persistently.

## Important limitations / incomplete requirements

This is a working implementation, not yet the complete production-ready specification. Manual segmentation brushes, edge smoothing, mask undo/redo, per-photo crop state, individual border sides, white margins, aspect lock, exposure/sharpness/warmth/highlights/shadows, eye/headroom controls, independent sheet margins/spacing, manual row/column layout, custom cut-line styling, raster print-sheet exports, project persistence and Web Worker processing are not implemented. Settings undo does not cover crop gestures, uploads or AI masks. Auto enhance applies conservative fixed adjustments, not image analysis. Background removal is user-triggered. The main crop viewport shows source pixels; the small output preview shows applied edits. Print preview is illustrative; PDF uses physical layout calculations. Transparent JPEG output cannot preserve alpha. The AI face centring uses an approximate viewport offset and needs browser testing. AI failure can be addressed by manual crop or retaining the original background; there is no manual masking fallback yet. There is no automated browser/mobile/camera/AI integration suite yet. Upscaling does not restore lost detail.

## AI downloads and licensing

Photos are processed on-device. The initial AI request downloads model/runtime assets from vendor CDNs; an internet connection is required. These dependencies should be self-hosted and audited before production deployment. IMG.LY background-removal 1.7.0 is AGPL licensed; comply with its source-disclosure obligations or obtain a commercial licence before distributing a proprietary application. See https://github.com/imgly/background-removal-js . MediaPipe is pinned to 0.10.22-rc.20250304; see its package notices and model licences. The current AI modules are dynamically loaded on demand. No paid API or database is used.

## Verification

Unit tests cover required pixel calculations, invalid/oversized dimensions, basic border unit conversion, sheet capacity and JPEG/PNG density fields. They do not establish government document compliance. Confirm the destination authority's photo requirements and print using Actual Size / 100%, never Fit to Page.

Validation: production build and nine unit tests passed. Dev server launched at http://localhost:5173/. npm audit reports two remaining high-severity entries through IMG.LY's Zod dependency; production release requires resolving or replacing that dependency. jsPDF and Vitest were upgraded to patched versions. Browser interaction and AI-model execution have not been verified.

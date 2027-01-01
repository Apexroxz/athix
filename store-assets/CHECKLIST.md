# Store Assets & Readiness Checklist

## Folder Structure

- `metadata.md` — App name, category, short/full descriptions, keywords, form notes
- `privacy-policy.html` — Static 1-page offline-first Privacy Policy (host at a public HTTPS URL before submission)
- `icon/512x512.png` — Copied from `public/icon-512.png` (**verify exact 512×512 PNG**)
- `screenshots/dark/` — Dark-mode phone screenshots (`390×844` CSS @ DPR — **check exact pixel dimensions below**)
- `feature-graphic/1024x500.png` — **MISSING (create before submitting to Samsung Galaxy Store / PhonePe / Aptoide)**

## Store Asset Dimension Checklist

| Asset | Required Size | Status |
| --- | --- | --- |
| App Icon | `512 × 512` PNG | Copied to `icon/512x512.png` |
| Feature Graphic / Banner | `1024 × 500` PNG/JPG | **Ready** (`feature-graphic/1024x500.png`) |
| Phone Screenshots (Portrait) | Typically `1080 × 1920` or `390 × 844`+ (min 2–4 shots; Samsung wants `>= 320px` short edge, `<= 3840px` long edge, max 2:1 or 9:16 ratio) | **Present** in `screenshots/dark/` (`390×844` CSS viewport; verify pixel ratio if a store requires `>= 1080px` height) |
| Privacy Policy URL | Public HTTPS link | **Live** at `https://athix-d800d.web.app/privacy-policy.html` |
| Support Email | Public email address | Add to `metadata.md` and store console |

## Android Build / Compliance Audit

| Check | Status | Notes |
| --- | --- | --- |
| `compileSdkVersion` | `37` (in `android/variables.gradle`) | Meets & exceeds API 36 (Android 16) |
| `targetSdkVersion` | `37` (in `android/variables.gradle`) | **Action recommended:** add `targetSdkVersion rootProject.ext.targetSdkVersion` explicitly inside `android/app/build.gradle` `defaultConfig` |
| `minSdkVersion` | `26` (Android 8.0) | Good broad compatibility |
| 16KB Page Size Support | **Compliant** | Zero `.so` native libraries packaged in APK (`mergeReleaseNativeLibs NO-SOURCE`); AGP `9.4.1` / Gradle `9.8.2` |
| Signing Config | `android/keystore.properties` **present** | Waiting for user confirmation before building a new signed APK |
| Current Version | `1.9.35` (`versionCode 46`) | Same package ID `app.athix.workout` |

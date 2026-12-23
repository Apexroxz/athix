# Athix Engineering & UI Rules

1. **React Hook Safety:** Never place `useState`, `useEffect`, `useMemo`, `useCallback`, or `useRef` after an early `return` statement.
2. **Mobile-First Layout (390×844):** Every view, dialog, and chart must maintain `document.documentElement.scrollWidth <= document.documentElement.clientWidth` with zero console errors and zero failed requests.
3. **100% Offline-First:** Never add runtime network calls, remote CDNs, or external API dependencies. All datasets, fonts, and logic must bundle locally.
4. **Zero-Bloat UI:** Keep secondary utilities (plate math, warm-ups, 1RM %, superset pairing) inside `••• More` or `Options` sheets rather than cluttering primary set rows.
5. **Clean Android Builds:** Keep `android:allowBackup="false"` in `AndroidManifest.xml` so uninstalling/reinstalling never restores stale WebView storage.

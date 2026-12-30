# SocietyMitra — Android Mobile App Scaffold (Resident & Gatekeeper)

This folder contains the **Capacitor Android** wrapper configuration pointing directly at the compiled React web app (`../frontend/dist`).

## Prerequisites
- Node.js 20+
- Android Studio (with Android SDK & JDK 17+)

## Build Steps
1. Build the frontend bundle from the project root:
   ```bash
   npm run build --workspace=frontend
   ```
2. Install Capacitor CLI & Android platform inside `mobile-android/`:
   ```bash
   cd mobile-android
   npm init -y
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   npx cap sync android
   ```
3. Point `capacitor.config.json` `server.url` to your deployed backend/HTTPS domain (or local LAN IP for tablet Gatekeeper testing).
4. Open in Android Studio and build APK / AAB:
   ```bash
   npx cap open android
   ```

## Recommended Device Profiles
- **Resident App**: Phone portrait layout (My Flat, Bills, QR Guest Pass, Helpdesk, Amenities, Polls).
- **Gatekeeper App**: 8"–10" landscape/portrait tablet pinned in kiosk mode on `/gate-console` with camera permission enabled for visitor photo capture.

# Android-only RECORD build

The normal `npm run build` and `capacitor.config.json` remain the website/PWA build path.
The Android workflow uses `capacitor.config.android.json`, which intentionally has no
remote `server.url`: the APK bundles its own web assets and loads the live backend API.

## Required GitHub secret

Set repository secret `VITE_API_URL` to the deployed backend API base URL, including
the `/api` suffix (for example, `https://your-api-host.example/api`). Use the exact
production API URL already configured for the live RECORD website. Do not use the
website URL unless it is also the API host.

## Build

Push to `native-android-premium-ui` or run the **Build RECORD Android APK** workflow
manually. Download the `RECORD-android-debug` artifact from the workflow run.

## Updating an existing installation

The app ID remains `in.keeprecord.journal`. Android only installs an update over an
existing app when the APK is signed with the same signing certificate and has a higher
version code. This workflow currently creates a debug APK for testing; it will not
replace an existing differently signed release installation. A release update needs
the original signing keystore and its passwords stored as GitHub Actions secrets.

The Android-only style layer is gated by Capacitor's native Android runtime check.
The hosted website and PWA do not receive these native styles.

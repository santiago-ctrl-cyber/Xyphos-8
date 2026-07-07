# XYPHOS-7 — Complete iOS App Store Publishing Runbook

The game is release-ready: full touch controls, controller support, pause,
privacy policy page, and an App Store listing pack (APPSTORE_LISTING.md).
Follow these phases in order. Rough timeline: 1 afternoon of setup,
then 1-3 days of Apple review.

---

## PHASE 1 — Put the server in the cloud (~30 min, free)

The app needs an always-on server. Render.com free tier works.

1. Create a GitHub account (github.com) if you don't have one, and a new
   repository named `xyphos-7`. Upload this whole game folder to it
   (GitHub web UI: "uploading an existing file" — drag the folder contents in).
2. Create a free account at https://render.com and choose
   **New → Web Service → connect your GitHub repo**.
3. Settings: Runtime **Node**, Build command: *(leave empty)*,
   Start command: `node server/index.js`, Instance type: **Free**.
4. Deploy. You get a URL like `https://xyphos-7.onrender.com`.
5. VERIFY: open that URL in a browser — the game must load and play.
   Also open `https://YOUR-URL/privacy.html` — that's your privacy policy URL.
   (Bonus: because it's https, voice chat now works for every player.)

Note: free Render instances sleep after inactivity; first load can take ~40s.
The $7/month tier removes that if the game gets real players.

## PHASE 2 — Wrap it as an iOS app with Capacitor (~30 min)

On your Mac, in the game folder (server NOT running):

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios
```

Edit `capacitor.config.json`: replace the `server` section with your real URL:

```json
"server": { "url": "https://xyphos-7.onrender.com" }
```

Then:

```bash
npx cap add ios
npx cap open ios
```

(Install Xcode from the Mac App Store first — it's free and big.)

## PHASE 3 — Icon, identity, device test (~30 min, still free)

1. In Xcode's left sidebar open **App → App → Assets → AppIcon** and drag in
   the 1024x1024 icon (download command is in APPSTORE_LISTING.md).
2. Click the top-level "App" project → General tab:
   - Display Name: `XYPHOS-7`
   - Bundle Identifier: `com.erick.xyphos7` (must be globally unique)
   - Version: `1.0`, Build: `1`
3. Signing & Capabilities tab → add your Apple ID under Team.
4. **Microphone permission** (required because of voice chat): open
   `App/App/Info.plist` and add key
   `Privacy - Microphone Usage Description` with value
   `Voice chat with your squad while playing.`
5. Plug in your iPhone, select it as the run target, press ▶.
   On the phone: Settings → General → VPN & Device Management → trust yourself.
   PLAY IT. This on-device test is free — no developer program needed yet.

## PHASE 4 — Apple Developer Program ($99/year)

1. Enroll at https://developer.apple.com/programs/enroll (takes ~1 day to approve).
2. Back in Xcode → Signing: switch Team to your new paid team.

## PHASE 5 — Upload the build

1. In Xcode: select target "Any iOS Device (arm64)".
2. Product → Archive (takes a few minutes).
3. In the Organizer window that opens: **Distribute App → App Store Connect →
   Upload** and accept the defaults.

## PHASE 6 — Create the listing & submit (~45 min)

At https://appstoreconnect.apple.com:

1. My Apps → **+ → New App**: platform iOS, name `XYPHOS-7: Alien Wave Survival`,
   your bundle ID, SKU `xyphos7`.
2. Fill every field from **APPSTORE_LISTING.md** (description, keywords,
   subtitle, promo text, category, age rating answers).
3. App Privacy → Data Collection: **Data Not Collected**.
   Privacy Policy URL: `https://YOUR-URL/privacy.html`.
4. Screenshots: take at least three 6.7-inch shots on your iPhone
   (sizes + content suggestions in APPSTORE_LISTING.md).
5. Pricing: Free (you can add pricing later).
6. Under "Build", pick the build you uploaded in Phase 5.
7. Paste the reviewer notes from APPSTORE_LISTING.md into App Review notes.
8. **Submit for Review.** Typical wait: 24-72 hours.

## If Apple rejects (it happens — don't panic)

- "Guideline 4.2 minimum functionality": reply pointing out full touch
  controls, offline-independent native shell, controller support, and
  multiplayer; attach a gameplay video. Wrapped games with real controls
  routinely pass on appeal.
- "Guideline 2.1 crashed on launch": almost always the Render server was
  asleep during review. Upgrade Render to the $7 always-on tier, resubmit.
- Microphone question: point to the in-game mic toggle + Info.plist string.

## After launch — updating the game

Game code changes → push to GitHub → Render redeploys automatically →
every player has the new version on next launch. **No Apple resubmission
needed** unless you change the native shell (icon, permissions, Capacitor).

## Costs recap
- Render server: free (or $7/mo for always-on — recommended at launch)
- Apple Developer Program: $99/year
- Everything else: $0

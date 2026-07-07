# XYPHOS-7 — App Store Connect listing pack

Copy-paste these into App Store Connect when you create the listing.
(Reviewed & updated for Apple's 2026 rules — age-rating bands, UGC moderation, export compliance.)

## App name (30 chars max)
XYPHOS-7: Alien Wave Survival        (29 chars — OK)

## Subtitle (30 chars max)
Build, blast & survive waves         (28 chars — OK)

## Promotional text (170 chars)
Waves of aliens every 30 seconds. Build bases, pilot hover-speeders, call orbital strikes, and hold the line with your squad — solo or with friends over voice chat.

## Description
XYPHOS-7 is a voxel survival shooter set on a bioluminescent alien planet.

Every 30 seconds, a wave of 120+ hostiles pours out of the hives — stalkers,
grays, spitters, crawlers, and armored brutes that get tougher and meaner
with every assault. Hold them off with your laser pistol, full-auto pulse
repeater, and rocket launcher. Chain 5 kills for gunship air support; chain 13
and unleash a squadron orbital strike.

You're not alone: astronaut guards fight (and fall) beside you, build cover
walls under fire, and rescued survivors join your squad. Twin Haven Stations
offer sanctuary — ride the elevator up, catch your breath among the consoles,
and follow the light beams home when you're lost.

FEATURES
- Infinite procedurally generated alien world: crystal wastes, fungal jungles,
  acid flats, floating isles, colonies, hives, and outposts
- Wave defense with 5 enemy breeds that scale in strength
- 3 weapons with magazine reloads + block building with 8 materials
- Hover-speeders and multi-seat shuttles - first one in drives
- Jetpack with cloud trail, third-person mode, 4 astronaut skins
- Rescue missions, kill streaks, xeno core loot
- Online multiplayer with live voice chat and friendly-fire consequences
- In-game player reporting, blocking, and muting for a safer community
- Radar with threat tracking and real local time
- Full touch controls + Bluetooth controller support

Can you make it back?

## Keywords (100 chars, comma-separated — no spaces after commas)
voxel,survival,alien,shooter,wave,defense,sandbox,multiplayer,building,coop,fps,base
(Tip: don't repeat words already in the name/subtitle — Apple indexes those too.
 So "survival" is already covered by the name; swapped in "sandbox/fps/base".)

## Category
Games > Action  (secondary: Adventure)

## Copyright (required field)
2026 Erick <your last name>

## Support URL (REQUIRED field — must be a web page, not an email)
Use a simple page you control. Easiest: your own game serves one already —
  https://xyphos-7.onrender.com/privacy.html
Or make a tiny support.html with your contact email and host it the same way.
(Marketing URL is optional — you can leave it blank.)

## Age rating — UPDATED SYSTEM (Apple retired 12+/17+; new bands are 4+, 9+, 13+, 16+, 18+)
In App Store Connect: App Information -> Age Ratings -> Set Up / Edit -> answer the
7-step questionnaire. The new required sections are: In-App Controls, Capabilities,
Medical/Wellness, and Violent Themes. Answer honestly:
- Violent themes — Cartoon or Fantasy Violence: FREQUENT/INTENSE (shooting stylized aliens)
- Realistic violence, blood/gore, horror: NONE (voxel characters, light bursts, no blood)
- Capabilities — does the app let users communicate / share content: YES (text + live voice)
- Is that user-generated content MODERATED: YES — report, block, and mute are built in,
  plus a first-launch community-rules agreement. (Saying it's moderated keeps the rating
  down; UNmoderated chat forces a higher rating.)
- Unrestricted web access: NO
- Medical/wellness, gambling, loot boxes, contests, drugs, nudity, profanity: NONE
=> Expected result under the new system: **13+** (driven by frequent fantasy violence + chat).
If you'd rather cap your audience higher, you may manually set a higher minimum age.

## App Privacy (the "nutrition label" section — separate from the questionnaire)
- Answer: "Data Not Collected."
  Rationale: callsign, skin, position, block edits and (optional) voice are sent to the
  server only to run multiplayer, in real time, and are not stored to a profile, not linked
  to your identity, and never used for tracking or ads. Voice is relayed live, never recorded.
  This qualifies under Apple's ephemeral-processing exception, so nothing needs to be declared.
- Privacy policy URL (REQUIRED): https://xyphos-7.onrender.com/privacy.html  (served by the game)

## App icon (hard rules)
- 1024x1024 PNG, sRGB or P3, FLATTENED with NO transparency/alpha channel, and NO rounded
  corners (Apple rounds them automatically). Text in an icon is allowed but discouraged.
- You have two options that both meet this: the icon Claude generated
  (XYPHOS-7-icon-1024.png) or your Higgsfield one — just confirm it has no alpha channel.
- Drop it into Xcode: Assets.xcassets -> AppIcon (1024 slot; Xcode auto-makes the rest).

## Screenshots (required)
Take on your iPhone playing via Safari or the TestFlight build. One iPhone set now covers
all sizes; use the largest:
- 6.9" (iPhone 16 Pro Max): 1320 x 2868  — OR  6.7" (15 Pro Max): 1290 x 2796
- Provide at least 3 (up to 10). Show: a wave fight with the banner, a station + beacon,
  speeder flight, and build mode. Have the touch controls visible in at least one shot.
- iPad screenshots only if you enable iPad support.

## Export compliance (asked at every upload)
This app uses only standard HTTPS/WSS encryption, so it's exempt. To stop Xcode asking
each time, add this to ios/App/App/Info.plist:
  <key>ITSAppUsesNonExemptEncryption</key>
  <false/>
Then answer "No" if prompted.

## Review notes (paste into "Notes for the reviewer" — IMPORTANT for the chat/voice review)
Multiplayer runs on the developer's own server; each player only shares a session with
people who have that server's address. No account is required — to demo, just tap DEPLOY.

Safety / user-generated content: A community-rules screen must be accepted on first launch.
In chat, every player message has a report-and-block control (the flag icon); blocking a
player mutes both their text AND their live voice. A basic profanity filter is applied to
chat. Reports are logged server-side and reviewed by the developer, who acts on abuse within
24 hours. Contact: santiagoxxerick1@gmail.com. Voice is relayed live between players and is
never recorded or stored.

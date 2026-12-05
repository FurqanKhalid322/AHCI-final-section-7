# CityPulse — Community-Validated Civic Infrastructure Reporting App

CS3014 Applied Human Computer Interaction · FAST-NU Faisalabad · Fall 2026 · **Project Phase 4 working prototype**

CityPulse lets a citizen photograph a civic fault (pothole, dead streetlight, leaking pipe), tags it with location and time, and posts it to a city feed. Neighbours upvote it, and at **10 upvotes** the report is escalated to the municipal department. The reporter tracks it from *Reported* to *Resolved*.

**Live app:** https://furqankhalid322.github.io/AHCI-final-section-7/

## What this prototype covers

| Core task (Phase 3) | Screens | Taps from Home |
|---|---|---|
| **T1** — Report a pothole I have just passed on my commute | S-05 → S-07 → S-08 → S-09 | 5 |
| **T2** — Upvote a hazard someone in my city has already reported | S-05 → S-10 | 2 |
| **T3** — Switch the app to Urdu and report a broken streetlight | S-05 → S-16 → S-07 → S-08 → S-09 | 8 (5 after the first time) |

All 12 screens from the Phase 3 screen list are built: S-02 App Walkthrough, S-05 Home / City Feed, S-06 Map View, S-07 Photo Capture, S-08 Report (Category & Pin), S-09 Submission Confirmation, S-10 Issue Detail & Upvote, S-11 My Reports, S-12 Report Status Timeline, S-14 Search & Filter, S-16 Profile & Settings, and S-17 FAQ.

- **Front end only.** There is no back end. Reports are realistic dummy data for Faisalabad (`js/data.js`), and everything you do (upvotes, new reports, language) is saved in your browser's local storage.
- **Test login:** none needed. The app opens signed in as the persona *Hamza Ali*.
- **Languages:** English and Urdu (right-to-left, Noto Nastaliq Urdu).

## How to run

**Option 1 — open the live link** (above) on a phone or a laptop. On a laptop the app appears in a phone frame, with a *Demo states* panel beside it.

**Option 2 — run locally.** You only need Python, or any static file server:

```bash
git clone https://github.com/FurqanKhalid322/AHCI-final-section-7.git
cd AHCI-final-section-7
python3 -m http.server 8000
# open http://localhost:8000
```

No build step and no packages to install: the app is plain HTML, CSS and JavaScript.

## Demo states (for markers and the demo video)

On a laptop, the panel next to the phone frame switches on situations so every state can be seen:

- No internet
- Empty city
- Slow network (loading skeletons)
- Server error
- GPS unavailable
- Camera permission denied
- Notifications blocked
- Session expired

"Reset all data" restores the original dummy data.

The same switches work as URL parameters, for example `?offline=1`, `?empty=1`, `?servererr=1`, `?gpsfail=1`, `?camdeny=1`, `?lang=ur`, `?reset=1`.

**Camera:** on a phone the real camera opens (allow permission). On a laptop a simulated viewfinder with a sample pothole photo is used, so the flow can be demonstrated without pointing a webcam at a road.

## Project structure

```
index.html        app shell + phone frame + demo panel
styles.css        design tokens (colours, type, spacing) and all components
js/app.js         router, screens, states, validation, interactions
js/data.js        mock reports, roads and areas (Faisalabad)
js/i18n.js        every English and Urdu label
js/icons.js       Material Symbols Rounded icons (inline SVG)
assets/fonts      Inter, Noto Nastaliq Urdu
assets/photos     report illustrations drawn by the group (SVG)
```

## Who built what

| Member | Roll no. | Contribution |
|---|---|---|
| Furqan Khalid (group leader) | 24F-0663 | Working app integration, screen documentation, repository and submission |
| Teeman Nasir | 24F-0803 | Design system and components, states and error handling |
| Areeha Shahnawaz | 24F-0679 | Design alternatives A/B and critique, Figma prototype |

## Credits

- **Fonts:** [Inter](https://fonts.google.com/specimen/Inter) and [Noto Nastaliq Urdu](https://fonts.google.com/noto/specimen/Noto+Nastaliq+Urdu) (SIL Open Font License), via Fontsource
- **Icons:** [Material Symbols Rounded](https://fonts.google.com/icons) (Apache License 2.0)
- **Illustrations and map:** drawn as SVG for this project; no stock photos
- **AI assistance:** declared in Section 1 of the Phase 4 report

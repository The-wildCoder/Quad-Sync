# Quad Sync

Sync action cam, stick cam and DVR footage of FPV flights. Open source (MIT).

Windows installer: double-click `Installer-erstellen.bat`. The installer appears in `dist`.
It bundles FFmpeg (ffmpeg-static, GPL-3.0).

Needs Node.js 20+. Run `npm install`, then `npm start`. `npm test` checks sync and export.

Workflow: import or drop videos, press **Auto create**, adjust, then **Export MP4**.
Roles are guessed from file names and size; change them or the main video in the side panel.

**Auto create** trims all videos to the time they all cover. **Fine offset** adds up to ±2 s on top of the
synchronized offset without changing it. Trimming a video by hand ends the automatic equal length.

## Sponsor overlays
Press **Sponsors**, import PNG, SVG or WebP logos, then drag one onto the preview or the sponsor track.
Transparent background preferred (PNG/SVG). No background images preferred.

Select a logo to edit position, transform, opacity, animations and timing in the right panel.
Delete removes it, Ctrl+D duplicates, arrow keys nudge 1 px (Shift: 10), Alt while dragging turns snapping off.
Sponsor times count from the start of the finished video.

Put logo files into the `sponsor-logos` folder (**Open logo folder**). They appear when you return to the app;
a subfolder becomes a category. Deleting a logo in the app also deletes its file there.
Placements on the timeline are not saved: there is no project saving yet.

## Code
`core.js` (layouts, sync, export graph), `main.js` (FFmpeg), `index.html` (interface),
`sponsor.js` (animation and export plan, shared by preview and export), `sponsor-ui.js` (sponsor interface), `library.js` (logo storage).

Limits: sync analyzes the first 30 minutes of audio,
does not correct clock drift, and needs a sound both recordings share; no multiple cuts per video, project saving.

# Changelog

## 2.4.17

- The cleanup no longer stands at 0% for half a minute. Short videos start at once, and while something is loaded or tested, the bar moves and says what is going on.
- The test that finds the fastest way to clean runs by itself in the background, once after the installation and after every update.

## 2.4.16

- New in the sidebar: Lens. It straightens the bent edges of wide-angle FPV cameras, in the preview and in the export.
- Website and Android app: goggle recordings (AVI) whose recorder writes wrong lengths are read completely. Before, only the first picture was imported.
- Website and Android app: the cleanup saves every 20 seconds of video. After an interruption it goes on from there instead of starting again.
- Website: a clear message when the browser cannot store a video.

## 2.4.15

- Sticks calculated from a goggle recording stay calm during breakup: disturbed pictures are found and left out, and the average of the good ones before and after takes their place.

## 2.4.14

- Forgot to rename Lux and Miko to 1.1. Their changes are already in 2.4.13: they are faster. The networks themselves are the same as in 1.0.

## 2.4.13

- Match clips also finds goggle recordings that were split into several files. Parts placed only by their file number are marked "Follows on"; please check them.
- Cleanup on Windows is faster. Each PC tests once per model which way is the fastest, and again every week. On a Radeon RX 7600 XT, Lux and Miko take about a quarter less time and Soren about 9% less.
- Cleanup in the browser: in some browsers the graphics chip failed and the much slower processor did the work. Now the graphics chip is used there, too.
- The model selection shows quality, PC usage and time of each model.

## 2.4.12

- The desktop app looks for updates right at the start, so the answer is there as soon as the window is.
- "Could not look for updates" is gone. After a failed search the app tries again every 5 minutes while it is open.

## 2.4.11

- Clean a DVR folder: noise at the start and at the end of a recording is cut off, picture and sound. Noise in between, for example between two packs, stays.
- Sticks can be dragged from the side panel onto the picture and land where you let go.
- Web version: Soren 1.1 only works in the downloaded version, the browser offers Lux and Miko.

## 2.4.10

Thanks to [MRV FPV](https://www.instagram.com/mrv_fpv/) for the detailed report and the measurements from a real Mac!

- Cleanup: only what the timeline still shows is cleaned (with a second of room around it), not the whole recording. The panel says how much that is. Extending a cut later cleans just the missing piece, and the export window says when something is not cleaned yet.
- Macs: clicking "Clean up video" while the time was still being measured could skip the graphics chip for good and leave a slower way saved. Macs measure again once.
- Measured on a real Mac with Apple silicon (seconds per frame): Lux 0.08 through WebGPU against 0.47 without; Soren 0.20 through the other way, which Quad Sync picks by itself.

## 2.4.9

- Sound recordings (for example "pack 1.m4a") can be synced too, with "Sync videos" and "Match clips". They are matched by what both microphones heard (claps, voices, motors) and are only heard, not shown. Add them with "Add videos", in "Match clips", or by dropping them together with the videos; a sound file dropped alone is still music.

## 2.4.8

- Clean a DVR folder: the progress bar, the time left and the buttons are always fully visible, also in a small window. The rest scrolls.
- Website: the browser tab shows the Quad Sync logo.

## 2.4.7

- Fixed: once a video was cleaned, the preview froze and could not be played any more. This was broken since 2.4.4. Projects with a cleaned video play again.
- A single video no longer says that it is not synced yet.

## 2.4.6

- Preview: the playback bar is now right below the video and as wide as it, with a gap in between, instead of beside the Play button.

## 2.4.5

- "Clean a DVR folder": the clean copies go into a new folder beside the chosen one, "cleaned" plus its name. "FPV/Goggle Footage" gets "FPV/cleaned Goggle Footage". The original files are never touched. Copies that older versions made are still recognized.
- "Clean a DVR folder" skips videos that are nothing but noise. You can still tick them by hand.
- "Clean a DVR folder" ends with a picture that shows three random places before and after, only where something was recorded. It is saved with the clean copies.
- The start menu says that "Clean a DVR folder" leaves your original files untouched.
- Forgot to rename Soren to 1.1. Its changes are already in 2.4.0 and 2.4.2: about 1.6 times faster on Windows, faster in the browser, and on Macs with Apple silicon it runs on the graphics chip through Metal (not tried on a real Mac yet). The network itself is the same as in 1.0.

## 2.4.4

The first three points were suggested by [RaphDuf](https://github.com/RaphDuf). Thank you!

- Preview: magnify it with the mouse wheel, two fingers or the buttons above it, and move the view by dragging. The video and its export stay the same.
- "Position and size" shows how far a layout zooms into a video to fill its frame. From there you can zoom in or back out to the whole picture, and move the picture in its frame.
- Layout window: sliders and number fields for position, size, zoom and crop. A layout keeps the zoom and crop of every camera.
- Safari: a cropped video now looks cropped in the preview, too.
- Export on the desktop: a cropped picture is no longer up to two pixels beside the place shown in the preview.

## 2.4.3

- License: the character patterns that read the on-screen display are now our own drawing (scripts/osd-patterns.js), and the package `ffmpeg-static` is replaced by a small script of our own. FFmpeg itself is the same program as before.
- Sticks: other characters on the screen are no longer taken for a current reading.

## 2.4.2

- Preview: while the playhead is dragged, all videos follow together. Before, one of them kept standing still, up to several seconds behind.
- Start menu: "Clean a DVR folder" cleans all videos of a folder, one after the other. The copies keep their sound and go into the folder "Cleaned"; the original files stay as they are. Desktop only.
- Sound: a video that is recognized as a goggle recording, or set to DVR, is only muted while another camera is heard. Before, a single video could lose all its sound that way. The export warns when everything is muted.
- A double click or double tap on a slider or its name brings back the usual value.
- Sticks: every style can show either the stick down to the center or a trail behind the tip, with adjustable strength and length.
- Layouts remember logos, images and texts, the standard ones such as Gfil Profile included: "Save logos and texts in this layout" keeps them with position, size and animation. A new layout starts with the logos that are on the video.
- Texts, logos and images can only be added once there is a video.
- License: the software stays under the PolyForm Noncommercial License. New is the permission to use the app for paid work, too, and what you create with it is free (CC0). Selling QuadSync or its code is not allowed. See NOTICE.
- Cleanup on Macs with Apple silicon runs on the graphics chip through Metal from the first video on. Before, short videos could end up mostly on the processor. This has not been tried on a real Mac.

## 2.4.1

- Syncing no longer gives up with "Too little sound and movement to compare". When the usual comparison finds nothing, a second one looks at sound, movement and take-off together. Clips of a few seconds are often enough for it.
- Where the place is not certain, the most likely one is used and marked, and "Next suggestion" steps through up to six places that could fit.
- Web and Android: a video whose picture cannot be decoded is played and watched instead, and its sound still counts. Before, one failed step made the whole video count as silent and still. On all systems a damaged end no longer spoils the rest of a video.
- Goggle recordings are no longer matched to a stick cam by chance.
- Export: the file can be given a name.
- Update: after "Later", a button next to the version number still starts the update.

## 2.4.0

- Cleanup shows the estimated time for the current video and the chosen model. The first time for each model, a few pictures are cleaned to measure it.
- Web and Safari: cleanup is faster with all three models. The whole network runs on the graphics chip, and pictures are read and saved while it works. The models are the same.
- Web and Safari: syncing and Match clips watch several videos at once, beside the page, which stays responsive. Clips that cannot belong to the flight are skipped, as in the desktop app.
- Mac with Apple silicon: the cleanup tries once which way of computing is the fastest on this Mac (Core ML, its newer format, or Metal) and how many parts of a video it can clean side by side. A way that draws a different picture is not used.
- Mac: Match clips reads videos ahead from the drive, and external drives side by side.
- Syncing and Match clips measure once whether the graphics card or the processor reads large videos faster on this computer, and use the faster one.
- Cleanup on Windows: if the graphics card has too little memory for three parts at once, the video is cleaned in one part as before.
- Cleanup: the time left is no longer far too high in the first seconds.
- Match clips is much faster: videos on a hard disk are read one after the other instead of all at once, processor and graphics card decode together, the small copies of GoPro (LRV) and DJI (LRF) cameras are used where they exist, and the likeliest clips come first.
- Match clips: the time left is shown during the search, and a sound tells when it is done.
- Match clips: choose for all clips at once whether they are DVR, action cam or stick cam, or let the app detect it. Detecting is much more reliable and takes seconds.
- Match clips: "Remove all clips" empties the list. The video files stay where they are.
- Match clips: a weak match from another day is shown as "Not sure" instead of being used. With many clips the cards in the list are no longer squashed.
- Cleanup on Windows: three parts of a video are cleaned side by side, about twice as fast with Lux and Miko and 1.6 times with Soren. The models are the same.
- The start screen shows whether you have the newest version, and has a link to GitHub.
- Cleanup: the AI note for Miko and Soren is gone. Lux is described as the lightest and weakest model.

## 2.3.2

- New layout Blurred background: the main video is shown whole and sharp, and fills the frame behind it, softly blurred, instead of black bars. For 16:9 and 4:3 videos in portrait, and 4:3 videos in landscape.
- Preview: cropped edges no longer stay visible when a video does not fill its box, and transitions show the old scene instead of black.

## 2.3.1

- Cleanup: the model selection shows how strong each model is: Lux is Low, Miko is Medium, Soren is Super.
- Cleanup: the Before / After divider no longer flickers while seeking and playing, and is only there when the video has been cleaned with the chosen model.
- Automatic colors make a clear difference now: stronger colors, real contrast, a brighter middle in dark videos and whites without a colour cast.
- Automatic colors: choose between no color grading, color grading, and color grading with exposure, which also takes back overexposed places. The comparison opens at the point of the video where the difference is clearest.
- Colors: four new sliders, Tint, Soften highlights, Midtones and Punch.
- Export: new file type Instagram Reel. It uses the right settings and hands the finished video to Instagram, on phones straight to the app.

## 2.3.0

- Cleanup: new model Soren 1.0. It is the best one so far for heavy noise, and repairs badly damaged spots with the pictures before and after.
- Cleanup: "Model selection" with three models. Low clean is now called Lux, High clean is now called Miko. Clean videos in existing projects stay as they are.
- Cleanup: a note that Miko and Soren clean better thanks to AI, but look a bit AI-generated.
- Cleanup: compare the result with the original or with any other model you have already used.

## 2.2.2

- iPhone and Android: while the phone prepares the chosen videos, a window now says so. It can take minutes for large videos.
- Reading several videos for Match clips shows a progress bar.
- iPhone: added videos could stay without a picture, or not arrive at all.

## 2.2.1

- The frame around sticks, texts, logos and images stayed in the preview after switching to another project or preset, or after undo. It now disappears with them.
- Choosing another tool on the left also takes the selection frame away.

## 2.2.0

- **Images** are their own tool: lay photos and pictures (PNG, JPG, WebP, SVG) over the video, like logos.
- **New layout** also takes logos, images and texts. They are saved with the layout.
- Cleanup preview: before and after always show exactly the same picture.
- Export: a video with many cuts lost one picture per cut, so the picture ran ahead of the sound. Fast scenes showed doubled pictures. Both are fixed.
- **Web and Android** have the new sync, the editing tools, cleanup and sticks too. Cleanup there needs a device whose browser can use the graphics chip (WebGPU).
- After every cleanup the app shows the video with and without automatic colors side by side. Click the one you like.
- Right-click a video to add, compare or remove the automatic colors later.
- Cleanup: a clear warning that High clean can look AI-generated.
- Ctrl + mouse wheel over the preview zooms into the video under the pointer. The export shows the same.
- Gfil Profile: the action cam is always on top, the goggle recording lies on the stick cam below.
- Animations while files are dragged into the window and loaded.
- Cleanup: a slider switches between Low clean (natural) and High clean (removes static and specks much better, but can look AI-generated).
- Sound: noise reduction (heard in the export).
- Right click anywhere opens a menu with every action. What is not possible at that place is grey.
- Timeline: sound has its own tracks, with mute and solo. Markers with notes. Things snap to cuts, markers and the playhead. Magnetic (gaps close) or free (gaps stay).
- Tools: select, razor, slip, slide. Drag the button between two scenes to move the cut. Delete with or without a gap, duplicate.
- Speed from 10 to 1000 percent, speed ramps and backwards.
- Rotation (also with keyframes), crop, blur and sharpen.
- Volume points on the sound track, left/right, bass, mids, treble and a compressor.
- Cleanup: new option "Remove black specks" for the black and white dashes of a weak signal. Compare it with the original or with the cleanup without this option.
- Sync recognizes stick cams that are worn on the body or carried around before and after the flight.
- Sync finds and repairs jumps in the clock of goggle recordings. The original file stays as it is.
- When nothing else matches, the take-off is lined up: first movement of the drone, motor sound or hands on the sticks.
- Cleanup no longer pauses between pictures and runs with high priority.
- Cleanup: removes lines, noise and wrong colours from analog recordings with a neural network, with a before/after divider in the preview.
- Full screen button next to the preview (or press F).
- Sticks: shows your stick movements, calculated from how the quad turns and how the battery voltage drops.
- Messages no longer cover the 9:16 / 16:9 switch, and importing videos shows none.

## 2.1.3

- Updates show how far the download is. The window shows the full version number.

## 2.1.1

- **Updates:** Windows and Linux (AppImage and deb) find new versions on GitHub by themselves and install them after you agree. Android and macOS tell you and open the download.
- **Web and Android sync:** shortened videos, videos whose sound or picture starts late and goggle recordings with lost pictures were off by up to a second or more. They now match the desktop app. The preview on phones catches up after a jump.
- **Web and Android:** syncing, Match clips and the export work on in the background. If iOS pauses them, they continue when you come back.
- **Settings:** clearer spacing on phones; the theme is called "Same as device".

## 2.0.0

Changes since 0.1.0.

### New platforms
- macOS (Intel and Apple silicon), Linux (AppImage and deb) and Android 10+, next to Windows.
- Web version for iPhone and iPad with its own phone layout. Videos stay on the device.

### Sync
- Uses motor pitch as well as camera movement and stick movements, and corrects the inexact clock of goggle recorders.
- **Match clips:** pick one clip and a folder of others, and it finds the ones from the same flight.
- Recognizes the camera type (DVR, action cam, stick cam) by itself.
- "Auto create" is now called **Sync videos**.

### Editor
- Timeline editing: split, trim, reorder, transitions, keyframes, undo and redo.
- Your own layouts.
- Texts with animations, next to logos.
- Your own music.
- Volume from 0 to 1000 % (before: 200 %), automatic sound balance, one-sided DVR sound plays on both ears.

### App
- Projects that save themselves.
- English, German, Spanish and French.
- Light and dark theme.
- Export also as MOV, MKV, WebM, GIF or MP3, next to MP4.

The web and Android versions have the features of the desktop app. Projects are kept on the device.

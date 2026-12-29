# Changelog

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

# Arcade shorts

The arcade serves the checked-in MP4s and WebP posters directly. The web build and player have no Python or FFmpeg dependency.

To redraw all three shorts, install Python 3, Pillow with WebP support, and FFmpeg with the libx264 encoder on the PATH. The checked-in versions were rendered with Python 3.12, Pillow 13.0.0 and FFmpeg 7.1.6.

```sh
python3 tools/shorts/render.py
```

This replaces all six files in `arcade/public/shorts/`. The script draws each scene on a 384 × 216 pixel grid and doubles the resolution with nearest-neighbor scaling. Each 12-second MP4 has 240 frames, H.264 video in yuv420p format, a fast-start index and no audio stream. Each poster comes from a specific frame in its short.

| File | Story | Scene function |
| --- | --- | --- |
| 1.mp4 | Bongo vs. Gravity | gravity |
| 2.mp4 | Midnight Overdrive | overdrive |
| 3.mp4 | Panic at the Picnic | picnic |

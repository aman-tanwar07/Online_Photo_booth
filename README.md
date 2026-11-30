# Online Photo Booth

A free, no-signup photo booth that runs entirely in the browser. Turn on your webcam, pick a filter, layout and frame, and the booth counts down and snaps a strip of photos you can download as a PNG.

Nothing is uploaded anywhere: the camera feed and the photos stay on your device.

## Features

- Live mirrored camera preview
- Countdown (3, 5 or 10 seconds) with a flash on each shot
- Layouts: 4-photo strip, 3-photo strip, 2×2 grid, or a single photo
- Filters: Natural, B&W, Noir, Sepia, Vintage, Warm, Cool, Pop (the preview matches the final photo)
- Frames: White, Black, Pink, Mint, Lilac, Kraft and a film-strip style
- Optional caption and date printed under the photos
- Download as PNG, or share straight from your phone where the browser supports it
- Press <kbd>Space</kbd> to start the booth

## Run it locally

It's plain HTML, CSS and JavaScript with no build step. Browsers only allow camera access on `https` or `localhost`, so serve the folder rather than opening the file directly:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploy on GitHub Pages

1. In the repo, go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, and save.
3. After a minute the booth is live at `https://<your-username>.github.io/<repo-name>/`.

## Files

- `index.html` – page structure
- `style.css` – styles (light and dark mode)
- `app.js` – camera, countdown, filters, strip composition and download

# Miles Apart Photo Booth

![Themes](docs/screenshots/themes.png)

A free, no-signup photo booth that runs entirely in the browser. Turn on your webcam, pick a filter, layout and frame, and the booth counts down and snaps a strip of photos you can download as a PNG.

Long-distance friends can use it together: one person creates a room and sends the link, the other joins from their own device, and you appear side by side in every shot.

Nothing is uploaded anywhere: the camera feed and the photos stay on your devices.

## Features

- Live mirrored camera preview
- Countdown (3, 5 or 10 seconds) with a flash on each shot
- Layouts: 4-photo strip, 3-photo strip, 2×2 grid, or a single photo
- Filters: Natural, B&W, Noir, Sepia, Vintage, Warm, Cool, Pop (the preview matches the final photo)
- Themes: Classic, Airmail, Retro 80s, Kawaii, Concert Night, Y2K and Film, each with its own background, photo borders, font and stickers (stickers can be turned off)
- Pick your name and country: your flag appears on the strip with "hello" in your language, and in a two-person booth the strip shows both flags, both greetings and how many km apart you are
- Optional caption and date printed under the photos
- Download as PNG, or share straight from your phone where the browser supports it
- Press <kbd>Space</kbd> to start the booth

### Long-distance booth (two people, two devices)

1. Press **Invite a friend** and send them the link (or the 6-letter room code).
2. Your friend opens the link and presses **Join**. You can see and hear each other.
3. Either of you presses **Start the booth together**. The countdown runs on both screens at once, and every photo shows you side by side (the person who created the room is on the left).
4. Filter, layout, frame, timer and caption stay in sync, and each of you gets the finished strip to download.

This uses WebRTC through [PeerJS](https://peerjs.com/). The free PeerJS server only introduces the two browsers; video goes directly between them. On some strict networks (some offices or mobile carriers) a direct connection isn't possible and the friends won't be able to connect; that would need a TURN relay server.

For local testing you can point the app at your own PeerJS server with `?peer=host:port`.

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

When you change `style.css`, `data.js`, `app.js` or the fonts, bump the `?v=` number on their links in `index.html` so visitors don't get an old cached copy.

## Files

- `index.html` – page structure
- `style.css` – styles (light and dark mode)
- `data.js` – countries, greetings and the strip themes
- `assets/emoji` – flag and sticker graphics from [Twemoji](https://github.com/jdecked/twemoji) (CC-BY 4.0)
- `assets/fonts` – fonts from [Fontsource](https://fontsource.org/) (SIL Open Font License)
- `app.js` – camera, countdown, filters, two-person rooms, strip composition and download

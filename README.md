# Orbit for iPad

The iPad version of Orbit. It runs as a full-screen Home Screen web app and shows whatever Spotify is playing, with these visuals:

| Swipe through | What it is |
|---|---|
| **Vinyl Deck** | An amber record half off the left edge with spin-up and coast-down physics. The tonearm tracks through the song, the album art is the label, and kinetic lyrics sit beside it. |
| **Constellation** | Lyrics land word by word as gold stars joined by lines, with a comet on the current word. |
| **Halo Wave** | The cover in a circle with wavy rings, bass ripples, and kinetic lyrics. |
| **Messages** | The song plays out as an iMessage conversation, with typing dots during pauses. |
| **ASCII Art** | The cover redrawn as live text art. It scrambles out and decodes in when the song changes. |

The app also has:
- **Screen-edge glow.** It's off for ASCII Art, like on the Mac.
- **Controls.** ⏮ ⏯ ⏭ buttons at the bottom, and ⋯ for settings.
- **A calm "Paused" screen.** It appears when music has been paused for 30 seconds or nothing is playing.
- **Keep-awake.** The screen stays on while music plays and for one minute after it pauses.

The visuals are ported from the Mac app's Swift code (`Vinyl.swift`, `Constellation.swift`, `Messages.swift`, `AsciiArt.swift`, `EdgeGlow.swift`, `HeroViews.swift`), so they use the same timings, physics and colours.

---

## One-time setup (about 10 minutes, done by you, not your friend)

### 1. Put it online with GitHub Pages
1. On github.com, click **New repository**. Name it `orbit-ipad`, make it **Public**, and click **Create**.
2. Click **uploading an existing file**. Drag in **everything inside this folder** (`index.html`, `manifest.webmanifest`, and the `js`, `icons` and `assets` folders), then click **Commit changes**.
3. Open the repo's **Settings → Pages**. Under *Branch*, pick **main** and **/(root)**, then click **Save**.
4. After about a minute the page shows your address: **`https://YOUR-USERNAME.github.io/orbit-ipad/`**.

### 2. Point your Spotify app at it
Use the same Spotify app your Mac Orbit uses.
1. Go to developer.spotify.com/dashboard, open your app, and click **Settings → Edit**.
2. Under **Redirect URIs**, add your address exactly, *including the slash at the end*:
   `https://YOUR-USERNAME.github.io/orbit-ipad/`
   Keep the Mac one (`http://127.0.0.1:8974/callback`) too.
3. Click **Save**.
4. Open the **User Management** tab and add your friend's **name and the email of her Spotify account**.
   Spotify now allows **5 people** per app in development mode, and the app only works while **your** Premium is active.

### 3. Add your Client ID
1. In the GitHub repo, open `js/config.js` and click the ✏️ pencil.
2. Replace `PASTE_YOUR_CLIENT_ID_HERE` with your Client ID, which is on the same Spotify settings page.
3. Click **Commit changes**. Wait about a minute for Pages to update.

### 4. Test it yourself first
Open the address on your Mac or phone, tap **Connect Spotify**, and play something. If it works for you, send her the link.

---

## What she does
1. She opens the link in **Safari** on the iPad.
2. She taps **Share**, then **Add to Home Screen**, then **Add**. Orbit walks her through this on screen.
3. She opens **Orbit** from her Home Screen and taps **Connect Spotify**, then **Agree**. She only does this once.
4. Each time she opens it, she taps once to start. This lets the mic listen. If she turns the mic off in ⋯, the tap screen goes away.

**Using it:** play music in Spotify, then open Orbit. She can swipe left or right to change the visual, use the buttons for play/pause and skip, and tap **⋯** for settings: the mic, the edge glow, Messages colours, and Disconnect.

## How it works
- **Now playing:** Orbit asks Spotify what's playing every 2.5 seconds (5 seconds when paused, plus a check right when a song should end). Between those checks it keeps its own smooth clock, so the lyrics stay in step with the song.
- **Lyrics:** from LRCLIB, using the same search and matching as the Mac app. If only plain lyrics exist, Orbit times them across the song automatically.
- **Mic mode:** the iPad's microphone hears the music in the room and drives the beat. It's analysed live in memory and never recorded or sent anywhere. If the mic hears nothing while Spotify plays (with headphones, for example), a built-in beat takes over automatically.
- **Login:** Spotify's PKCE login. The Client ID is public by design and there's no secret. The login stays on her iPad.

## Troubleshooting
| She sees | Fix |
|---|---|
| "Spotify won't share playback…" | Her Spotify email isn't in your app's **User Management** list, or your Premium has lapsed. |
| "INVALID_CLIENT: Invalid redirect URI" | The address in the Spotify dashboard has to match exactly, trailing `/` included. You can also set `redirectUri` in `js/config.js`. |
| The Connect screen comes back every launch | She connected in Safari, not in the Home Screen app. Those keep separate logins, so she should connect once inside the Home Screen app. |
| Mic is blocked | iPad **Settings → Apps → Safari → Microphone**: set it to **Ask** or **Allow**, then reopen Orbit. |
| Visuals feel fake with headphones | That's expected. With headphones the mic can't hear the music, so the built-in beat runs instead. |

**Demo without Spotify:** add `?demo` to the address (for example `…/orbit-ipad/?demo`). It plays two made-up songs with original covers and lyrics.

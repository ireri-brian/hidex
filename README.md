# VaultX 🛡️

A premium, localized, and ultra-secure video vault application featuring a stealth calculator facade, dynamic chunk streaming, and completely offline AES-256-CTR military-grade encryption.

## Features
- **Calculator Facade**: The exact URL serves a fully functioning calculator interface. The Vault is only unlocked by typing the secret access code (`1234=`).
- **Zero-Trace Streaming**: Your MP4/TS videos are AES-encrypted onto your hard drive. When watching them, VaultX decrypts the data directly into your browser's memory via HTTP Range Requests, meaning the raw file is *never* reconstructed on your disk.
- **Auto-Ingestion Pipeline**: Drop raw videos into the `import/` folder and trigger "Auto-Ingest" to have the Node backend securely encrypt them, generate preview thumbnails, and instantly wipe the originals from your computer. 
- **Dynamic Secure Thumbnails**: Zero-footprint backend thumbnail extraction that encrypts picture buffers into your Vault alongside your video data using `ffmpeg-static`.
- **Cinematic Player & Playlists**: Build custom overlapping playlists, seamlessly utilize hardware media keyboard buttons, and batch-select bulk actions.
- **Custom Modals**: All system alerts and confirmations are beautifully designed as frosted-glass HTML modals.

## Installation & Usage
1. Clone this repository.
2. Run `npm install` to install dependencies (`express`, `multer`, `ffmpeg-static`, `cors`).
3. Run `npm start` (or `node src/server.js`).
4. Visit `http://localhost:3000`.
5. Enter `1234=` on the calculator to enter the Vault.

## Security Disclaimer
This application is designed strictly for local offline usage. Maintain absolute control over your `data/db.json`, as it holds the universally-generated AES Master Key required to decrypt your vault contents. Do not push your `data` directory to public repositories.

*Built entirely with local Vanilla JS, HTML, CSS, and Node.js.*

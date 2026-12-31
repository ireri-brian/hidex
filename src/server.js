const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const cryptoLib = require('./lib/crypto');
const db = require('./lib/db');
const { execFile } = require('child_process');
const util = require('util');
const execFileAsync = util.promisify(execFile);
let ffmpegStatic = null;
try { ffmpegStatic = require('ffmpeg-static'); } catch (e) { }

const app = express();
const PORT = 3000;

// Set up temporary upload directory for multer
const tmpDir = path.join(__dirname, '..', 'tmp');
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR);
}

const IMPORT_DIR = path.join(__dirname, '..', 'import');
if (!fs.existsSync(IMPORT_DIR)) {
    fs.mkdirSync(IMPORT_DIR);
}

const EXPORT_DIR = path.join(__dirname, '..', 'export');
if (!fs.existsSync(EXPORT_DIR)) {
    fs.mkdirSync(EXPORT_DIR);
}

const upload = multer({ dest: tmpDir });

app.use(express.json());
// Serve the frontend
app.use(express.static(path.join(__dirname, '..', 'public')));

// 1. Get All Data
app.get('/api/data', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json(db.getDb());
});

// Playlist routes
app.post('/api/playlist', (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Name required' });
    const pl = db.createPlaylist(name);
    res.json(pl);
});

app.post('/api/playlist/:id/add', (req, res) => {
    const { videoId } = req.body;
    const success = db.addVideoToPlaylist(req.params.id, videoId);
    res.json({ success });
});

// 2. Upload and Encrypt Video
app.post('/api/upload', upload.single('video'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No video file provided' });

    const id = Date.now().toString();
    const encryptedFilename = `enc_${id}.bin`;
    const encryptedPath = path.join(__dirname, '..', 'data', encryptedFilename);
    const tmpPath = req.file.path;

    try {
        await cryptoLib.encryptFile(tmpPath, encryptedPath);

        // Clean up the temporary plaintext file immediately (Security)
        fs.unlinkSync(tmpPath);

        const encryptedSize = fs.statSync(encryptedPath).size;
        const videoSize = encryptedSize - 16; // subtract the 16 byte IV

        const videoInfo = {
            id,
            originalName: req.file.originalname,
            encryptedName: encryptedFilename,
            size: videoSize,
            createdAt: new Date().toISOString(),
            hasThumbnail: false
        };

        if (req.body.thumbnail) {
            try {
                const base64Data = req.body.thumbnail.replace(/^data:image\/jpeg;base64,/, "");
                if (base64Data) {
                    const buffer = Buffer.from(base64Data, 'base64');
                    const encryptedThumb = cryptoLib.encryptBuffer(buffer);
                    fs.writeFileSync(path.join(__dirname, '..', 'data', `thumb_${id}.bin`), encryptedThumb);
                    videoInfo.hasThumbnail = true;
                }
            } catch (e) {
                console.error("Thumbnail save failed", e);
            }
        }

        db.addVideo(videoInfo);
        res.json({ success: true, video: videoInfo });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Encryption failed' });
    }
});

// 2b. Auto-Ingest Local Folder
app.post('/api/ingest', async (req, res) => {
    try {
        const files = fs.readdirSync(IMPORT_DIR);
        const videos = files.filter(f => f.match(/\.(mp4|mkv|webm|avi|mov|ts)$/i));

        if (videos.length === 0) {
            return res.json({ success: true, count: 0 });
        }

        const ingested = [];

        for (const file of videos) {
            const rawPath = path.join(IMPORT_DIR, file);

            const id = Date.now().toString() + Math.floor(Math.random() * 1000);
            const encryptedFilename = `enc_${id}.bin`;
            const encryptedPath = path.join(__dirname, '..', 'data', encryptedFilename);

            await cryptoLib.encryptFile(rawPath, encryptedPath);

            const encryptedSize = fs.statSync(encryptedPath).size;
            const videoSize = encryptedSize - 16;

            let hasThumbnail = false;
            if (ffmpegStatic) {
                try {
                    const thumbRawPath = path.join(tmpDir, `thumb_${id}.jpg`);
                    await execFileAsync(ffmpegStatic, [
                        '-y', '-i', rawPath,
                        '-ss', '00:00:02',
                        '-vframes', '1',
                        '-q:v', '2',
                        '-vf', 'scale=300:-1',
                        thumbRawPath
                    ]);

                    if (fs.existsSync(thumbRawPath)) {
                        const rawBuffer = fs.readFileSync(thumbRawPath);
                        const encryptedThumb = cryptoLib.encryptBuffer(rawBuffer);
                        fs.writeFileSync(path.join(__dirname, '..', 'data', `thumb_${id}.bin`), encryptedThumb);
                        hasThumbnail = true;
                        fs.unlinkSync(thumbRawPath);
                    }
                } catch (e) {
                    // Fail gracefully if video is too short or corrupted
                }
            }

            const videoInfo = {
                id,
                originalName: file,
                encryptedName: encryptedFilename,
                size: videoSize,
                createdAt: new Date().toISOString(),
                hasThumbnail
            };

            db.addVideo(videoInfo);
            ingested.push(videoInfo);

            // Automatically heavily scrub the original file away from disk
            if (fs.existsSync(rawPath)) {
                fs.unlinkSync(rawPath);
            }
        }
        res.json({ success: true, count: ingested.length, videos: ingested });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Ingestion failed' });
    }
});

// 3. Delete Video
app.delete('/api/video/:id', (req, res) => {
    const video = db.getVideoById(req.params.id);
    if (!video) return res.status(404).json({ error: 'Not found' });

    db.deleteVideo(video.id);
    const encryptedPath = path.join(__dirname, '..', 'data', video.encryptedName);
    if (fs.existsSync(encryptedPath)) {
        fs.unlinkSync(encryptedPath);
    }
    const thumbPath = path.join(__dirname, '..', 'data', `thumb_${video.id}.bin`);
    if (fs.existsSync(thumbPath)) {
        fs.unlinkSync(thumbPath);
    }

    res.json({ success: true });
});

// 3.5 Export Video
app.post('/api/export/:id', (req, res) => {
    const video = db.getVideoById(req.params.id);
    if (!video) return res.status(404).json({ error: 'Not found' });

    const encryptedPath = path.join(__dirname, '..', 'data', video.encryptedName);
    if (!fs.existsSync(encryptedPath)) {
        return res.status(404).json({ error: 'File missing' });
    }

    try {
        const exportPath = path.join(EXPORT_DIR, video.originalName);
        const writeStream = fs.createWriteStream(exportPath);
        
        const readStream = cryptoLib.getDecryptedStream(encryptedPath, 0, video.size - 1);
        
        readStream.pipe(writeStream);

        writeStream.on('finish', () => {
            res.json({ success: true, path: `export/${video.originalName}` });
        });

        writeStream.on('error', (err) => {
            console.error(err);
            res.status(500).json({ error: 'Export write failed' });
        });
    } catch(e) {
        console.error(e);
        res.status(500).json({ error: 'Export failed' });
    }
});

// 4. SECURE STREAMING ENDPOINT (decryption on the fly)
app.get('/api/video/:id', (req, res) => {
    const video = db.getVideoById(req.params.id);
    if (!video) return res.status(404).send('Video not found');

    const encryptedPath = path.join(__dirname, '..', 'data', video.encryptedName);
    if (!fs.existsSync(encryptedPath)) return res.status(404).send('File missing');

    const videoSize = video.size;
    const range = req.headers.range;

    if (!range) {
        // No range requested, send entire decrypted file
        res.writeHead(200, {
            'Content-Length': videoSize,
            'Content-Type': 'video/mp4',
        });
        const stream = cryptoLib.getDecryptedStream(encryptedPath, 0, videoSize - 1);
        stream.pipe(res);
    } else {
        // Parse Range request (e.g., "bytes=0-1024")
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : videoSize - 1;

        const chunksize = (end - start) + 1;

        // IMPORTANT: We must stream 206 Partial Content for browsers to allow seeking
        res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${videoSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunksize,
            'Content-Type': 'video/mp4',
        });

        const stream = cryptoLib.getDecryptedStream(encryptedPath, start, end);

        stream.on('error', (err) => {
            console.error('Stream error:', err);
            // res.status(500).end();
            if (!res.headersSent) res.status(500);
            res.end();
        });

        res.on('close', () => {
            if (!stream.destroyed) stream.destroy();
        });

        stream.pipe(res);
    }
});

// 5. Thumbnails
app.get('/api/thumb/:id', (req, res) => {
    const video = db.getVideoById(req.params.id);
    if (!video || !video.hasThumbnail) return res.status(404).send();

    try {
        const thumbPath = path.join(__dirname, '..', 'data', `thumb_${video.id}.bin`);
        const encryptedData = fs.readFileSync(thumbPath);
        const decryptedImage = cryptoLib.decryptBuffer(encryptedData);

        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.end(decryptedImage);
    } catch (err) {
        res.status(500).send();
    }
});

// Start Server
app.listen(PORT, () => {
    console.log(`VaultX listening on http://localhost:${PORT}`);
});

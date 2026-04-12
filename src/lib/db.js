const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '..', '..', 'data', 'db.json');

const dataDir = path.dirname(DB_FILE);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ videos: [], playlists: [] }), 'utf-8');
}

function getDb() {
    try {
        const data = fs.readFileSync(DB_FILE, 'utf-8');
        const db = JSON.parse(data);
        if (!db.playlists) db.playlists = [];
        return db;
    } catch {
        return { videos: [], playlists: [] };
    }
}

function saveDb(data) {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function addVideo(videoInfo) {
    const db = getDb();
    db.videos.push(videoInfo);
    saveDb(db);
}

function getVideos() {
    return getDb().videos;
}

function getVideoById(id) {
    return getDb().videos.find(v => v.id === id);
}

// Playlists
function createPlaylist(name) {
    const db = getDb();
    const newPlaylist = { id: Date.now().toString(), name, videoIds: [] };
    db.playlists.push(newPlaylist);
    saveDb(db);
    return newPlaylist;
}

function getPlaylists() {
    return getDb().playlists;
}

function addVideoToPlaylist(playlistId, videoId) {
    const db = getDb();
    const pl = db.playlists.find(p => p.id === playlistId);
    if (!pl) return false;
    if (!pl.videoIds.includes(videoId)) {
        pl.videoIds.push(videoId);
        saveDb(db);
    }
    return true;
}

function deleteVideo(videoId) {
    const db = getDb();
    db.videos = db.videos.filter(v => v.id !== videoId);
    db.playlists.forEach(pl => {
        pl.videoIds = pl.videoIds.filter(id => id !== videoId);
    });
    saveDb(db);
}

module.exports = {
    getDb,
    addVideo,
    getVideos,
    getVideoById,
    createPlaylist,
    getPlaylists,
    addVideoToPlaylist,
    deleteVideo
};

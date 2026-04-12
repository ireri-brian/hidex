
        // State
        let db = { videos: [], playlists: [] };
        let currentView = 'all'; // 'all' or playlistId

        // Player state
        let currentPlaybackQueue = [];
        let currentPlaybackIndex = -1;

        // Elements
        const videoGrid = document.getElementById('videoGrid');
        const playlistContainer = document.getElementById('playlistContainer');
        const viewTitle = document.getElementById('viewTitle');
        const uploadLoader = document.getElementById('uploadLoader');
        const uploadStatus = document.getElementById('uploadStatus');

        const player = document.getElementById('player');
        const videoModal = document.getElementById('videoModal');

        // Fetch Data
        async function fetchDb() {
            try {
                const res = await fetch('/api/data');
                db = await res.json();
                renderPlaylists();
                renderView();
            } catch (err) {
                console.error("Error fetching data:", err);
            }
        }

        // Render Sidebar
        function renderPlaylists() {
            playlistContainer.innerHTML = '';
            db.playlists.forEach(pl => {
                const div = document.createElement('div');
                div.className = `nav-item ${currentView === pl.id ? 'active' : ''}`;
                div.innerHTML = `<i class="ri-play-list-2-line"></i> ${pl.name}`;
                div.onclick = () => selectNav(pl.id);
                playlistContainer.appendChild(div);
            });
        }

        function selectNav(id) {
            currentView = id;
            document.getElementById('navAll').classList.toggle('active', id === 'all');
            renderPlaylists(); // update styles
            renderView();
        }

        // Render Grid
        function renderView() {
            videoGrid.innerHTML = '';
            let displayVideos = [];

            if (currentView === 'all') {
                viewTitle.innerText = "All Videos";
                displayVideos = db.videos;
            } else {
                const pl = db.playlists.find(p => p.id === currentView);
                if (pl) {
                    viewTitle.innerText = pl.name;
                    displayVideos = db.videos.filter(v => pl.videoIds.includes(v.id));
                }
            }

            if (displayVideos.length === 0) {
                videoGrid.innerHTML = `<div style="color:var(--text-secondary); grid-column: 1/-1; text-align:center; padding: 40px;">No videos here.</div>`;
                return;
            }

            displayVideos.forEach(v => {
                const card = document.createElement('div');
                card.className = 'video-card';
                card.innerHTML = `
                    <div class="thumbnail" onclick="startPlayback('${v.id}')">
                        <i class="ri-play-fill" style="margin-left: 4px;"></i>
                    </div>
                    <div class="video-info">
                        <h3 title="${v.originalName}">${v.originalName}</h3>
                        <p>${(v.size / 1024 / 1024).toFixed(1)} MB</p>
                    </div>
                    <div class="add-to-pl" onclick="toggleDropdown(event, '${v.id}')">
                        <i class="ri-add-line"></i>
                        <div class="pl-dropdown" id="dd-${v.id}"></div>
                    </div>
                `;
                videoGrid.appendChild(card);
            });
        }

        // Playlist Management
        async function promptCreatePlaylist() {
            const name = prompt("Playlist Name:");
            if (!name) return;
            await fetch('/api/playlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name })
            });
            fetchDb();
        }

        function toggleDropdown(event, videoId) {
            event.stopPropagation();
            // Close others
            document.querySelectorAll('.pl-dropdown.active').forEach(el => {
                if (el.id !== `dd-${videoId}`) el.classList.remove('active');
            });

            const dd = document.getElementById(`dd-${videoId}`);

            // Build options dynamically
            dd.innerHTML = '';

            // Add Delete option
            const delOpt = document.createElement('div');
            delOpt.className = 'pl-option';
            delOpt.style.color = '#ef4444';
            delOpt.innerHTML = '<i class="ri-delete-bin-line"></i> Delete Video';
            delOpt.onclick = async (e) => {
                e.stopPropagation();
                if (confirm('Are you sure you want to permanently delete this video?')) {
                    await fetch(`/api/video/${videoId}`, { method: 'DELETE' });
                    fetchDb();
                }
            };
            dd.appendChild(delOpt);

            const divider = document.createElement('div');
            divider.style.borderBottom = '1px solid rgba(255,255,255,0.1)';
            divider.style.margin = '4px 0';
            dd.appendChild(divider);

            if (db.playlists.length === 0) {
                dd.innerHTML += '<div class="pl-option" style="color:#666">No playlists</div>';
            } else {
                db.playlists.forEach(pl => {
                    const opt = document.createElement('div');
                    opt.className = 'pl-option';
                    opt.innerText = pl.videoIds.includes(videoId) ? `✓ ${pl.name}` : pl.name;
                    opt.onclick = async (e) => {
                        e.stopPropagation();
                        await fetch(`/api/playlist/${pl.id}/add`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ videoId })
                        });
                        dd.classList.remove('active');
                        fetchDb();
                    };
                    dd.appendChild(opt);
                });
            }
            dd.classList.toggle('active');
        }

        document.addEventListener('click', () => {
            document.querySelectorAll('.pl-dropdown.active').forEach(el => el.classList.remove('active'));
        });

        // Uploader logic (sequential)
        async function handleUploads(filesEvent) {
            const files = Array.from(filesEvent.target.files).filter(f => f.type.startsWith('video/'));
            if (!files.length) return;

            uploadLoader.classList.add('active');

            for (let i = 0; i < files.length; i++) {
                uploadStatus.innerText = `Importing ${i + 1}/${files.length}...`;
                const formData = new FormData();
                formData.append('video', files[i]);
                try {
                    const res = await fetch('/api/upload', { method: 'POST', body: formData });
                    if (!res.ok) console.error("Upload failed for", files[i].name);
                } catch (e) {
                    console.error("Network error for", files[i].name);
                }
            }

            uploadLoader.classList.remove('active');
            filesEvent.target.value = ''; // reset
            fetchDb(); // refresh
        }

        document.getElementById('fileInput').addEventListener('change', handleUploads);
        document.getElementById('folderInput').addEventListener('change', handleUploads);


        // Media Player & Queue
        function startPlayback(videoId) {
            // Build queue from currently displayed view
            let displayVideos = currentView === 'all'
                ? db.videos
                : db.videos.filter(v => db.playlists.find(p => p.id === currentView).videoIds.includes(v.id));

            currentPlaybackQueue = displayVideos;
            currentPlaybackIndex = currentPlaybackQueue.findIndex(v => v.id === videoId);

            loadCurrentVideo();
            videoModal.classList.add('active');
        }

        function loadCurrentVideo() {
            if (currentPlaybackIndex < 0 || currentPlaybackIndex >= currentPlaybackQueue.length) return;
            const video = currentPlaybackQueue[currentPlaybackIndex];

            player.src = `/api/video/${video.id}`;
            player.play().catch(e => console.log("Autoplay blocked"));

            // Sync Media DB API for OS hardware keys
            if ('mediaSession' in navigator) {
                navigator.mediaSession.metadata = new MediaMetadata({
                    title: video.originalName,
                    artist: 'VaultX',
                    album: currentView === 'all' ? 'All Videos' : db.playlists.find(p => p.id === currentView).name
                });

                navigator.mediaSession.setActionHandler('previoustrack', playPrev);
                navigator.mediaSession.setActionHandler('nexttrack', playNext);
            }
        }

        function playNext() {
            if (currentPlaybackIndex < currentPlaybackQueue.length - 1) {
                currentPlaybackIndex++;
                loadCurrentVideo();
            }
        }

        function playPrev() {
            if (currentPlaybackIndex > 0) {
                currentPlaybackIndex--;
                loadCurrentVideo();
            }
        }

        player.addEventListener('ended', playNext);

        document.getElementById('closeModal').onclick = () => {
            player.pause();
            player.src = "";
            videoModal.classList.remove('active');
        };

        // Fullscreen hotkey
        document.addEventListener('keydown', (e) => {
            if (e.key.toLowerCase() === 'f' && videoModal.classList.contains('active')) {
                if (!document.fullscreenElement) {
                    player.requestFullscreen().catch(err => console.log(err));
                } else {
                    document.exitFullscreen();
                }
            }
        });

        // Init
        fetchDb();
    
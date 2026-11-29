const RENDER_BACKEND_URL = "https://creatorpay-backend.onrender.com";

const creatorList = document.getElementById("creatorList");
const creatorCount = document.getElementById("creatorCount");
let exploreCreatorsList = [];

function escapeHTML(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function getSafeImageUrl(creator) {
    const raw = creator && creator.profile_image;
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/")) {
            return trimmed;
        }
    }
    return "";
}

function getInitials(name) {
    const clean = String(name || "TK").trim();
    if (!clean) return "TK";
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
}

function makeHandle(name, id) {
    const slug = String(name || "creator")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .slice(0, 14);
    const suffix = id ? String(id).replace(/[^a-z0-9]/gi, "").slice(0, 3) : "";
    return `@${slug || "creator"}${suffix ? "_" + suffix : ""}`;
}

function getFavorites() {
    try {
        const stored = localStorage.getItem("fc_favorites");
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

function saveFavorites(favorites) {
    try {
        localStorage.setItem("fc_favorites", JSON.stringify(favorites));
    } catch (_) {}
}

window.toggleFavorite = function (event, creatorId) {
    if (event) event.stopPropagation();
    const currentFavs = getFavorites();
    const strId = String(creatorId);
    const index = currentFavs.indexOf(strId);
    let isNowFav = false;
    if (index > -1) {
        currentFavs.splice(index, 1);
    } else {
        currentFavs.push(strId);
        isNowFav = true;
    }
    saveFavorites(currentFavs);

    const buttons = document.querySelectorAll(`[data-fav-id="${creatorId}"]`);
    buttons.forEach((btn) => {
        const svg = btn.querySelector("svg");
        if (svg) {
            btn.classList.toggle("is-fav", isNowFav);
            btn.classList.toggle("is-favorited", isNowFav);
            svg.setAttribute("fill", isNowFav ? "#00AFF0" : "none");
            svg.setAttribute("stroke", isNowFav ? "#00AFF0" : "#F8FAFC");
        }
    });
};

async function loadCreators() {
    try {
        let creators = [];
        let fetched = false;

        try {
            const localRes = await fetch("/api/creators");
            if (localRes.ok) {
                const localData = await localRes.json();
                if (localData && localData.success && Array.isArray(localData.creators)) {
                    creators = localData.creators;
                    fetched = true;
                }
            }
        } catch (_) {}

        if (!fetched) {
            const response = await fetch(`${RENDER_BACKEND_URL}/api/creators`);
            const result = await response.json();
            if (response.ok && result.success && Array.isArray(result.creators)) {
                creators = result.creators;
                fetched = true;
            }
        }

        if (!fetched) throw new Error("Unable to load profiles.");
        displayCreators(creators);
    } catch (error) {
        console.error("Explore page error:", error);
    }
}

window.openExploreVideoCall = function (creatorId) {
    const creator = exploreCreatorsList.find((c) => String(c.id) === String(creatorId));
    if (creator && window.TakoraAuth && typeof window.TakoraAuth.checkAndStartInteraction === "function") {
        window.TakoraAuth.checkAndStartInteraction(creator, "video");
    } else {
        window.location.href = `friend_profile.html?id=${encodeURIComponent(creatorId)}&action=video`;
    }
};

function displayCreators(creators) {
    if (!creatorList) return;
    exploreCreatorsList = Array.isArray(creators) ? creators : [];
    const favIds = getFavorites();

    if (creatorCount) {
        creatorCount.textContent = `${creators.length} ${creators.length === 1 ? "creator available" : "creators available"}`;
    }

    creatorList.innerHTML = creators
        .map((creator, index) => {
            const image = getSafeImageUrl(creator);
            const name = creator.name || "Creator";
            const initials = getInitials(name);
            const handle = makeHandle(name, creator.id);
            const bio = creator.bio || "Private 1-on-1 chat, live voice conversations, and HD video calls.";
            const profileLink = `friend_profile.html?id=${encodeURIComponent(creator.id)}`;
            const isFav = favIds.includes(String(creator.id));
            const animDelay = Math.min(index * 30, 220);

            const avatarImgHTML = image
                ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"><span style="display:none; align-items:center; justify-content:center; width:100%; height:100%;">${escapeHTML(initials)}</span>`
                : `<span>${escapeHTML(initials)}</span>`;

            const mediaHTML = image
                ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy" class="card-image" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"><div class="of-media-fallback" style="display:none;"><span style="font-size:34px;font-weight:800; color:#00AFF0;">${escapeHTML(initials)}</span><span>18+ Private Creator Profile</span></div>`
                : `<div class="of-media-fallback"><span style="font-size:34px; font-weight:800; color:#00AFF0;">${escapeHTML(initials)}</span><span>18+ Private Creator Profile</span></div>`;

            return `
                <article class="of-creator-card social-card" style="animation-delay:${animDelay}ms;" onclick="window.location.href='${profileLink}'" role="button" tabindex="0">
                    <div class="of-post-top">
                        <a href="${profileLink}" class="of-post-author-link" onclick="event.stopPropagation();">
                            <div class="of-avatar-wrap">${avatarImgHTML}</div>
                            <div class="of-author-meta">
                                <div class="of-name-row">
                                    <h2 class="of-creator-name">${escapeHTML(name)}</h2>
                                    <span class="of-verified-icon" title="18+ Verified Creator">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                            <circle cx="12" cy="12" r="10" fill="#00AFF0"></circle>
                                            <path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="#04131C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>
                                        </svg>
                                    </span>
                                </div>
                                <div class="of-handle-line">${escapeHTML(handle)} · 18+ Verified</div>
                            </div>
                        </a>
                        <button type="button" class="card-fav-btn ${isFav ? "is-fav is-favorited" : ""}" data-fav-id="${escapeHTML(creator.id)}" onclick="toggleFavorite(event, '${escapeHTML(creator.id)}')" aria-label="Save ${escapeHTML(name)}">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? "#00AFF0" : "none"}" stroke="${isFav ? "#00AFF0" : "#CBD5E1"}" stroke-width="2.1"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                        </button>
                    </div>
                    <div class="of-post-caption-wrap">
                        <p class="card-bio-text">${escapeHTML(bio)}</p>
                    </div>
                    <div class="of-media-frame">${mediaHTML}</div>
                    <div class="card-content-wrap">
                        <div class="card-actions-row">
                            <a class="btn-view-profile" href="${profileLink}" onclick="event.stopPropagation();">View Profile</a>
                            <button type="button" class="btn-book-date" onclick="event.stopPropagation(); window.openExploreVideoCall('${escapeHTML(creator.id)}');" aria-label="Video Call ${escapeHTML(name)}">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <polygon points="23 7 16 12 23 17 23 7"></polygon>
                                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                                </svg>
                                Video Call
                            </button>
                        </div>
                    </div>
                </article>
            `;
        })
        .join("");
}

if (creatorList) {
    loadCreators();
}
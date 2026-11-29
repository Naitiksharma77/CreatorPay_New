const RENDER_BACKEND_URL = "https://creatorpay-backend.onrender.com";

// State
let allCreators = [];
let currentTab = "home";
let searchQuery = "";

// DOM Elements
const homeView = document.getElementById("tab-home");
const discoverView = document.getElementById("tab-discover");
const chatsView = document.getElementById("tab-chats");

const homePeopleList = document.getElementById("homePeopleList");
const discoverPeopleList = document.getElementById("discoverPeopleList");
const homePeopleCount = document.getElementById("homePeopleCount");
const onlineStoriesRail = document.getElementById("onlineStoriesRail");
const onlineStoriesCount = document.getElementById("onlineStoriesCount");
const discoverSearchInput = document.getElementById("discoverSearchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const chatsContent = document.getElementById("chatsContent");
const profileSheetModal = document.getElementById("profileSheetModal");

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
    } catch (e) {
        console.warn("Unable to save favorites:", e);
    }
}

function getConnections() {
    try {
        const stored = localStorage.getItem("fc_connections");
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

window.toggleCardFav = function (event, creatorId) {
    if (event) {
        event.stopPropagation();
    }

    const currentFavs = getFavorites();
    const index = currentFavs.indexOf(String(creatorId));
    let isNowFav = false;

    if (index > -1) {
        currentFavs.splice(index, 1);
    } else {
        currentFavs.push(String(creatorId));
        isNowFav = true;
    }

    saveFavorites(currentFavs);

    const buttons = document.querySelectorAll(`[data-fav-id="${creatorId}"]`);
    buttons.forEach((btn) => {
        const svg = btn.querySelector("svg");
        if (svg) {
            if (isNowFav) {
                btn.classList.add("is-fav");
                svg.setAttribute("fill", "#00AFF0");
                svg.setAttribute("stroke", "#00AFF0");
            } else {
                btn.classList.remove("is-fav");
                svg.setAttribute("fill", "none");
                svg.setAttribute("stroke", "#F8FAFC");
            }
        }
    });

    updateSheetStats();
};

function getDisplayAge(creator) {
    const raw = creator.creator_age || creator.age;
    if (raw && typeof raw === "string" && !raw.includes("http")) {
        const num = raw.trim();
        if (/^\d{2}$/.test(num)) return num;
    }
    if (creator.bio) {
        const m = creator.bio.match(/\b(1[89]|[2-3][0-9])\b/);
        if (m) return m[1];
    }
    return "24";
}

function getLikedFeedMap() {
    try {
        const stored = localStorage.getItem("tk_liked_posts");
        return stored ? JSON.parse(stored) : {};
    } catch {
        return {};
    }
}

function getPostBaseLikes(id) {
    const str = String(id || "tk");
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return 36 + (Math.abs(hash) % 140);
}

window.toggleFeedPostLike = function (event, creatorId) {
    if (event) event.stopPropagation();
    const key = `feed_${creatorId}`;
    const map = getLikedFeedMap();
    const isNowLiked = !map[key];
    map[key] = isNowLiked;
    try {
        localStorage.setItem("tk_liked_posts", JSON.stringify(map));
    } catch (_) {}

    const base = getPostBaseLikes(creatorId);
    const count = base + (isNowLiked ? 1 : 0);
    document.querySelectorAll(`[data-like-id="${creatorId}"]`).forEach((btn) => {
        btn.classList.toggle("liked", isNowLiked);
        const svg = btn.querySelector("svg");
        const span = btn.querySelector("span");
        if (svg) svg.setAttribute("fill", isNowLiked ? "#00AFF0" : "none");
        if (span) span.textContent = String(count);
    });
};

window.copyCreatorLink = async function (event, creatorId) {
    if (event) event.stopPropagation();
    const url = `${window.location.origin}/friend_profile.html?id=${encodeURIComponent(creatorId)}`;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
        }
    } catch (_) {}
    if (window.TakoraAuth && typeof window.TakoraAuth.showToast === "function") {
        window.TakoraAuth.showToast("Profile link copied");
    }
};

function verifiedBadgeSVG() {
    return `
        <span class="of-verified-icon" title="18+ Verified Creator" aria-label="Verified Creator">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill="#00AFF0"></circle>
                <path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="#04131C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
        </span>
    `;
}

function createProfileCardHTML(creator, index) {
    const favIds = getFavorites();
    const isFav = favIds.includes(String(creator.id));
    const likedMap = getLikedFeedMap();
    const isLiked = Boolean(likedMap[`feed_${creator.id}`]);
    const likeCount = getPostBaseLikes(creator.id) + (isLiked ? 1 : 0);

    const image = getSafeImageUrl(creator);
    const name = (creator.name && creator.name.trim()) || "Creator";
    const initials = getInitials(name);
    const handle = makeHandle(name, creator.id);
    const age = getDisplayAge(creator);
    const location = (creator.creator_location || creator.location || "").trim();
    const languages = (creator.languages || "English · Hindi").trim();
    const bio = (creator.bio && creator.bio.trim()) || "Private 1-on-1 chat, live voice conversations, and HD video calls with verified members.";
    const profileLink = `friend_profile.html?id=${encodeURIComponent(creator.id)}`;
    const animDelay = Math.min(index * 28, 200);

    const metaBits = [handle, `${age}+`, location || languages].filter(Boolean).join(" · ");

    let tagsText = "18+ Verified · Live Video · Private Chat";
    if (Array.isArray(creator.tags) && creator.tags.length > 0) {
        tagsText = creator.tags.slice(0, 3).map((t) => String(t).trim()).join("  ·  ");
    } else if (typeof creator.tags === "string" && creator.tags.trim()) {
        tagsText = creator.tags.split(",").slice(0, 3).map((t) => t.trim()).join("  ·  ");
    }

    const avatarImgHTML = image
        ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"><span style="display:none; align-items:center; justify-content:center; width:100%; height:100%;">${escapeHTML(initials)}</span>`
        : `<span>${escapeHTML(initials)}</span>`;

    const mediaHTML = image
        ? `
            <img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy" class="card-image" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';">
            <div class="of-media-fallback" style="display:none;">
                <span style="font-size:34px; font-weight:800; color:#00AFF0;">${escapeHTML(initials)}</span>
                <span>18+ Private Creator Profile</span>
            </div>
        `
        : `
            <div class="of-media-fallback">
                <span style="font-size:34px; font-weight:800; color:#00AFF0;">${escapeHTML(initials)}</span>
                <span>18+ Private Creator Profile</span>
            </div>
        `;

    return `
        <article class="of-creator-card roseia-card social-card" style="animation-delay: ${animDelay}ms;" onclick="window.location.href='${profileLink}'" role="button" tabindex="0" onkeydown="if(event.key==='Enter') window.location.href='${profileLink}'">
            <div class="of-post-top">
                <a href="${profileLink}" class="of-post-author-link" onclick="event.stopPropagation();">
                    <div class="of-avatar-wrap">
                        ${avatarImgHTML}
                    </div>
                    <div class="of-author-meta">
                        <div class="of-name-row">
                            <h2 class="of-creator-name">${escapeHTML(name)}</h2>
                            ${verifiedBadgeSVG()}
                        </div>
                        <div class="of-handle-line">${escapeHTML(metaBits)}</div>
                    </div>
                </a>

                <div class="of-post-top-actions">
                    <button
                        type="button"
                        class="card-fav-btn ${isFav ? "is-fav" : ""}"
                        data-fav-id="${escapeHTML(creator.id)}"
                        onclick="toggleCardFav(event, '${escapeHTML(creator.id)}')"
                        aria-label="Save ${escapeHTML(name)}"
                        title="Save creator"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? "#00AFF0" : "none"}" stroke="${isFav ? "#00AFF0" : "#CBD5E1"}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                        </svg>
                    </button>
                </div>
            </div>

            <div class="of-post-caption-wrap">
                <p class="card-bio-text">${escapeHTML(bio)}</p>
                <div class="card-tags-line">${escapeHTML(tagsText)}</div>
            </div>

            <div class="of-media-frame">
                ${mediaHTML}
            </div>

            <div class="card-content-wrap">
                <div class="of-post-toolbar">
                    <div class="of-post-tool-left">
                        <button type="button" class="of-tool-icon-btn ${isLiked ? "liked" : ""}" data-like-id="${escapeHTML(creator.id)}" onclick="toggleFeedPostLike(event, '${escapeHTML(creator.id)}')" aria-label="Like ${escapeHTML(name)}">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="${isLiked ? "#00AFF0" : "none"}" stroke="currentColor" stroke-width="2">
                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                            </svg>
                            <span>${likeCount}</span>
                        </button>

                        <button type="button" class="of-tool-icon-btn" onclick="event.stopPropagation(); window.openConnectForCreator('${escapeHTML(creator.id)}');" aria-label="Chat with ${escapeHTML(name)}">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                            </svg>
                            <span>Chat</span>
                        </button>

                        <button type="button" class="of-tool-icon-btn" onclick="event.stopPropagation(); window.openVoiceCallForCreator('${escapeHTML(creator.id)}');" aria-label="Voice Call ${escapeHTML(name)}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                            </svg>
                            <span>Voice</span>
                        </button>

                        <button type="button" class="of-tool-icon-btn" onclick="copyCreatorLink(event, '${escapeHTML(creator.id)}')" aria-label="Share ${escapeHTML(name)}" title="Copy Profile Link">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="18" cy="5" r="3"></circle>
                                <circle cx="6" cy="12" r="3"></circle>
                                <circle cx="18" cy="19" r="3"></circle>
                                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                            </svg>
                        </button>
                    </div>
                    <span class="of-tool-right-meta">18+ Club</span>
                </div>

                <div class="card-actions-row">
                    <a class="btn-view-profile" href="${profileLink}" onclick="event.stopPropagation();" aria-label="View Profile of ${escapeHTML(name)}">
                        View Profile
                    </a>
                    <button type="button" class="btn-book-date" onclick="event.stopPropagation(); window.openVideoCallForCreator('${escapeHTML(creator.id)}');" aria-label="Video Call ${escapeHTML(name)}">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0;" aria-hidden="true">
                            <polygon points="23 7 16 12 23 17 23 7"></polygon>
                            <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                        </svg>
                        Video Call
                    </button>
                </div>
            </div>
        </article>
    `;
}

function renderStoriesRail() {
    if (!onlineStoriesRail) return;
    if (!Array.isArray(allCreators) || allCreators.length === 0) {
        onlineStoriesRail.innerHTML = "";
        if (onlineStoriesCount) onlineStoriesCount.textContent = "";
        return;
    }

    if (onlineStoriesCount) {
        onlineStoriesCount.textContent = `${allCreators.length} creators`;
    }

    onlineStoriesRail.innerHTML = allCreators
        .slice(0, 14)
        .map((creator) => {
            const name = (creator.name && creator.name.trim()) || "Creator";
            const firstName = name.split(/\s+/)[0];
            const initials = getInitials(name);
            const image = getSafeImageUrl(creator);
            const profileLink = `friend_profile.html?id=${encodeURIComponent(creator.id)}`;
            const innerHTML = image
                ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='inline';"><span style="display:none;">${escapeHTML(initials)}</span>`
                : `<span>${escapeHTML(initials)}</span>`;

            return `
                <a href="${profileLink}" class="story-creator-item" aria-label="View ${escapeHTML(name)}">
                    <div class="story-avatar-ring">
                        <div class="story-avatar-inner">
                            ${innerHTML}
                        </div>
                    </div>
                    <span class="story-creator-name">${escapeHTML(firstName)}</span>
                </a>
            `;
        })
        .join("");
}

function renderSidebarSuggestions() {
    const container = document.getElementById("ofSidebarSuggestions");
    if (!container || !Array.isArray(allCreators) || allCreators.length === 0) return;

    container.innerHTML = allCreators
        .slice(0, 4)
        .map((creator) => {
            const name = (creator.name && creator.name.trim()) || "Creator";
            const initials = getInitials(name);
            const handle = makeHandle(name, creator.id);
            const image = getSafeImageUrl(creator);
            const profileLink = `friend_profile.html?id=${encodeURIComponent(creator.id)}`;

            const bannerImg = image
                ? `<img src="${escapeHTML(image)}" alt="" aria-hidden="true" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none';">`
                : "";

            const avatarImg = image
                ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='inline';"><span style="display:none;">${escapeHTML(initials)}</span>`
                : `<span>${escapeHTML(initials)}</span>`;

            return `
                <div class="of-suggestion-mini-card" onclick="window.location.href='${profileLink}'" role="button" tabindex="0">
                    <div class="of-suggestion-banner">${bannerImg}</div>
                    <div class="of-suggestion-body">
                        <div class="of-suggestion-left">
                            <div class="of-suggestion-avatar">${avatarImg}</div>
                            <div class="of-suggestion-meta">
                                <div class="of-suggestion-name">
                                    <span style="overflow:hidden;text-overflow:ellipsis;">${escapeHTML(name)}</span>
                                    ${verifiedBadgeSVG()}
                                </div>
                                <div class="of-suggestion-handle">${escapeHTML(handle)}</div>
                            </div>
                        </div>
                        <a href="${profileLink}" class="of-suggestion-view-btn" onclick="event.stopPropagation();">View</a>
                    </div>
                </div>
            `;
        })
        .join("");
}

function syncSidebarPlanCard() {
    const card = document.getElementById("ofSidebarSubCard");
    if (!card || !window.TakoraAuth) return;
    const auth = window.TakoraAuth.getState();
    const sub = auth.subscription;
    if (sub && sub.hasActiveAccess) {
        const cta = card.querySelector(".of-sidebar-cta-btn");
        const kicker = card.querySelector(".of-sidebar-kicker");
        if (kicker) kicker.textContent = `ACTIVE · ${String(sub.planName || "MEMBER").toUpperCase()} PLAN`;
        if (cta) cta.textContent = sub.planCode === "premium" ? "Manage Membership" : "Upgrade to HD Video";
    }
}

window.openVideoCallForCreator = function (creatorId) {
    const creator = allCreators.find((c) => String(c.id) === String(creatorId));
    if (creator && window.TakoraAuth && typeof window.TakoraAuth.checkAndStartInteraction === "function") {
        window.TakoraAuth.checkAndStartInteraction(creator, "video");
    } else if (creator && window.openInteractionModal) {
        window.openInteractionModal(creator, "video");
    } else {
        window.location.href = `friend_profile.html?id=${encodeURIComponent(creatorId)}&action=video`;
    }
};

window.openVoiceCallForCreator = function (creatorId) {
    const creator = allCreators.find((c) => String(c.id) === String(creatorId));
    if (creator && window.TakoraAuth && typeof window.TakoraAuth.checkAndStartInteraction === "function") {
        window.TakoraAuth.checkAndStartInteraction(creator, "voice");
    } else if (creator && window.openInteractionModal) {
        window.openInteractionModal(creator, "voice");
    } else {
        window.location.href = `friend_profile.html?id=${encodeURIComponent(creatorId)}&action=voice`;
    }
};

window.openConnectForCreator = function (creatorId) {
    const creator = allCreators.find((c) => String(c.id) === String(creatorId));
    if (creator && window.TakoraAuth && typeof window.TakoraAuth.checkAndStartInteraction === "function") {
        window.TakoraAuth.checkAndStartInteraction(creator, "chat");
    } else if (creator && window.openInteractionModal) {
        window.openInteractionModal(creator, "chat");
    } else {
        window.location.href = `friend_profile.html?id=${encodeURIComponent(creatorId)}&action=chat`;
    }
};

window.openBookingForCreator = window.openConnectForCreator;
window.openSayHiForCreator = window.openConnectForCreator;

// Filters state (no per-creator price filters)
let filterCity = "all";
let filterDate = "";
let filterSort = "popularity";
let filterInterest = "all";

function populateCityOptions() {
    const citySelect = document.getElementById("filterCitySelect");
    if (!citySelect) return;
    const cities = new Set();
    allCreators.forEach((c) => {
        const loc = (c.creator_location || c.location || "").trim();
        if (loc && !loc.toLowerCase().includes("available locally")) {
            const cityName = loc.split(",")[0].trim();
            if (cityName) cities.add(cityName);
        }
    });

    const currentVal = citySelect.value;
    let html = `<option value="all">All Cities</option>`;
    Array.from(cities).sort().forEach((city) => {
        html += `<option value="${escapeHTML(city)}">${escapeHTML(city)}</option>`;
    });
    citySelect.innerHTML = html;
    if (currentVal && cities.has(currentVal)) {
        citySelect.value = currentVal;
    }
}

function sortCreatorsByNewestFirst(list) {
    if (!Array.isArray(list)) return [];
    return [...list].sort((a, b) => {
        const timeA = a && a.created_at ? new Date(a.created_at).getTime() : 0;
        const timeB = b && b.created_at ? new Date(b.created_at).getTime() : 0;
        return timeB - timeA;
    });
}
const sortFeaturedCreators = sortCreatorsByNewestFirst;

function renderHomeFeed() {
    renderStoriesRail();
    renderSidebarSuggestions();
    syncSidebarPlanCard();

    if (!homePeopleList) return;

    if (homePeopleCount) {
        homePeopleCount.textContent = `${allCreators.length} creators`;
    }

    if (allCreators.length === 0) {
        homePeopleList.innerHTML = `
            <div class="loading-state">
                <span class="loading-spinner"></span>
                <p>Loading creators...</p>
            </div>
        `;
        return;
    }

    homePeopleList.innerHTML = allCreators
        .map((creator, i) => createProfileCardHTML(creator, i))
        .join("");
}

function renderDiscoverFeed() {
    if (!discoverPeopleList) return;

    let filtered = [...allCreators];

    if (searchQuery.trim().length > 0) {
        const query = searchQuery.toLowerCase().trim();
        filtered = filtered.filter((c) => {
            const name = String(c.name || "").toLowerCase();
            const bio = String(c.bio || "").toLowerCase();
            const loc = String(c.creator_location || c.location || "").toLowerCase();
            const tags = Array.isArray(c.tags) ? c.tags.join(" ").toLowerCase() : String(c.tags || "").toLowerCase();
            return name.includes(query) || bio.includes(query) || loc.includes(query) || tags.includes(query);
        });
    }

    if (filterCity !== "all") {
        const cityLower = filterCity.toLowerCase();
        filtered = filtered.filter((c) => {
            const loc = String(c.creator_location || c.location || "").toLowerCase();
            return loc.includes(cityLower);
        });
    }

    if (filterDate) {
        filtered = filtered.filter((c) => {
            if (Array.isArray(c.available_dates) && c.available_dates.length > 0) {
                return c.available_dates.includes(filterDate);
            }
            return true;
        });
    }

    if (filterInterest !== "all") {
        const interestLower = filterInterest.toLowerCase();
        filtered = filtered.filter((c) => {
            const tags = Array.isArray(c.tags) ? c.tags.join(" ").toLowerCase() : String(c.tags || "").toLowerCase();
            const bio = String(c.bio || "").toLowerCase();
            return tags.includes(interestLower) || bio.includes(interestLower);
        });
    }

    if (filterSort === "name_asc") {
        filtered.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    } else if (filterSort === "age_young") {
        filtered.sort((a, b) => (Number(getDisplayAge(a)) || 25) - (Number(getDisplayAge(b)) || 25));
    } else {
        filtered = sortFeaturedCreators(filtered);
    }

    const countEl = document.getElementById("discoverResultCount");
    if (countEl) {
        countEl.textContent = `Showing ${filtered.length} creator profile${filtered.length === 1 ? "" : "s"}`;
    }

    if (filtered.length === 0) {
        discoverPeopleList.innerHTML = `
            <div class="empty-chats-state" style="grid-column: 1 / -1; padding: 48px 20px;">
                <h3 class="empty-title">No creators found</h3>
                <p class="empty-desc">Try adjusting your search query or interest filter to see more profiles.</p>
                <button class="empty-action-btn" onclick="resetFilters()">Reset All Filters</button>
            </div>
        `;
        return;
    }

    discoverPeopleList.innerHTML = filtered
        .map((creator, i) => createProfileCardHTML(creator, i))
        .join("");
}

function renderChatsFeed() {
    if (!chatsContent) return;

    const auth = window.TakoraAuth ? window.TakoraAuth.getState() : { authenticated: false, entitlements: { chat: false } };
    const connections = getConnections();

    if (!auth.authenticated || !auth.entitlements || !auth.entitlements.chat) {
        chatsContent.innerHTML = `
            <div class="empty-chats-state">
                <div class="empty-chat-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                    </svg>
                </div>
                <h3 class="empty-title">Unlock 1-on-1 Chat &amp; HD Video</h3>
                <p class="empty-desc">Activate a monthly membership starting at ₹9/month to chat, call, and video connect across all creators.</p>
                <a href="pricing.html" class="empty-action-btn">View Membership Plans</a>
            </div>
        `;
        return;
    }

    if (connections.length === 0) {
        chatsContent.innerHTML = `
            <div class="empty-chats-state">
                <div class="empty-chat-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                </div>
                <h3 class="empty-title">Your membership is active</h3>
                <p class="empty-desc">Tap any creator from Explore to start your first private chat or call.</p>
                <button type="button" class="empty-action-btn" onclick="switchTab('explore')">Explore Creators</button>
            </div>
        `;
        return;
    }

    chatsContent.innerHTML = `
        <div class="chats-list">
            ${connections
                .map((conn) => {
                    const targetLink = `chat.html?id=${encodeURIComponent(conn.id)}`;
                    const imgUrl = getSafeImageUrl(conn);
                    const initials = getInitials(conn.name);
                    const avatarInner = imgUrl
                        ? `<img src="${escapeHTML(imgUrl)}" alt="${escapeHTML(conn.name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"><div style="display:none; width:100%; height:100%; border-radius:50%; background:var(--tk-surface-2); border:2px solid var(--of-cyan); align-items:center; justify-content:center; font-weight:800; color:var(--of-cyan);">${escapeHTML(initials)}</div>`
                        : `<div style="display:flex; width:100%; height:100%; border-radius:50%; background:var(--tk-surface-2); border:2px solid var(--of-cyan); align-items:center; justify-content:center; font-weight:800; color:var(--of-cyan);">${escapeHTML(initials)}</div>`;

                    return `
                        <div class="chat-row" onclick="window.location.href='${targetLink}'">
                            <div class="chat-avatar-wrap">
                                ${avatarInner}
                            </div>
                            <div class="chat-info">
                                <div class="chat-header-line">
                                    <span class="chat-name">${escapeHTML(conn.name)}</span>
                                    <span class="chat-time">Unlocked</span>
                                </div>
                                <div class="chat-preview">Tap to continue your private 1-on-1 conversation</div>
                            </div>
                        </div>
                    `;
                })
                .join("")}
        </div>
    `;
}

window.resetFilters = function () {
    searchQuery = "";
    filterCity = "all";
    filterDate = "";
    filterSort = "popularity";
    filterInterest = "all";

    const searchInput = document.getElementById("discoverSearchInput");
    if (searchInput) searchInput.value = "";
    if (clearSearchBtn) clearSearchBtn.style.display = "none";

    const citySelect = document.getElementById("filterCitySelect");
    if (citySelect) citySelect.value = "all";

    const dateInput = document.getElementById("filterDateInput");
    if (dateInput) dateInput.value = "";

    const sortSelect = document.getElementById("filterSortSelect");
    if (sortSelect) sortSelect.value = "popularity";

    document.querySelectorAll(".interest-tag-btn").forEach((btn) => btn.classList.remove("active"));
    renderDiscoverFeed();
};

window.switchTab = function (tabName) {
    let normalizedTab = tabName;
    if (tabName === "home") normalizedTab = "explore";
    if (tabName === "discover") normalizedTab = "search";
    if (tabName === "chats") normalizedTab = "bookings";

    if (normalizedTab === "profile") {
        toggleProfileSheet();
        return;
    }

    currentTab = normalizedTab;

    if (homeView) homeView.classList.toggle("active", normalizedTab === "explore" || normalizedTab === "favorites");
    if (discoverView) discoverView.classList.toggle("active", normalizedTab === "search");
    if (chatsView) chatsView.classList.toggle("active", normalizedTab === "bookings");

    document.querySelectorAll(".tab-btn").forEach((btn) => {
        const bTab = btn.dataset.tab;
        const matches =
            (bTab === normalizedTab) ||
            (bTab === "home" && normalizedTab === "explore") ||
            (bTab === "discover" && normalizedTab === "search") ||
            (bTab === "chats" && normalizedTab === "bookings");
        btn.classList.toggle("active", matches);
    });

    document.querySelectorAll(".desktop-nav-link").forEach((link) => {
        const lTab = link.dataset.tab;
        const matches =
            (lTab === normalizedTab) ||
            (lTab === "home" && normalizedTab === "explore") ||
            (lTab === "discover" && normalizedTab === "search") ||
            (lTab === "chats" && normalizedTab === "bookings");
        link.classList.toggle("active", matches);
    });

    window.scrollTo({ top: 0, behavior: "smooth" });

    const allFilterBtn = document.getElementById("feedFilterAllBtn");
    const savedFilterBtn = document.getElementById("feedFilterSavedBtn");
    if (allFilterBtn) allFilterBtn.classList.toggle("active", normalizedTab === "explore");
    if (savedFilterBtn) savedFilterBtn.classList.toggle("active", normalizedTab === "favorites");

    if (normalizedTab === "explore") renderHomeFeed();
    if (normalizedTab === "search") renderDiscoverFeed();
    if (normalizedTab === "bookings") renderChatsFeed();
    if (normalizedTab === "favorites") renderFavoritesFeed();

    if (window.location.hash !== `#${normalizedTab}`) {
        window.history.replaceState(null, "", `#${normalizedTab}`);
    }
};

function renderFavoritesFeed() {
    if (!homePeopleList) return;
    const favIds = getFavorites();
    const favCreators = allCreators.filter((c) => favIds.includes(String(c.id)));

    if (homePeopleCount) {
        homePeopleCount.textContent = `${favCreators.length} saved`;
    }

    if (favCreators.length === 0) {
        homePeopleList.innerHTML = `
            <div class="empty-chats-state" style="grid-column: 1 / -1;">
                <div class="empty-chat-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                    </svg>
                </div>
                <h3 class="empty-title">No saved creators yet</h3>
                <p class="empty-desc">Tap the heart icon on any creator card to save them to your club list.</p>
                <button type="button" onclick="switchTab('explore')" class="empty-action-btn">Explore Creators</button>
            </div>
        `;
        return;
    }

    homePeopleList.innerHTML = favCreators.map(createProfileCardHTML).join("");
}

window.toggleProfileSheet = function () {
    if (!profileSheetModal) return;
    const isActive = profileSheetModal.classList.contains("active");

    if (isActive) {
        profileSheetModal.classList.remove("active");
        profileSheetModal.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";
    } else {
        updateSheetStats();
        if (window.TakoraAuth) {
            window.TakoraAuth.syncHeaderAndSheetUI();
        }
        profileSheetModal.classList.add("active");
        profileSheetModal.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";
    }
};

function updateSheetStats() {
    const connectionsCount = document.getElementById("sheetConnectionsCount");
    const favoritesCount = document.getElementById("sheetFavoritesCount");

    if (connectionsCount) {
        connectionsCount.textContent = getConnections().length;
    }
    if (favoritesCount) {
        favoritesCount.textContent = getFavorites().length;
    }
}

async function loadCreators() {
    try {
        const cached = localStorage.getItem("fc_cached_creators");
        if (cached) {
            const list = JSON.parse(cached);
            if (Array.isArray(list) && list.length > 0) {
                allCreators = sortFeaturedCreators(list);
                renderHomeFeed();
                renderDiscoverFeed();
                renderChatsFeed();
            }
        }
    } catch (_) {}

    try {
        let freshList = [];
        let fetched = false;

        try {
            const localController = new AbortController();
            const localTimeout = setTimeout(() => localController.abort(), 3500);
            const localRes = await fetch("/api/creators", { signal: localController.signal });
            clearTimeout(localTimeout);
            if (localRes.ok) {
                const localData = await localRes.json();
                if (localData && localData.success && Array.isArray(localData.creators) && localData.creators.length > 0) {
                    freshList = localData.creators;
                    fetched = true;
                }
            }
        } catch (_) {}

        if (!fetched) {
            try {
                const renderController = new AbortController();
                const renderTimeout = setTimeout(() => renderController.abort(), 4500);
                const response = await fetch(`${RENDER_BACKEND_URL}/api/creators`, { signal: renderController.signal });
                clearTimeout(renderTimeout);
                if (response.ok) {
                    const result = await response.json();
                    if (result && result.success && Array.isArray(result.creators) && result.creators.length > 0) {
                        freshList = result.creators;
                        fetched = true;
                    }
                }
            } catch (_) {}
        }

        if (fetched && freshList.length > 0) {
            allCreators = sortFeaturedCreators(freshList);
            try {
                localStorage.setItem("fc_cached_creators", JSON.stringify(allCreators));
            } catch (_) {}

            populateCityOptions();
            renderHomeFeed();
            renderDiscoverFeed();
            renderChatsFeed();
        } else if (allCreators.length === 0 && homePeopleList) {
            homePeopleList.innerHTML = `
                <div class="empty-chats-state" style="grid-column: 1 / -1;">
                    <h3 class="empty-title">Loading profiles...</h3>
                    <p class="empty-desc">Connecting to Takora creators. Tap below to retry.</p>
                    <button class="empty-action-btn" onclick="loadCreators()">Refresh Profiles</button>
                </div>
            `;
        }
    } catch (err) {
        console.warn("Issue loading creators:", err);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    let ticking = false;
    window.addEventListener("scroll", () => {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                const header = document.querySelector(".app-header");
                if (header) {
                    header.classList.toggle("is-scrolled", window.scrollY > 6);
                }
                ticking = false;
            });
            ticking = true;
        }
    }, { passive: true });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetTab = btn.dataset.tab;
            if (targetTab) switchTab(targetTab);
        });
    });

    if (discoverSearchInput) {
        discoverSearchInput.addEventListener("input", (e) => {
            searchQuery = e.target.value;
            if (clearSearchBtn) {
                clearSearchBtn.style.display = searchQuery ? "flex" : "none";
            }
            renderDiscoverFeed();
        });
    }

    if (clearSearchBtn) {
        clearSearchBtn.addEventListener("click", () => {
            if (discoverSearchInput) discoverSearchInput.value = "";
            searchQuery = "";
            clearSearchBtn.style.display = "none";
            renderDiscoverFeed();
        });
    }

    const citySelect = document.getElementById("filterCitySelect");
    if (citySelect) {
        citySelect.addEventListener("change", (e) => {
            filterCity = e.target.value;
            renderDiscoverFeed();
        });
    }

    const dateInput = document.getElementById("filterDateInput");
    if (dateInput) {
        dateInput.addEventListener("change", (e) => {
            filterDate = e.target.value;
            renderDiscoverFeed();
        });
    }

    const sortSelect = document.getElementById("filterSortSelect");
    if (sortSelect) {
        sortSelect.addEventListener("change", (e) => {
            filterSort = e.target.value;
            renderDiscoverFeed();
        });
    }

    document.querySelectorAll(".interest-tag-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const interest = btn.dataset.interest;
            if (btn.classList.contains("active")) {
                btn.classList.remove("active");
                filterInterest = "all";
            } else {
                document.querySelectorAll(".interest-tag-btn").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                filterInterest = interest || "all";
            }
            renderDiscoverFeed();
        });
    });

    window.addEventListener("takora:auth-changed", () => {
        syncSidebarPlanCard();
        if (currentTab === "bookings") {
            renderChatsFeed();
        }
    });

    const hash = window.location.hash.replace("#", "").toLowerCase();
    if (hash === "discover" || hash === "search") {
        switchTab("search");
    } else if (hash === "chats" || hash === "bookings") {
        switchTab("bookings");
    } else if (hash === "favorites") {
        switchTab("favorites");
    } else {
        switchTab("explore");
    }

    loadCreators();
});

const RENDER_BACKEND_URL = "https://creatorpay-backend.onrender.com";

const profileContent = document.getElementById("profileContent");
const backBtn = document.getElementById("backBtn");

const params = new URLSearchParams(window.location.search);
const creatorId = params.get("id");
const autoAction = params.get("action");

let selectedCreator = null;
let autoActionTriggered = false;
let activeProfileTab = "posts"; // "posts" | "media" | "about"

if (backBtn) {
    backBtn.addEventListener("click", (e) => {
        if (window.history.length > 1) {
            e.preventDefault();
            window.history.back();
        }
    });
}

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

function normalizeMode(raw) {
    if (raw === "voice_call" || raw === "voice") return "voice";
    if (raw === "video_call" || raw === "video") return "video";
    return "chat";
}

function getDeterministicMetrics(id) {
    const str = String(id || "takora");
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    const abs = Math.abs(hash);
    const photos = 8 + (abs % 19);
    const videos = 2 + (abs % 9);
    const likesRaw = 140 + (abs % 860);
    const pinnedLikes = 42 + (abs % 160);
    return {
        posts: 2,
        photos,
        videos,
        mediaTotal: 3,
        likesLabel: `${(likesRaw / 100).toFixed(1)}K`,
        pinnedLikes
    };
}

function getFavoritesList() {
    try {
        const stored = localStorage.getItem("fc_favorites");
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

function getLikedPostsMap() {
    try {
        const stored = localStorage.getItem("tk_liked_posts");
        return stored ? JSON.parse(stored) : {};
    } catch {
        return {};
    }
}

function showProfileToast(msg) {
    if (window.TakoraAuth && typeof window.TakoraAuth.showToast === "function") {
        window.TakoraAuth.showToast(msg);
        return;
    }
    let toast = document.getElementById("tkInlineProfileToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "tkInlineProfileToast";
        toast.style.cssText = "position:fixed;bottom:84px;left:50%;transform:translateX(-50%);background:#14171F;color:#F8FAFC;border:1px solid rgba(0,175,240,0.35);padding:10px 18px;border-radius:999px;font-size:13px;font-weight:700;z-index:99999;";
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.display = "block";
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
        toast.style.display = "none";
    }, 2200);
}

async function loadProfile() {
    if (!creatorId) {
        displayError("Profile not found", "Please return to Takora and choose a creator to view.");
        return;
    }

    try {
        const cached = localStorage.getItem("fc_cached_creators");
        if (cached) {
            const list = JSON.parse(cached);
            const found = list.find((item) => String(item.id) === String(creatorId));
            if (found) {
                selectedCreator = found;
                displayProfile(found);
                maybeOpenAutoAction(found);
            }
        }
    } catch (_) {}

    try {
        let creators = [];
        let fetchedSuccessfully = false;

        try {
            const localController = new AbortController();
            const localTimeout = setTimeout(() => localController.abort(), 3500);
            const localRes = await fetch("/api/creators", { signal: localController.signal });
            clearTimeout(localTimeout);
            if (localRes.ok) {
                const localData = await localRes.json();
                if (localData && localData.success && Array.isArray(localData.creators) && localData.creators.length > 0) {
                    creators = localData.creators;
                    fetchedSuccessfully = true;
                }
            }
        } catch (_) {}

        if (!fetchedSuccessfully) {
            try {
                const renderController = new AbortController();
                const renderTimeout = setTimeout(() => renderController.abort(), 4500);
                const renderRes = await fetch(`${RENDER_BACKEND_URL}/api/creators`, { signal: renderController.signal });
                clearTimeout(renderTimeout);
                if (renderRes.ok) {
                    const renderData = await renderRes.json();
                    if (renderData && renderData.success && Array.isArray(renderData.creators) && renderData.creators.length > 0) {
                        creators = renderData.creators;
                        fetchedSuccessfully = true;
                    }
                }
            } catch (_) {}
        }

        if (fetchedSuccessfully && creators.length > 0) {
            try {
                localStorage.setItem("fc_cached_creators", JSON.stringify(creators));
            } catch (_) {}

            const creator = creators.find((item) => String(item.id) === String(creatorId));
            if (creator) {
                selectedCreator = creator;
                displayProfile(creator);
                maybeOpenAutoAction(creator);
                return;
            }
        }

        if (!selectedCreator) {
            displayError("Profile does not exist", "The requested Takora profile could not be found.");
        }
    } catch (error) {
        console.error("Profile load error:", error);
        if (!selectedCreator) {
            displayError("Unable to load profile", "Please check your internet connection and try again.");
        }
    }
}

function maybeOpenAutoAction(creator) {
    if (autoActionTriggered || !autoAction || !window.openInteractionModal) return;
    autoActionTriggered = true;
    setTimeout(() => {
        window.openInteractionModal(creator, normalizeMode(autoAction));
    }, 250);
}

window.toggleProfileFav = function (event, id) {
    if (event) event.stopPropagation();
    const favs = getFavoritesList();
    const strId = String(id);
    const idx = favs.indexOf(strId);
    let isNowFav = false;
    if (idx > -1) {
        favs.splice(idx, 1);
    } else {
        favs.push(strId);
        isNowFav = true;
    }
    try {
        localStorage.setItem("fc_favorites", JSON.stringify(favs));
    } catch (_) {}

    const favBtns = document.querySelectorAll("[data-profile-fav-btn]");
    favBtns.forEach((btn) => {
        btn.classList.toggle("is-fav", isNowFav);
        const svg = btn.querySelector("svg");
        if (svg) {
            svg.setAttribute("fill", isNowFav ? "#00AFF0" : "none");
            svg.setAttribute("stroke", isNowFav ? "#00AFF0" : "currentColor");
        }
    });

    showProfileToast(isNowFav ? "Saved to your favorites" : "Removed from favorites");
};

window.togglePostLike = function (event, postKey) {
    if (event) event.stopPropagation();
    const map = getLikedPostsMap();
    map[postKey] = !map[postKey];
    try {
        localStorage.setItem("tk_liked_posts", JSON.stringify(map));
    } catch (_) {}
    if (selectedCreator) {
        displayProfile(selectedCreator);
    }
};

window.switchProfileTab = function (tabName) {
    if (tabName !== "posts" && tabName !== "media" && tabName !== "about") return;
    activeProfileTab = tabName;
    if (selectedCreator) {
        displayProfile(selectedCreator);
    }
};

window.copyProfileLink = async function (event) {
    if (event) event.stopPropagation();
    const url = window.location.href;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            showProfileToast("Creator profile link copied");
            return;
        }
    } catch (_) {}
    showProfileToast("Share this URL to invite friends");
};

window.handleProfileBack = function () {
    if (window.history.length > 1) {
        window.history.back();
    } else {
        window.location.href = "creator_home.html";
    }
};

window.toggleHeroFullscreen = function () {
    const modal = document.getElementById("heroLightboxModal");
    const imgEl = document.getElementById("lightboxImage");
    if (!modal) return;
    if (modal.style.display === "none" || !modal.style.display) {
        const safeImg = getSafeImageUrl(selectedCreator);
        if (!safeImg) return;
        if (imgEl) {
            imgEl.src = safeImg;
        }
        modal.style.display = "flex";
        document.body.style.overflow = "hidden";
    } else {
        modal.style.display = "none";
        document.body.style.overflow = "";
    }
};

function verifiedBadgeSVG(size = 18) {
    return `
        <span class="of-verified-svg" title="18+ Verified Creator" aria-label="Verified Creator">
            <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill="#00AFF0"></circle>
                <path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="#04131C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
        </span>
    `;
}

function buildSubscriptionCardHTML(creator, auth) {
    const ent = auth.entitlements || {};
    const sub = auth.subscription;
    const hasSub = Boolean(sub && sub.hasActiveAccess);

    const cardLabel = hasSub
        ? `ACTIVE PASS · ${escapeHTML((sub.planName || "Member").toUpperCase())}`
        : "1-ON-1 PRIVATE ACCESS";

    const manageText = hasSub ? "Manage Plan" : "See All Plans";
    const videoPriceText = ent.video ? "✓ Unlocked" : "Premium ₹99/mo";
    const chatTagText = ent.chat ? "✓ Open" : "₹9+";
    const voiceTagText = ent.voice ? "✓ Open" : "₹29+";

    const footnoteText = hasSub
        ? `Your ${escapeHTML(sub.planName)} membership is active.${!ent.video ? " Upgrade to Premium (₹99/mo) for unlimited HD Video Calls." : " All chat, voice, and HD video rooms are unlocked."}`
        : "Subscribe once for unlimited creator access. Cancel anytime with 1 tap.";

    return `
        <section class="of-subscription-card" aria-label="Subscription and Direct Connect">
            <div class="of-sub-card-head">
                <span class="of-sub-label">${cardLabel}</span>
                <a href="pricing.html" class="of-sub-manage-link">${manageText} &rarr;</a>
            </div>

            <button type="button" class="of-primary-pill-cta" onclick="window.triggerInteraction('video')" aria-label="Start HD Video Call with ${escapeHTML(creator.name || "Creator")}">
                <span class="of-cta-left">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polygon points="23 7 16 12 23 17 23 7"></polygon>
                        <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                    </svg>
                    <span>${ent.video ? "START HD VIDEO CALL" : "UNLOCK HD VIDEO CALL"}</span>
                </span>
                <span class="of-cta-price">${videoPriceText}</span>
            </button>

            <div class="of-secondary-pills-row">
                <button type="button" class="of-outline-pill-cta" onclick="window.triggerInteraction('chat')" aria-label="Message ${escapeHTML(creator.name || "Creator")}">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                    <span>Chat</span>
                    <span class="of-pill-sub-tag ${ent.chat ? "unlocked" : ""}">${chatTagText}</span>
                </button>

                <button type="button" class="of-outline-pill-cta" onclick="window.triggerInteraction('voice')" aria-label="Voice Call ${escapeHTML(creator.name || "Creator")}">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                    <span>Voice</span>
                    <span class="of-pill-sub-tag ${ent.voice ? "unlocked" : ""}">${voiceTagText}</span>
                </button>
            </div>

            <p class="of-sub-footnote">${footnoteText}</p>
        </section>
    `;
}

function buildPostsTabHTML(creator, image, initials, name, handle, intro, ent, metrics) {
    const likedMap = getLikedPostsMap();
    const postKey1 = `post_${creator.id}_1`;
    const postKey2 = `post_${creator.id}_2`;
    const isLiked1 = Boolean(likedMap[postKey1]);
    const isLiked2 = Boolean(likedMap[postKey2]);
    const likeCount1 = metrics.pinnedLikes + (isLiked1 ? 1 : 0);
    const likeCount2 = Math.max(18, Math.floor(metrics.pinnedLikes * 0.72)) + (isLiked2 ? 1 : 0);

    const miniAvatarHTML = image
        ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='inline';"><span style="display:none;">${escapeHTML(initials)}</span>`
        : `<span>${escapeHTML(initials)}</span>`;

    const post1Media = image
        ? `
            <div class="of-post-media-box" onclick="toggleHeroFullscreen()" role="button" tabindex="0" aria-label="View ${escapeHTML(name)} full photo">
                <img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" class="of-post-media-img" referrerpolicy="no-referrer" onerror="this.style.display='none';">
                <div class="of-post-media-scrim">
                    <span class="of-post-media-hint">Verified 18+ Creator Showcase</span>
                    <span class="of-post-expand-tag">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <polyline points="15 3 21 3 21 9"></polyline>
                            <polyline points="9 21 3 21 3 15"></polyline>
                            <line x1="21" y1="3" x2="14" y2="10"></line>
                            <line x1="3" y1="21" x2="10" y2="14"></line>
                        </svg>
                        Full Photo
                    </span>
                </div>
            </div>
        `
        : `
            <div class="of-vault-stage" style="min-height: 200px;">
                <div class="of-vault-overlay-content">
                    <div class="of-avatar-initials" style="font-size: 40px;">${escapeHTML(initials)}</div>
                    <div class="of-vault-desc">Private 1-on-1 Profile</div>
                </div>
            </div>
        `;

    const vaultBlurBg = image
        ? `<img src="${escapeHTML(image)}" alt="" class="of-vault-bg-blur" aria-hidden="true" referrerpolicy="no-referrer" onerror="this.style.display='none';">`
        : "";

    return `
        <div class="of-feed-list">
            <!-- Post 1: Pinned Creator Post -->
            <article class="of-post-card">
                <div class="of-post-header">
                    <div class="of-post-author">
                        <div class="of-post-mini-avatar">${miniAvatarHTML}</div>
                        <div class="of-post-author-meta">
                            <div class="of-post-name-row">
                                <span class="of-post-name">${escapeHTML(name)}</span>
                                ${verifiedBadgeSVG(15)}
                            </div>
                            <div class="of-post-sub">${escapeHTML(handle)} · Active today</div>
                        </div>
                    </div>
                    <span class="of-post-pin-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#00AFF0" stroke-width="2.2">
                            <path d="M12 17v5"></path>
                            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path>
                        </svg>
                        Pinned
                    </span>
                </div>

                <p class="of-post-caption">${escapeHTML(intro)} Tap below to message me directly or jump into a live 1-on-1 call.</p>

                ${post1Media}

                <div class="of-post-actions">
                    <div class="of-post-actions-left">
                        <button type="button" class="of-post-icon-btn ${isLiked1 ? "liked" : ""}" onclick="togglePostLike(event, '${escapeHTML(postKey1)}')" aria-label="Like post">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="${isLiked1 ? "#00AFF0" : "none"}" stroke="currentColor" stroke-width="2">
                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                            </svg>
                            <span>${likeCount1}</span>
                        </button>

                        <button type="button" class="of-post-icon-btn" onclick="window.triggerInteraction('chat')" aria-label="Send message">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                            </svg>
                            <span>Message</span>
                        </button>
                    </div>

                    <button type="button" class="of-post-tip-btn" onclick="window.triggerInteraction('video')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <polygon points="23 7 16 12 23 17 23 7"></polygon>
                            <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                        </svg>
                        <span>Video Call</span>
                    </button>
                </div>
            </article>

            <!-- Post 2: Private Live Room / Locked Vault Card -->
            <article class="of-post-card">
                <div class="of-post-header">
                    <div class="of-post-author">
                        <div class="of-post-mini-avatar">${miniAvatarHTML}</div>
                        <div class="of-post-author-meta">
                            <div class="of-post-name-row">
                                <span class="of-post-name">${escapeHTML(name)}</span>
                                ${verifiedBadgeSVG(15)}
                            </div>
                            <div class="of-post-sub">${escapeHTML(handle)} · Private 1-on-1 Room</div>
                        </div>
                    </div>
                </div>

                <p class="of-post-caption">1-on-1 HD Video Calls &amp; Private Audio Sessions are open for members. Join my private room anytime.</p>

                <div class="of-vault-stage">
                    ${vaultBlurBg}
                    <div class="of-vault-overlay-content">
                        <div class="of-vault-lock-circle">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                ${ent.video
                                    ? `<polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>`
                                    : `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>`
                                }
                            </svg>
                        </div>
                        <div class="of-vault-title">${ent.video ? "HD Video Room Ready" : "Private Video & Voice Room"}</div>
                        <div class="of-vault-desc">
                            ${ent.video
                                ? `Your Premium membership unlocks instant face-to-face video with ${escapeHTML(name)}.`
                                : `Included with Takora Premium (₹99/mo). Chat starts at ₹9/mo and Voice Calls at ₹29/mo.`}
                        </div>
                        <button type="button" class="of-vault-cta-btn" onclick="window.triggerInteraction('video')">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
                                <polygon points="23 7 16 12 23 17 23 7"></polygon>
                                <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                            </svg>
                            <span>${ent.video ? "Enter Video Call" : "Unlock Video Call"}</span>
                        </button>
                    </div>
                </div>

                <div class="of-post-actions">
                    <div class="of-post-actions-left">
                        <button type="button" class="of-post-icon-btn ${isLiked2 ? "liked" : ""}" onclick="togglePostLike(event, '${escapeHTML(postKey2)}')" aria-label="Like post">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="${isLiked2 ? "#00AFF0" : "none"}" stroke="currentColor" stroke-width="2">
                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                            </svg>
                            <span>${likeCount2}</span>
                        </button>

                        <button type="button" class="of-post-icon-btn" onclick="window.triggerInteraction('voice')" aria-label="Voice Call">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                            </svg>
                            <span>Voice</span>
                        </button>
                    </div>

                    <button type="button" class="of-post-tip-btn" onclick="window.triggerInteraction('chat')">
                        <span>Open Chat</span>
                    </button>
                </div>
            </article>
        </div>
    `;
}

function buildMediaTabHTML(image, initials, name, ent) {
    return `
        <div class="of-media-grid-wrap">
            <div class="of-media-grid">
                ${image ? `
                    <div class="of-media-tile" onclick="toggleHeroFullscreen()" role="button" tabindex="0" aria-label="View portrait photo">
                        <img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" referrerpolicy="no-referrer" onerror="this.style.display='none';">
                        <div class="of-media-tile-scrim">Profile Portrait</div>
                    </div>
                ` : ""}

                <button type="button" class="of-media-tile of-media-room-tile" onclick="window.triggerInteraction('video')">
                    <div class="of-media-room-icon">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <polygon points="23 7 16 12 23 17 23 7"></polygon>
                            <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                        </svg>
                    </div>
                    <span class="of-media-room-title">1-on-1 HD Video</span>
                    <span class="of-media-room-sub">${ent.video ? "✓ Unlocked" : "Premium ₹99/mo"}</span>
                </button>

                <button type="button" class="of-media-tile of-media-room-tile" onclick="window.triggerInteraction('voice')">
                    <div class="of-media-room-icon">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                        </svg>
                    </div>
                    <span class="of-media-room-title">Private Voice Call</span>
                    <span class="of-media-room-sub">${ent.voice ? "✓ Unlocked" : "Pro ₹29/mo"}</span>
                </button>

                <button type="button" class="of-media-tile of-media-room-tile" onclick="window.triggerInteraction('chat')">
                    <div class="of-media-room-icon">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                        </svg>
                    </div>
                    <span class="of-media-room-title">Direct Chat</span>
                    <span class="of-media-room-sub">${ent.chat ? "✓ Unlocked" : "Basic ₹9/mo"}</span>
                </button>
            </div>
        </div>
    `;
}

function buildAboutTabHTML(creator, name, intro, interestsStr, languagesStr, location) {
    const dates = Array.isArray(creator.available_dates) ? creator.available_dates.slice(0, 6) : [];
    const formattedDates = dates.map((d) => {
        try {
            return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        } catch (_) {
            return String(d);
        }
    });

    return `
        <div class="of-about-tab-wrap">
            <div class="of-about-section">
                <div class="of-about-heading">About ${escapeHTML(name)}</div>
                <p class="of-about-text">${escapeHTML(intro)}</p>
            </div>

            <div class="of-about-section">
                <div class="of-about-heading">Club Interests &amp; Topics</div>
                <p class="of-about-text">${escapeHTML(interestsStr)}</p>
            </div>

            <div class="of-about-section">
                <div class="of-about-heading">Languages &amp; Region</div>
                <p class="of-about-text">${escapeHTML(languagesStr)}${location ? ` · ${escapeHTML(location)}` : ""}</p>
            </div>

            ${formattedDates.length > 0 ? `
                <div class="of-about-section">
                    <div class="of-about-heading">Upcoming Availability</div>
                    <div class="of-dates-list">${formattedDates.map((d) => `<span>${escapeHTML(d)}</span>`).join("<span>·</span>")}</div>
                </div>
            ` : ""}

            <div class="of-about-section">
                <div class="of-about-heading">Membership Access</div>
                <p class="of-about-text">Basic (₹9/mo) unlocks 1-on-1 Chat · Pro (₹29/mo) adds Voice Calls · Premium (₹99/mo) unlocks HD Video Calls across all creators.</p>
                <div style="margin-top: 12px;">
                    <a href="pricing.html" class="of-vault-cta-btn" style="text-decoration:none;">View Monthly Plans &rarr;</a>
                </div>
            </div>
        </div>
    `;
}

function displayProfile(creator) {
    const image = getSafeImageUrl(creator);
    const name = (creator.name && creator.name.trim()) || "Creator";
    const initials = getInitials(name);
    const handle = makeHandle(name, creator.id);
    const location = (creator.creator_location || creator.location || "").trim();
    const intro = (creator.bio && creator.bio.trim()) || `Welcome to ${name}'s private 18+ creator page on Takora. Unlock 1-on-1 private chat, live audio sessions, and HD video calls.`;

    let interestsStr = "Private 1-on-1 Chat · Live Voice · HD Video";
    if (Array.isArray(creator.tags) && creator.tags.length > 0) {
        interestsStr = creator.tags.join(" · ");
    } else if (typeof creator.tags === "string" && creator.tags.trim()) {
        interestsStr = creator.tags.split(",").map((t) => t.trim()).join(" · ");
    }

    const languagesStr = creator.languages || "English · Hindi";
    const favs = getFavoritesList();
    const isFav = favs.includes(String(creator.id));
    const metrics = getDeterministicMetrics(creator.id);

    const auth = window.TakoraAuth
        ? window.TakoraAuth.getState()
        : { authenticated: false, subscription: null, entitlements: { chat: false, voice: false, video: false } };
    const ent = auth.entitlements || {};

    document.title = `${name} (${handle}) | Takora — 18+ Private Creator Club`;

    const coverBgHTML = image
        ? `<img src="${escapeHTML(image)}" alt="" class="of-cover-img" referrerpolicy="no-referrer" onerror="this.style.display='none';">`
        : "";

    const avatarContentHTML = image
        ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"><span class="of-avatar-initials" style="display:none;">${escapeHTML(initials)}</span>`
        : `<span class="of-avatar-initials">${escapeHTML(initials)}</span>`;

    const metaBits = [
        `<strong>${escapeHTML(handle)}</strong>`,
        "18+ Verified",
        location || "Available today"
    ].join(` <span aria-hidden="true">·</span> `);

    const subscriptionCardHTML = buildSubscriptionCardHTML(creator, auth);

    let tabBodyHTML = "";
    if (activeProfileTab === "media") {
        tabBodyHTML = buildMediaTabHTML(image, initials, name, ent);
    } else if (activeProfileTab === "about") {
        tabBodyHTML = buildAboutTabHTML(creator, name, intro, interestsStr, languagesStr, location);
    } else {
        tabBodyHTML = buildPostsTabHTML(creator, image, initials, name, handle, intro, ent, metrics);
    }

    profileContent.innerHTML = `
        <div class="of-profile-layout">
            <!-- LEFT / MAIN CREATOR PROFILE FEED -->
            <div class="of-main-column">
                <!-- 1. Signature OnlyFans Cover Banner -->
                <div class="of-cover-banner">
                    ${coverBgHTML}
                    <div class="of-cover-scrim"></div>

                    <div class="of-cover-top-bar">
                        <button type="button" class="of-glass-icon-btn" onclick="handleProfileBack()" aria-label="Go Back">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                                <line x1="19" y1="12" x2="5" y2="12"></line>
                                <polyline points="12 19 5 12 12 5"></polyline>
                            </svg>
                        </button>

                        <div class="of-cover-top-right">
                            ${image ? `
                                <button type="button" class="of-glass-icon-btn" onclick="toggleHeroFullscreen()" aria-label="View Fullscreen Photo" title="View Fullscreen Photo">
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                        <polyline points="15 3 21 3 21 9"></polyline>
                                        <polyline points="9 21 3 21 3 15"></polyline>
                                        <line x1="21" y1="3" x2="14" y2="10"></line>
                                        <line x1="3" y1="21" x2="10" y2="14"></line>
                                    </svg>
                                </button>
                            ` : ""}

                            <button type="button" class="of-glass-icon-btn" onclick="copyProfileLink(event)" aria-label="Share Profile" title="Copy Profile Link">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="18" cy="5" r="3"></circle>
                                    <circle cx="6" cy="12" r="3"></circle>
                                    <circle cx="18" cy="19" r="3"></circle>
                                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                                </svg>
                            </button>
                        </div>
                    </div>

                    <div class="of-cover-stats-strip">
                        <span class="of-cover-stat-item">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                                <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                <polyline points="21 15 16 10 5 21"></polyline>
                            </svg>
                            ${metrics.photos}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span class="of-cover-stat-item">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polygon points="23 7 16 12 23 17 23 7"></polygon>
                                <rect x="1" y="5" width="15" height="14" rx="2"></rect>
                            </svg>
                            ${metrics.videos}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span class="of-cover-stat-item">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                            </svg>
                            ${metrics.likesLabel}
                        </span>
                    </div>
                </div>

                <!-- 2. Overlapping Circular Avatar + Circular Action Row + Identity -->
                <div class="of-profile-header-body">
                    <div class="of-avatar-actions-row">
                        <div class="of-avatar-ring" onclick="toggleHeroFullscreen()" role="button" tabindex="0" aria-label="View ${escapeHTML(name)} avatar fullscreen">
                            ${avatarContentHTML}
                        </div>

                        <div class="of-circle-actions">
                            <button type="button" class="of-circle-action-btn" onclick="window.triggerInteraction('chat')" aria-label="Send Direct Message" title="Private Chat">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                                </svg>
                            </button>

                            <button type="button" class="of-circle-action-btn" onclick="window.triggerInteraction('voice')" aria-label="Start Voice Call" title="Voice Call">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                                </svg>
                            </button>

                            <button type="button" class="of-circle-action-btn primary-ring" onclick="window.triggerInteraction('video')" aria-label="Start HD Video Call" title="HD Video Call">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <polygon points="23 7 16 12 23 17 23 7"></polygon>
                                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                                </svg>
                            </button>

                            <button type="button" data-profile-fav-btn class="of-circle-action-btn ${isFav ? "is-fav" : ""}" onclick="toggleProfileFav(event, '${escapeHTML(creator.id)}')" aria-label="Save Favorite" title="Save Favorite">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? "#00AFF0" : "none"}" stroke="${isFav ? "#00AFF0" : "currentColor"}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                                </svg>
                            </button>
                        </div>
                    </div>

                    <div class="of-name-lockup">
                        <h1 class="of-display-name">${escapeHTML(name)}</h1>
                        ${verifiedBadgeSVG(20)}
                    </div>
                    <div class="of-handle-meta">${metaBits}</div>

                    <p class="of-bio-block">${escapeHTML(intro)}</p>

                    <div class="of-meta-inline-list">
                        <span class="of-meta-inline-item">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="10"></circle>
                                <line x1="2" y1="12" x2="22" y2="12"></line>
                                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                            </svg>
                            ${escapeHTML(languagesStr)}
                        </span>
                        <span class="of-meta-inline-item">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                            </svg>
                            ${escapeHTML(interestsStr)}
                        </span>
                    </div>
                </div>

                <!-- Mobile Subscription & Direct Connect Card -->
                <div class="of-mobile-access-wrap">
                    ${subscriptionCardHTML}
                </div>

                <!-- 3. OnlyFans Profile Tabs: Posts | Media | About -->
                <div class="of-tabs-bar" role="tablist" aria-label="Creator Content Tabs">
                    <button type="button" role="tab" aria-selected="${activeProfileTab === "posts"}" class="of-tab-btn ${activeProfileTab === "posts" ? "active" : ""}" onclick="switchProfileTab('posts')">
                        <span>POSTS</span>
                        <span class="of-tab-count">${metrics.posts}</span>
                    </button>
                    <button type="button" role="tab" aria-selected="${activeProfileTab === "media"}" class="of-tab-btn ${activeProfileTab === "media" ? "active" : ""}" onclick="switchProfileTab('media')">
                        <span>MEDIA</span>
                        <span class="of-tab-count">${image ? 4 : 3}</span>
                    </button>
                    <button type="button" role="tab" aria-selected="${activeProfileTab === "about"}" class="of-tab-btn ${activeProfileTab === "about" ? "active" : ""}" onclick="switchProfileTab('about')">
                        <span>ABOUT</span>
                    </button>
                </div>

                <!-- 4. Active Tab Content -->
                ${tabBodyHTML}
            </div>

            <!-- RIGHT SIDEBAR (Desktop Only — Sticky OnlyFans Subscription Box) -->
            <aside class="of-sidebar-column" aria-label="Creator Access Sidebar">
                ${subscriptionCardHTML}

                <div class="of-sidebar-details-card">
                    <div class="of-sidebar-details-title">Creator Details</div>
                    <div class="of-detail-row">
                        <span class="of-detail-key">Handle</span>
                        <span class="of-detail-val">${escapeHTML(handle)}</span>
                    </div>
                    <div class="of-detail-row">
                        <span class="of-detail-key">Verification</span>
                        <span class="of-detail-val" style="color: var(--of-cyan);">18+ Verified</span>
                    </div>
                    <div class="of-detail-row">
                        <span class="of-detail-key">Languages</span>
                        <span class="of-detail-val">${escapeHTML(languagesStr)}</span>
                    </div>
                    ${location ? `
                        <div class="of-detail-row">
                            <span class="of-detail-key">Location</span>
                            <span class="of-detail-val">${escapeHTML(location)}</span>
                        </div>
                    ` : ""}
                </div>
            </aside>
        </div>

        <!-- Sticky Bottom Mobile Thumb CTA Bar (<960px only) -->
        <div class="sticky-connect-bar">
            <button type="button" class="sticky-action-pill" onclick="window.triggerInteraction('chat')" aria-label="Chat with ${escapeHTML(name)}">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <span>Chat</span>
            </button>

            <button type="button" class="sticky-action-pill" onclick="window.triggerInteraction('voice')" aria-label="Voice Call with ${escapeHTML(name)}">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                </svg>
                <span>Voice</span>
            </button>

            <button type="button" class="sticky-action-pill primary" onclick="window.triggerInteraction('video')" aria-label="Video Call with ${escapeHTML(name)}">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <polygon points="23 7 16 12 23 17 23 7"></polygon>
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
                </svg>
                <span>Video Call</span>
            </button>
        </div>
    `;
}

window.triggerInteraction = function (type) {
    if (!selectedCreator) return;
    const mode = normalizeMode(type);
    if (window.TakoraAuth && typeof window.TakoraAuth.checkAndStartInteraction === "function") {
        window.TakoraAuth.checkAndStartInteraction(selectedCreator, mode);
    } else if (window.openInteractionModal) {
        window.openInteractionModal(selectedCreator, mode);
    }
};

function displayError(title, message) {
    profileContent.innerHTML = `
        <div class="profile-error-box">
            <h2>${escapeHTML(title)}</h2>
            <p style="color: var(--tk-muted); margin: 8px 0 20px;">${escapeHTML(message)}</p>
            <a href="creator_home.html" class="return-home-btn">Explore Creators</a>
        </div>
    `;
}

window.addEventListener("takora:auth-changed", () => {
    if (selectedCreator) {
        displayProfile(selectedCreator);
    }
});

loadProfile();
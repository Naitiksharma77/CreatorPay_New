/**
 * Takora — Mobile-First Admin & Subscription Dashboard
 * Preserves existing backend API contracts, database persistence, and server-side key safety.
 */

const API_URL = "https://creatorpay-backend.onrender.com";

let allCreators = [];
let allTransactions = [];
let currentCreatorFilter = "";
let currentTxFilter = "";
let currentPeriod = "7d";
let currentTab = "overview";
let isRefreshing = false;
let pendingDeleteId = null;

// Modals / Bottom Sheets
const creatorModal = document.getElementById("creatorModal");
const addCreatorButton = document.getElementById("addCreatorButton");
const topAddCreatorBtn = document.getElementById("topAddCreatorBtn");
const closeModalButton = document.getElementById("closeModalButton");
const creatorForm = document.getElementById("creatorForm");

const editCreatorModal = document.getElementById("editCreatorModal");
const closeEditModalButton = document.getElementById("closeEditModalButton");
const editCreatorForm = document.getElementById("editCreatorForm");

const deleteConfirmModal = document.getElementById("deleteConfirmModal");
const closeDeleteConfirmBtn = document.getElementById("closeDeleteConfirmBtn");
const abortDeleteBtn = document.getElementById("abortDeleteBtn");
const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");
const deleteConfirmBody = document.getElementById("deleteConfirmBody");

// Edit photo controls
const editExistingProfileImage = document.getElementById("editExistingProfileImage");
const editImagePreview = document.getElementById("editImagePreview");
const editProfileImage = document.getElementById("editProfileImage");
const editPhotoStatusTitle = document.getElementById("editPhotoStatusTitle");
const editPhotoStatusSub = document.getElementById("editPhotoStatusSub");
const revertPhotoBtn = document.getElementById("revertPhotoBtn");

// Search & Lists
const adminSearchInput = document.getElementById("adminSearchInput");
const txSearchInput = document.getElementById("txSearchInput");
const creatorCount = document.getElementById("creatorCount");
const txCountLabel = document.getElementById("txCountLabel");
const creatorMobileCards = document.getElementById("creatorMobileCards");
const creatorListTableBody = document.getElementById("creatorListTableBody");
const subTransactionsMobileList = document.getElementById("subTransactionsMobileList");
const subTransactionsTableBody = document.getElementById("subTransactionsTableBody");
const overviewRecentTxList = document.getElementById("overviewRecentTxList");

// Navigation & Filters
const activeViewTitle = document.getElementById("activeViewTitle");
const manualRefreshBtn = document.getElementById("manualRefreshBtn");
const periodButtons = document.querySelectorAll(".period-btn");
const tabButtons = document.querySelectorAll("[data-tab]");
const tabPanels = document.querySelectorAll(".tab-panel");

// KPI & Summary Elements
const overviewDateLine = document.getElementById("overviewDateLine");
const statMrr = document.getElementById("statMrr");
const statActiveSubsTrend = document.getElementById("statActiveSubsTrend");
const statRevenue = document.getElementById("statRevenue");
const statRevenueTrend = document.getElementById("statRevenueTrend");
const statActiveSubs = document.getElementById("statActiveSubs");
const statSubscribersTotal = document.getElementById("statSubscribersTotal");
const statCreatorsCount = document.getElementById("statCreatorsCount");
const statRegisteredUsers = document.getElementById("statRegisteredUsers");
const statVisitorsCount = document.getElementById("statVisitorsCount");

const statPaymentSuccessRate = document.getElementById("statPaymentSuccessRate");
const statFailedSummary = document.getElementById("statFailedSummary");
const overviewBasicCount = document.getElementById("overviewBasicCount");
const overviewProCount = document.getElementById("overviewProCount");
const overviewPremiumCount = document.getElementById("overviewPremiumCount");

const subPlanBasicCount = document.getElementById("subPlanBasicCount");
const subPlanProCount = document.getElementById("subPlanProCount");
const subPlanPremiumCount = document.getElementById("subPlanPremiumCount");
const subCancelledCount = document.getElementById("subCancelledCount");
const subFailedCount = document.getElementById("subFailedCount");

const revenueBarChartContainer = document.getElementById("revenueBarChartContainer");
const barChartSubtitle = document.getElementById("barChartSubtitle");
const chartSelectedReadout = document.getElementById("chartSelectedReadout");

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function safeImageUrl(url) {
    if (!url || typeof url !== "string") return "";
    const trimmed = url.trim();
    if (
        trimmed.startsWith("https://") ||
        trimmed.startsWith("http://") ||
        trimmed.startsWith("/") ||
        trimmed.startsWith("blob:") ||
        trimmed.startsWith("data:image/")
    ) {
        return trimmed;
    }
    return "";
}

function makeInitialsDataUri(name) {
    const letters = String(name || "T")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("") || "T";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#EFF6FF"/><text x="48" y="56" text-anchor="middle" font-family="sans-serif" font-size="32" font-weight="700" fill="#2563EB">${escapeHTML(letters)}</text></svg>`;
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

function getCreatorInitials(name) {
    return String(name || "T")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("") || "T";
}

function formatINR(val) {
    return "₹" + Number(val || 0).toLocaleString("en-IN");
}

function formatDateTime(iso) {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    } catch (_) {
        return "—";
    }
}

function showToast(message, isError = false) {
    let toast = document.getElementById("adminActionToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "adminActionToast";
        toast.style.cssText =
            "position: fixed; left: 16px; right: 16px; bottom: 74px; max-width: 380px; margin: 0 auto; padding: 12px 16px; border-radius: 12px; font-size: 13.5px; font-weight: 600; z-index: 9999; box-shadow: 0 10px 24px rgba(15,23,42,0.18); transition: opacity 0.2s ease, transform 0.2s ease; text-align: center;";
        document.body.appendChild(toast);
    }
    toast.style.background = isError ? "#DC2626" : "#0F172A";
    toast.style.color = "#FFFFFF";
    toast.textContent = message;
    toast.style.opacity = "1";
    toast.style.transform = "translateY(0)";

    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(8px)";
    }, 3200);
}

function updateHeaderDate() {
    if (!overviewDateLine) return;
    try {
        const formatted = new Date().toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric"
        });
        overviewDateLine.textContent = `${formatted} · Live subscription & creator metrics`;
    } catch (_) {
        overviewDateLine.textContent = "Live subscription & creator metrics";
    }
}

// ===============================
// TAB SWITCHING (MOBILE BOTTOM BAR & DESKTOP SIDEBAR)
// ===============================

const TAB_TITLES = {
    overview: "Overview",
    subscriptions: "Subscriptions",
    creators: "Creators"
};

window.switchAdminTab = function (tabName) {
    if (!TAB_TITLES[tabName]) return;
    currentTab = tabName;

    tabButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-tab") === tabName);
    });

    tabPanels.forEach((panel) => {
        panel.classList.toggle("active", panel.id === `panel-${tabName}`);
    });

    if (activeViewTitle) {
        activeViewTitle.textContent = TAB_TITLES[tabName];
    }

    window.scrollTo({ top: 0, behavior: "instant" });
};

tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-tab");
        if (target) switchAdminTab(target);
    });
});

// ===============================
// MODAL / BOTTOM-SHEET CONTROLS
// ===============================

function openAddCreatorSheet() {
    if (creatorModal) creatorModal.classList.add("active");
}

if (addCreatorButton) addCreatorButton.addEventListener("click", openAddCreatorSheet);
if (topAddCreatorBtn) topAddCreatorBtn.addEventListener("click", openAddCreatorSheet);

if (closeModalButton && creatorModal) {
    closeModalButton.addEventListener("click", () => creatorModal.classList.remove("active"));
}
if (creatorModal) {
    creatorModal.addEventListener("click", (event) => {
        if (event.target === creatorModal) creatorModal.classList.remove("active");
    });
}

if (closeEditModalButton && editCreatorModal) {
    closeEditModalButton.addEventListener("click", () => editCreatorModal.classList.remove("active"));
}
if (editCreatorModal) {
    editCreatorModal.addEventListener("click", (event) => {
        if (event.target === editCreatorModal) editCreatorModal.classList.remove("active");
    });
}

window.openEditModal = function (id) {
    const creator = allCreators.find((c) => String(c.id) === String(id));
    if (!creator) return;

    document.getElementById("editCreatorId").value = creator.id;
    document.getElementById("editCreatorName").value = creator.name || "";
    document.getElementById("editCreatorCategory").value = creator.category || "";
    document.getElementById("editCreatorBio").value = creator.bio || "";
    document.getElementById("editCreatorPrice").value = creator.price || 49;

    const editAgeEl = document.getElementById("editCreatorAge");
    if (editAgeEl) editAgeEl.value = creator.creator_age || creator.age || "";
    const editLocEl = document.getElementById("editCreatorLocation");
    if (editLocEl) editLocEl.value = creator.creator_location || creator.location || "";
    const editTagsEl = document.getElementById("editCreatorTags");
    if (editTagsEl) {
        editTagsEl.value = Array.isArray(creator.tags)
            ? creator.tags.join(", ")
            : (creator.tags || "");
    }

    const safePhoto = safeImageUrl(creator.profile_image);
    const fallbackPhoto = makeInitialsDataUri(creator.name);
    if (editExistingProfileImage) editExistingProfileImage.value = creator.profile_image || "";
    if (editImagePreview) {
        editImagePreview.src = safePhoto || fallbackPhoto;
        editImagePreview.onerror = () => {
            editImagePreview.onerror = null;
            editImagePreview.src = fallbackPhoto;
        };
    }
    if (editProfileImage) editProfileImage.value = "";

    if (editPhotoStatusTitle) editPhotoStatusTitle.textContent = "Current Photo Preserved";
    if (editPhotoStatusSub) editPhotoStatusSub.textContent = "Existing photo stays saved unless replaced.";
    if (revertPhotoBtn) revertPhotoBtn.hidden = true;

    if (editCreatorModal) editCreatorModal.classList.add("active");
};

if (editProfileImage) {
    editProfileImage.addEventListener("change", function () {
        if (this.files && this.files[0]) {
            const file = this.files[0];
            if (editImagePreview) editImagePreview.src = URL.createObjectURL(file);
            if (editPhotoStatusTitle) editPhotoStatusTitle.textContent = "New Photo Selected";
            if (editPhotoStatusSub) editPhotoStatusSub.textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
            if (revertPhotoBtn) revertPhotoBtn.hidden = false;
        }
    });
}

if (revertPhotoBtn) {
    revertPhotoBtn.addEventListener("click", function () {
        const creatorId = document.getElementById("editCreatorId").value;
        const creator = allCreators.find((c) => String(c.id) === String(creatorId));
        const originalPhoto = safeImageUrl((creator && creator.profile_image) || (editExistingProfileImage && editExistingProfileImage.value));
        const fallbackPhoto = makeInitialsDataUri(creator && creator.name);

        if (editProfileImage) editProfileImage.value = "";
        if (editImagePreview) editImagePreview.src = originalPhoto || fallbackPhoto;
        if (editPhotoStatusTitle) editPhotoStatusTitle.textContent = "Current Photo Preserved";
        if (editPhotoStatusSub) editPhotoStatusSub.textContent = "Existing photo stays saved unless replaced.";
        revertPhotoBtn.hidden = true;
    });
}

// ===============================
// EDIT CREATOR SUBMIT
// ===============================
if (editCreatorForm) {
    editCreatorForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const submitBtn = editCreatorForm.querySelector("button[type='submit']");
        const originalBtnText = submitBtn ? submitBtn.textContent : "Update Creator";
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Saving changes...";
        }

        const id = document.getElementById("editCreatorId").value;
        const name = document.getElementById("editCreatorName").value.trim();
        const category = document.getElementById("editCreatorCategory").value.trim();
        const bio = document.getElementById("editCreatorBio").value.trim();
        const priceEl = document.getElementById("editCreatorPrice");
        const price = Number(priceEl && priceEl.value ? priceEl.value : 49) || 49;
        const ageEl = document.getElementById("editCreatorAge");
        const locEl = document.getElementById("editCreatorLocation");
        const tagsEl = document.getElementById("editCreatorTags");
        const creator_age = ageEl ? ageEl.value.trim() : "";
        const creator_location = locEl ? locEl.value.trim() : "";
        const tags_raw = tagsEl ? tagsEl.value.trim() : "";
        const tagsList = tags_raw ? tags_raw.split(",").map((t) => t.trim()).filter(Boolean) : [];

        const creator = allCreators.find((c) => String(c.id) === String(id));
        const existingImage = (editExistingProfileImage && editExistingProfileImage.value) || (creator && creator.profile_image) || "";

        try {
            let finalProfileImage = existingImage;

            if (editProfileImage && editProfileImage.files.length > 0) {
                if (submitBtn) submitBtn.textContent = "Uploading photo...";
                const imageFormData = new FormData();
                imageFormData.append("profile_image", editProfileImage.files[0]);

                let imgUploaded = false;
                try {
                    const imageResponse = await fetch("/api/upload-creator-image", {
                        method: "POST",
                        body: imageFormData
                    });
                    if (imageResponse.ok) {
                        const imageResult = await imageResponse.json();
                        if (imageResult && imageResult.success && imageResult.image_url) {
                            finalProfileImage = imageResult.image_url;
                            imgUploaded = true;
                        }
                    }
                } catch (_) {}

                if (!imgUploaded) {
                    const remoteImgRes = await fetch(`${API_URL}/api/upload-creator-image`, {
                        method: "POST",
                        body: imageFormData
                    });
                    const remoteResult = await remoteImgRes.json();
                    if (!remoteImgRes.ok || !remoteResult.success) {
                        throw new Error(remoteResult.message || "Image upload failed");
                    }
                    finalProfileImage = remoteResult.image_url;
                }
            }

            if (submitBtn) submitBtn.textContent = "Updating creator...";

            const updatedCreatorData = {
                id,
                name,
                category,
                bio,
                price,
                creator_age,
                creator_location,
                tags: tagsList
            };

            if (finalProfileImage) {
                updatedCreatorData.profile_image = finalProfileImage;
            }

            let result = null;
            try {
                const response = await fetch(`/api/creators/${id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(updatedCreatorData)
                });
                if (response.ok) {
                    result = await response.json();
                } else {
                    const errData = await response.json().catch(() => ({}));
                    if (response.status === 400 || response.status === 404) {
                        throw new Error(errData.message || `Server returned ${response.status}`);
                    }
                }
            } catch (localErr) {
                console.warn("[Admin Edit] Relative update warning:", localErr.message);
            }

            if (!result || !result.success) {
                const remoteResponse = await fetch(`${API_URL}/api/creators/${id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(updatedCreatorData)
                });
                const remoteData = await remoteResponse.json();
                if (!remoteResponse.ok || !remoteData.success) {
                    throw new Error(remoteData.message || `Update failed (${remoteResponse.status})`);
                }
                result = remoteData;
            }

            const idx = allCreators.findIndex((c) => String(c.id) === String(id));
            if (idx !== -1) {
                allCreators[idx] = {
                    ...allCreators[idx],
                    ...updatedCreatorData,
                    ...(result.creator || {}),
                    profile_image: finalProfileImage || allCreators[idx].profile_image
                };
            }

            try {
                localStorage.setItem("fc_cached_creators", JSON.stringify(allCreators));
            } catch (_) {}

            editCreatorModal.classList.remove("active");
            filterAndDisplayCreators();
            showToast(`Updated "${name}"`);
            loadCreators();
        } catch (error) {
            console.error("[Admin Edit] Update creator error:", error);
            showToast(error.message || "Unable to update creator.", true);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = originalBtnText;
            }
        }
    });
}

// ===============================
// ADD CREATOR SUBMIT
// ===============================
if (creatorForm) {
    creatorForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const submitBtn = creatorForm.querySelector("button[type='submit']");
        const originalText = submitBtn ? submitBtn.textContent : "Save Creator";
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Saving...";
        }

        const name = document.getElementById("creatorName").value.trim();
        const category = document.getElementById("creatorCategory").value.trim();
        const bio = document.getElementById("creatorBio").value.trim();
        const ageEl = document.getElementById("creatorAge");
        const locEl = document.getElementById("creatorLocation");
        const tagsEl = document.getElementById("creatorTags");
        const creator_age = ageEl ? ageEl.value.trim() : "";
        const creator_location = locEl ? locEl.value.trim() : "";
        const tags_raw = tagsEl ? tagsEl.value.trim() : "";
        const tagsList = tags_raw ? tags_raw.split(",").map((t) => t.trim()).filter(Boolean) : [];
        const imageInput = document.getElementById("creatorImage");

        try {
            let uploadedImageUrl = "";

            if (imageInput && imageInput.files.length > 0) {
                if (submitBtn) submitBtn.textContent = "Uploading image...";
                const imageFormData = new FormData();
                imageFormData.append("profile_image", imageInput.files[0]);

                let imgRes = await fetch("/api/upload-creator-image", {
                    method: "POST",
                    body: imageFormData
                });
                if (!imgRes.ok) {
                    imgRes = await fetch(`${API_URL}/api/upload-creator-image`, {
                        method: "POST",
                        body: imageFormData
                    });
                }

                const imgData = await imgRes.json();
                if (imgRes.ok && imgData.success && imgData.image_url) {
                    uploadedImageUrl = imgData.image_url;
                }
            }

            const payload = {
                name,
                category,
                bio,
                price: 49,
                creator_age,
                creator_location,
                tags: tagsList,
                profile_image: uploadedImageUrl
            };

            let res = await fetch("/api/creators", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            if (!res.ok) {
                res = await fetch(`${API_URL}/api/creators`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });
            }

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || "Failed to add creator");
            }

            if (data.creator) {
                allCreators.unshift(data.creator);
                try {
                    localStorage.setItem("fc_cached_creators", JSON.stringify(allCreators));
                } catch (_) {}
                filterAndDisplayCreators();
            }

            creatorForm.reset();
            creatorModal.classList.remove("active");
            showToast(`Added "${name}"`);
            loadCreators();
        } catch (err) {
            console.error("Add creator error:", err);
            showToast(err.message || "Failed to add creator.", true);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = originalText;
            }
        }
    });
}

// ===============================
// INLINE DELETE CREATOR CONFIRMATION
// ===============================
function closeDeleteModal() {
    pendingDeleteId = null;
    if (deleteConfirmModal) deleteConfirmModal.classList.remove("active");
}

if (closeDeleteConfirmBtn) closeDeleteConfirmBtn.onclick = closeDeleteModal;
if (abortDeleteBtn) abortDeleteBtn.onclick = closeDeleteModal;
if (deleteConfirmModal) {
    deleteConfirmModal.addEventListener("click", (e) => {
        if (e.target === deleteConfirmModal) closeDeleteModal();
    });
}

window.deleteCreator = function (id) {
    const creator = allCreators.find((c) => String(c.id) === String(id));
    const creatorName = creator ? creator.name : "this creator";
    pendingDeleteId = id;
    if (deleteConfirmBody) {
        deleteConfirmBody.textContent = `Remove "${creatorName}" from the Takora creator directory?`;
    }
    if (deleteConfirmModal) {
        deleteConfirmModal.classList.add("active");
    }
};

if (confirmDeleteBtn) {
    confirmDeleteBtn.addEventListener("click", async () => {
        if (!pendingDeleteId) return;
        const targetId = pendingDeleteId;
        const creator = allCreators.find((c) => String(c.id) === String(targetId));
        const creatorName = creator ? creator.name : "Creator";
        confirmDeleteBtn.disabled = true;
        confirmDeleteBtn.textContent = "Removing...";

        try {
            let res = await fetch(`/api/creators/${targetId}`, { method: "DELETE" });
            if (!res.ok) {
                res = await fetch(`${API_URL}/api/creators/${targetId}`, { method: "DELETE" });
            }

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || "Unable to remove creator");
            }

            allCreators = allCreators.filter((c) => String(c.id) !== String(targetId));
            try {
                localStorage.setItem("fc_cached_creators", JSON.stringify(allCreators));
            } catch (_) {}
            filterAndDisplayCreators();
            closeDeleteModal();
            showToast(`Removed "${creatorName}"`);
        } catch (err) {
            console.error("Delete error:", err);
            showToast(err.message || "Unable to remove creator.", true);
        } finally {
            confirmDeleteBtn.disabled = false;
            confirmDeleteBtn.textContent = "Remove";
        }
    });
}

// ===============================
// LOAD & RENDER CREATORS
// ===============================

async function loadCreators() {
    try {
        const cached = localStorage.getItem("fc_cached_creators");
        if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
                allCreators = parsed;
                filterAndDisplayCreators();
            }
        }
    } catch (_) {}

    try {
        let fetched = [];
        let success = false;

        try {
            const localController = new AbortController();
            const localTimeout = setTimeout(() => localController.abort(), 4000);
            const res = await fetch("/api/creators", { signal: localController.signal });
            clearTimeout(localTimeout);
            if (res.ok) {
                const data = await res.json();
                if (data && data.success && Array.isArray(data.creators) && data.creators.length > 0) {
                    fetched = data.creators;
                    success = true;
                }
            }
        } catch (_) {}

        if (!success) {
            try {
                const remoteController = new AbortController();
                const remoteTimeout = setTimeout(() => remoteController.abort(), 5000);
                const res = await fetch(`${API_URL}/api/creators`, { signal: remoteController.signal });
                clearTimeout(remoteTimeout);
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.success && Array.isArray(data.creators) && data.creators.length > 0) {
                        fetched = data.creators;
                        success = true;
                    }
                }
            } catch (_) {}
        }

        if (success && fetched.length > 0) {
            allCreators = fetched;
            try {
                localStorage.setItem("fc_cached_creators", JSON.stringify(fetched));
            } catch (_) {}
            filterAndDisplayCreators();
        } else if (allCreators.length === 0) {
            renderCreatorEmptyState("No creator records loaded", "Check connection and try again.", true);
        }
    } catch (err) {
        console.warn("Issue loading creators:", err);
    }
}

function renderCreatorEmptyState(title, sub, showRetry = false) {
    const retryBtn = showRetry
        ? `<button type="button" class="touch-action-btn" onclick="loadCreators()">Retry</button>`
        : `<button type="button" class="primary-cta-btn" onclick="document.getElementById('addCreatorButton').click()">Add First Creator</button>`;

    const emptyMarkup = `
        <div class="empty-state-box">
            <h4>${escapeHTML(title)}</h4>
            <p>${escapeHTML(sub)}</p>
            ${retryBtn}
        </div>
    `;

    if (creatorMobileCards) creatorMobileCards.innerHTML = emptyMarkup;
    if (creatorListTableBody) {
        creatorListTableBody.innerHTML = `<tr><td colspan="4">${emptyMarkup}</td></tr>`;
    }
}

function buildAvatarHtml(creator) {
    const safeUrl = safeImageUrl(creator.profile_image);
    const initials = escapeHTML(getCreatorInitials(creator.name));
    if (safeUrl) {
        return `<img src="${escapeHTML(safeUrl)}" alt="${escapeHTML(creator.name || "Creator")}" class="creator-avatar" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${makeInitialsDataUri(creator.name)}';">`;
    }
    return `<span class="creator-avatar-fallback" aria-hidden="true">${initials}</span>`;
}

function filterAndDisplayCreators() {
    let filtered = allCreators;
    if (currentCreatorFilter) {
        const query = currentCreatorFilter.toLowerCase();
        filtered = allCreators.filter((c) => {
            const nameMatch = (c.name || "").toLowerCase().includes(query);
            const catMatch = (c.category || "").toLowerCase().includes(query);
            const bioMatch = (c.bio || "").toLowerCase().includes(query);
            const locMatch = (c.creator_location || c.location || "").toLowerCase().includes(query);
            return nameMatch || catMatch || bioMatch || locMatch;
        });
    }

    if (creatorCount) {
        creatorCount.textContent = `${filtered.length} creator${filtered.length === 1 ? "" : "s"}`;
    }
    if (statCreatorsCount) {
        statCreatorsCount.textContent = Number(allCreators.length).toLocaleString("en-IN");
    }

    if (filtered.length === 0) {
        renderCreatorEmptyState(
            currentCreatorFilter ? "No matching creators" : "No creators listed yet",
            currentCreatorFilter ? "Try a different name, location, or category." : "Add your first creator profile to display on Takora.",
            false
        );
        return;
    }

    // 1. Mobile Touch Cards
    if (creatorMobileCards) {
        creatorMobileCards.innerHTML = filtered
            .map((creator) => {
                const name = creator.name || "Unnamed Creator";
                const category = creator.category || "Creator";
                const bio = creator.bio || "No bio added.";
                const ageVal = creator.creator_age || creator.age;
                const locVal = creator.creator_location || creator.location;
                const metaParts = [category];
                if (ageVal) metaParts.push(`${ageVal} yrs`);
                if (locVal) metaParts.push(locVal);

                return `
                    <article class="mobile-item-card" data-id="${escapeHTML(creator.id)}">
                        <div class="mobile-creator-top">
                            ${buildAvatarHtml(creator)}
                            <div class="mobile-creator-info">
                                <div class="creator-name">${escapeHTML(name)}</div>
                                <div class="creator-meta-line">${escapeHTML(metaParts.join(" · "))}</div>
                            </div>
                        </div>
                        <p class="creator-bio-line">${escapeHTML(bio)}</p>
                        <div class="mobile-action-grid">
                            <button type="button" class="touch-action-btn" onclick="openEditModal('${escapeHTML(creator.id)}')">Edit</button>
                            <a href="friend_profile.html?id=${encodeURIComponent(creator.id)}" class="touch-action-btn" target="_blank" rel="noopener">View</a>
                            <button type="button" class="touch-action-btn danger" onclick="deleteCreator('${escapeHTML(creator.id)}')">Remove</button>
                        </div>
                    </article>
                `;
            })
            .join("");
    }

    // 2. Desktop Data Table
    if (creatorListTableBody) {
        creatorListTableBody.innerHTML = filtered
            .map((creator) => {
                const name = creator.name || "Unnamed Creator";
                const category = creator.category || "Creator";
                const bio = creator.bio || "No bio added.";
                const ageVal = creator.creator_age || creator.age;
                const locVal = creator.creator_location || creator.location;
                const subParts = [];
                if (ageVal) subParts.push(`${ageVal} yrs`);
                if (locVal) subParts.push(locVal);
                const subLine = subParts.length > 0 ? subParts.join(" · ") : `ID ${String(creator.id).slice(0, 8)}`;

                const tagsList = Array.isArray(creator.tags)
                    ? creator.tags
                    : (typeof creator.tags === "string" ? creator.tags.split(",") : []);
                const tagSummary = tagsList.map((t) => String(t).trim()).filter(Boolean).slice(0, 3).join(" · ");

                return `
                    <tr data-id="${escapeHTML(creator.id)}">
                        <td>
                            <div class="table-creator-cell">
                                ${buildAvatarHtml(creator)}
                                <div>
                                    <div class="creator-name">${escapeHTML(name)}</div>
                                    <div class="creator-meta-line">${escapeHTML(subLine)}</div>
                                </div>
                            </div>
                        </td>
                        <td>
                            <div class="creator-name" style="font-size: 13.5px; font-weight: 600;">${escapeHTML(category)}</div>
                            ${tagSummary ? `<div class="creator-meta-line">${escapeHTML(tagSummary)}</div>` : ""}
                        </td>
                        <td class="table-bio-cell" title="${escapeHTML(bio)}">${escapeHTML(bio)}</td>
                        <td>
                            <div class="table-actions-cell">
                                <button type="button" class="table-btn" onclick="openEditModal('${escapeHTML(creator.id)}')">Edit</button>
                                <a href="friend_profile.html?id=${encodeURIComponent(creator.id)}" class="table-btn" target="_blank" rel="noopener">View</a>
                                <button type="button" class="table-btn danger" onclick="deleteCreator('${escapeHTML(creator.id)}')">Remove</button>
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join("");
    }
}

// ===============================
// SEARCH FILTERING
// ===============================

if (adminSearchInput) {
    adminSearchInput.addEventListener("input", (e) => {
        currentCreatorFilter = e.target.value.trim();
        filterAndDisplayCreators();
    });
}

if (txSearchInput) {
    txSearchInput.addEventListener("input", (e) => {
        currentTxFilter = e.target.value.trim();
        renderSubscriptionTransactions(allTransactions);
    });
}

// ===============================
// REVENUE BAR CHART (TAP + HOVER FRIENDLY)
// ===============================

function renderRevenueBarChart(timeline) {
    if (!revenueBarChartContainer) return;

    if (!timeline || timeline.length === 0) {
        revenueBarChartContainer.innerHTML = `<div class="empty-inline">No subscription revenue recorded for this period.</div>`;
        if (chartSelectedReadout) chartSelectedReadout.textContent = "";
        return;
    }

    const width = 520;
    const height = 190;
    const padTop = 14;
    const padBottom = 26;
    const padLeft = 36;
    const padRight = 10;

    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;

    const values = timeline.map((t) => t.revenue || t.pageViews || t.activeUsers || 0);
    const maxVal = Math.max(...values, 50);

    const barCount = timeline.length;
    const gap = Math.max(5, Math.min(14, (chartW / barCount) * 0.25));
    const barWidth = Math.max(10, (chartW - gap * (barCount - 1)) / barCount);

    let barsSvg = "";
    let labelsSvg = "";

    const gridLinesSvg = [0.25, 0.5, 0.75, 1.0]
        .map((frac) => {
            const y = padTop + chartH - chartH * frac;
            const gridVal = Math.round(maxVal * frac);
            return `
                <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#E2E8F0" stroke-width="1" stroke-dasharray="3,3" />
                <text x="${padLeft - 6}" y="${y + 3.5}" text-anchor="end" font-size="9.5" fill="#64748B" font-weight="600">${gridVal >= 1000 ? (gridVal / 1000).toFixed(1) + "k" : gridVal}</text>
            `;
        })
        .join("");

    timeline.forEach((item, idx) => {
        const val = item.revenue !== undefined ? item.revenue : (item.pageViews || 0);
        const barH = Math.max(6, (val / maxVal) * chartH);
        const x = padLeft + idx * (barWidth + gap);
        const y = padTop + chartH - barH;

        const dateLabel = item.label || item.date || "";
        const shortLabel = dateLabel.includes(" ") ? dateLabel.split(" ")[1] || dateLabel : dateLabel.slice(-2);

        barsSvg += `
            <g class="chart-bar-group" data-label="${escapeHTML(dateLabel)}" data-val="${val}" data-revenue="${item.revenue || 0}" style="cursor: pointer;">
                <rect x="${x - gap / 2}" y="${padTop}" width="${barWidth + gap}" height="${chartH}" rx="6" fill="transparent" />
                <rect
                    x="${x}"
                    y="${y}"
                    width="${barWidth}"
                    height="${barH}"
                    rx="5"
                    fill="#2563EB"
                    class="chart-bar"
                />
            </g>
        `;

        if (barCount <= 10 || idx % 3 === 0 || idx === barCount - 1) {
            labelsSvg += `
                <text x="${x + barWidth / 2}" y="${height - 6}" text-anchor="middle" font-size="9.5" fill="#64748B" font-weight="600">
                    ${escapeHTML(shortLabel)}
                </text>
            `;
        }
    });

    revenueBarChartContainer.innerHTML = `
        <svg viewBox="0 0 ${width} ${height}" width="100%" height="100%">
            ${gridLinesSvg}
            <line x1="${padLeft}" y1="${padTop + chartH}" x2="${width - padRight}" y2="${padTop + chartH}" stroke="#CBD5E1" stroke-width="1.2" />
            ${barsSvg}
            ${labelsSvg}
        </svg>
    `;

    const lastItem = timeline[timeline.length - 1];
    if (chartSelectedReadout && lastItem) {
        const lastRev = Number(lastItem.revenue || 0);
        chartSelectedReadout.textContent = `${lastItem.label || lastItem.date || "Latest"} · ${formatINR(lastRev)}`;
    }

    revenueBarChartContainer.querySelectorAll(".chart-bar-group").forEach((group) => {
        const activateBar = () => {
            revenueBarChartContainer.querySelectorAll(".chart-bar").forEach((b) => {
                b.setAttribute("fill", "#93C5FD");
            });
            const rect = group.querySelector(".chart-bar");
            if (rect) rect.setAttribute("fill", "#1D4ED8");

            const label = group.getAttribute("data-label") || "";
            const rev = Number(group.getAttribute("data-revenue") || 0);
            const val = Number(group.getAttribute("data-val") || 0);
            if (chartSelectedReadout) {
                chartSelectedReadout.textContent = rev > 0 ? `${label} · ${formatINR(rev)}` : `${label} · ${val} visits`;
            }
        };

        group.addEventListener("click", activateBar);
        group.addEventListener("mouseenter", activateBar);
    });
}

// ===============================
// SUBSCRIPTION TRANSACTIONS (MOBILE CARDS + DESKTOP TABLE)
// ===============================

function getTxStateInfo(status) {
    const s = String(status || "pending").toLowerCase();
    if (s === "captured" || s === "verified" || s === "authorized") {
        return { label: status || "Verified", cls: "state-ok" };
    }
    if (s === "failed") {
        return { label: status || "Failed", cls: "state-failed" };
    }
    return { label: status || "Pending", cls: "state-pending" };
}

function renderOverviewRecentTx(transactions) {
    if (!overviewRecentTxList) return;
    const recent = (Array.isArray(transactions) ? transactions : []).slice(0, 4);
    if (recent.length === 0) {
        overviewRecentTxList.innerHTML = `<div class="empty-inline">No subscription payments recorded yet.</div>`;
        return;
    }

    overviewRecentTxList.innerHTML = recent
        .map((tx) => {
            const state = getTxStateInfo(tx.status);
            const planLabel = String(tx.plan_code || "basic").toUpperCase();
            return `
                <div class="compact-tx-row">
                    <div class="compact-tx-left">
                        <div class="compact-tx-email">${escapeHTML(tx.user_email || "Member")}</div>
                        <div class="compact-tx-meta">${escapeHTML(planLabel)} · ${escapeHTML(formatDateTime(tx.paid_at))}</div>
                    </div>
                    <div class="compact-tx-right">
                        <div class="compact-tx-amt">${formatINR(tx.amount_inr || 0)}</div>
                        <div class="compact-tx-state ${state.cls}">${escapeHTML(state.label)}</div>
                    </div>
                </div>
            `;
        })
        .join("");
}

function renderSubscriptionTransactions(transactions) {
    let list = Array.isArray(transactions) ? transactions : [];
    if (currentTxFilter) {
        const q = currentTxFilter.toLowerCase();
        list = list.filter((tx) => {
            const email = String(tx.user_email || "").toLowerCase();
            const plan = String(tx.plan_code || "").toLowerCase();
            const payId = String(tx.razorpay_payment_id || "").toLowerCase();
            return email.includes(q) || plan.includes(q) || payId.includes(q);
        });
    }

    if (txCountLabel) {
        txCountLabel.textContent = `${list.length} transaction${list.length === 1 ? "" : "s"}`;
    }

    if (list.length === 0) {
        const msg = currentTxFilter
            ? "No matching transactions found."
            : "No subscription transactions recorded yet.";
        if (subTransactionsMobileList) {
            subTransactionsMobileList.innerHTML = `<div class="empty-inline">${escapeHTML(msg)}</div>`;
        }
        if (subTransactionsTableBody) {
            subTransactionsTableBody.innerHTML = `<tr><td colspan="7"><div class="empty-inline">${escapeHTML(msg)}</div></td></tr>`;
        }
        return;
    }

    if (subTransactionsMobileList) {
        subTransactionsMobileList.innerHTML = list
            .map((tx) => {
                const state = getTxStateInfo(tx.status);
                const planLabel = String(tx.plan_code || "basic").toUpperCase();
                return `
                    <article class="mobile-item-card">
                        <div class="mobile-tx-top">
                            <div class="compact-tx-left">
                                <div class="creator-name" style="font-size: 14px;">${escapeHTML(tx.user_email || "Member")}</div>
                                <div class="creator-meta-line">${escapeHTML(planLabel)} · ${escapeHTML(tx.method || "autopay")} · ${escapeHTML(formatDateTime(tx.paid_at))}</div>
                            </div>
                            <div class="compact-tx-right">
                                <div class="compact-tx-amt">${formatINR(tx.amount_inr || 0)}</div>
                                <div class="compact-tx-state ${state.cls}">${escapeHTML(state.label)}</div>
                            </div>
                        </div>
                        <div class="mobile-tx-id">${escapeHTML(tx.razorpay_payment_id || "—")}</div>
                    </article>
                `;
            })
            .join("");
    }

    if (subTransactionsTableBody) {
        subTransactionsTableBody.innerHTML = list
            .map((tx) => {
                const state = getTxStateInfo(tx.status);
                const planLabel = String(tx.plan_code || "basic").toUpperCase();
                return `
                    <tr>
                        <td><strong>${escapeHTML(tx.user_email || "Member")}</strong></td>
                        <td>${escapeHTML(planLabel)}</td>
                        <td class="align-right"><strong>${formatINR(tx.amount_inr || 0)}</strong></td>
                        <td>${escapeHTML(tx.method || "autopay")}</td>
                        <td><span class="compact-tx-state ${state.cls}">${escapeHTML(state.label)}</span></td>
                        <td class="mono-cell">${escapeHTML(tx.razorpay_payment_id || "—")}</td>
                        <td class="align-right" style="color: var(--text-subtle);">${escapeHTML(formatDateTime(tx.paid_at))}</td>
                    </tr>
                `;
            })
            .join("");
    }
}

// ===============================
// ANALYTICS CONTROLLER
// ===============================

async function loadAnalytics(period = currentPeriod, isManual = false) {
    if (isRefreshing) return;
    isRefreshing = true;

    if (manualRefreshBtn) {
        manualRefreshBtn.style.opacity = "0.6";
    }

    try {
        let res = await fetch(`/api/analytics?period=${encodeURIComponent(period)}`);
        if (!res.ok) {
            res = await fetch(`${API_URL}/api/analytics?period=${encodeURIComponent(period)}`);
        }

        if (res && res.ok) {
            const data = await res.json();
            if (data && data.success) {
                updateOverviewDashboard(data, period);
                if (isManual) showToast("Live metrics updated");
            }
        }
    } catch (err) {
        console.warn("Analytics fetch error:", err);
    } finally {
        isRefreshing = false;
        if (manualRefreshBtn) {
            manualRefreshBtn.style.opacity = "1";
        }
    }
}

function updateOverviewDashboard(data, period) {
    const sub = data.subscriptions || {};
    const rev = data.revenue || {};
    const users = data.users || {};

    let periodLabel = "Last 7 Days";
    if (period === "today") periodLabel = "Today";
    else if (period === "30d") periodLabel = "This Month";
    else if (period === "lifetime") periodLabel = "Lifetime";

    if (statMrr) statMrr.textContent = formatINR(sub.mrr || 0);
    if (statActiveSubsTrend) statActiveSubsTrend.textContent = `${sub.activeSubscriptions || 0} active`;

    const periodRevAmt = period === "lifetime"
        ? (sub.totalSubscriptionRevenue ?? rev.lifetimeRevenue ?? 0)
        : period === "today"
            ? (sub.todaySubscriptionRevenue ?? rev.todayRevenue ?? 0)
            : (sub.periodSubscriptionRevenue ?? rev.periodRevenue ?? 0);

    if (statRevenue) statRevenue.textContent = formatINR(periodRevAmt);
    if (statRevenueTrend) statRevenueTrend.textContent = `${sub.successfulSubscriptionPayments || 0} settled`;

    if (statActiveSubs) statActiveSubs.textContent = Number(sub.activeSubscriptions || 0).toLocaleString("en-IN");
    if (statSubscribersTotal) statSubscribersTotal.textContent = `${sub.totalSubscribers || 0} total`;

    if (statRegisteredUsers) statRegisteredUsers.textContent = Number(users.registeredUsers || 0).toLocaleString("en-IN");
    if (statVisitorsCount) statVisitorsCount.textContent = Number(users.lifetimeUniqueVisitors || 0).toLocaleString("en-IN");

    if (statPaymentSuccessRate) {
        const rate = sub.paymentSuccessRate !== undefined ? sub.paymentSuccessRate : 100;
        statPaymentSuccessRate.textContent = `${rate}%`;
    }
    if (statFailedSummary) {
        statFailedSummary.textContent = `${sub.failedSubscriptionPayments || 0} failed · ${sub.cancelledSubscriptions || 0} cancelled`;
    }

    const counts = sub.planCounts || {};
    const basicN = Number(counts.basic || 0).toLocaleString("en-IN");
    const proN = Number(counts.pro || 0).toLocaleString("en-IN");
    const premN = Number(counts.premium || 0).toLocaleString("en-IN");

    if (overviewBasicCount) overviewBasicCount.textContent = basicN;
    if (overviewProCount) overviewProCount.textContent = proN;
    if (overviewPremiumCount) overviewPremiumCount.textContent = premN;

    if (subPlanBasicCount) subPlanBasicCount.textContent = basicN;
    if (subPlanProCount) subPlanProCount.textContent = proN;
    if (subPlanPremiumCount) subPlanPremiumCount.textContent = premN;
    if (subCancelledCount) subCancelledCount.textContent = Number(sub.cancelledSubscriptions || 0).toLocaleString("en-IN");
    if (subFailedCount) subFailedCount.textContent = Number(sub.failedSubscriptionPayments || 0).toLocaleString("en-IN");

    if (barChartSubtitle) barChartSubtitle.textContent = `${periodLabel} · Tap a bar for details`;
    if (data.timeline && Array.isArray(data.timeline)) {
        renderRevenueBarChart(data.timeline);
    }

    allTransactions = Array.isArray(sub.subscriptionTransactions) ? sub.subscriptionTransactions : [];
    renderOverviewRecentTx(allTransactions);
    renderSubscriptionTransactions(allTransactions);
}

if (periodButtons) {
    periodButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            periodButtons.forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            currentPeriod = btn.getAttribute("data-period") || "7d";
            loadAnalytics(currentPeriod, true);
        });
    });
}

if (manualRefreshBtn) {
    manualRefreshBtn.addEventListener("click", () => {
        loadCreators();
        loadAnalytics(currentPeriod, true);
    });
}

document.addEventListener("DOMContentLoaded", () => {
    updateHeaderDate();
    loadCreators();
    loadAnalytics(currentPeriod);

    setInterval(() => {
        loadAnalytics(currentPeriod, false);
    }, 30000);
});
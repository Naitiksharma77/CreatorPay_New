const FALLBACK_API_URL = "https://creatorpay-backend.onrender.com";
let resolvedApiBase = "";

const creatorList = document.getElementById("creatorList");
const creatorCount = document.getElementById("creatorCount");


// ===============================
// SAFE HELPERS & API RESOLUTION
// ===============================

async function apiFetch(path, options) {
    const canFallback = () =>
        resolvedApiBase === "" &&
        typeof window !== "undefined" &&
        window.location.origin !== FALLBACK_API_URL;

    let response;
    try {
        response = await fetch(`${resolvedApiBase}${path}`, options);
    } catch (networkError) {
        if (canFallback()) {
            resolvedApiBase = FALLBACK_API_URL;
            return fetch(`${resolvedApiBase}${path}`, options);
        }
        throw networkError;
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const isJson = contentType.includes("application/json");

    if (canFallback() && !isJson) {
        resolvedApiBase = FALLBACK_API_URL;
        return fetch(`${resolvedApiBase}${path}`, options);
    }

    return response;
}

function escapeHTML(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function sanitizeImageUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "default-avatar.svg";
    if (trimmed === "default-avatar.svg") {
        return trimmed;
    }
    if (trimmed.startsWith("/uploads/") || trimmed.startsWith("/avatars/")) {
        return `${resolvedApiBase}${trimmed}`;
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.toString();
        }
    } catch {
        return "default-avatar.svg";
    }
    return "default-avatar.svg";
}


// ===============================
// LOAD CREATORS
// ===============================

async function loadCreators() {
    try {
        const response = await apiFetch("/api/creators");
        const contentType = (response.headers.get("content-type") || "").toLowerCase();

        if (!contentType.includes("application/json")) {
            throw new Error("Unable to load profiles.");
        }

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                "Unable to load profiles."
            );
        }

        displayCreators(
            Array.isArray(result.creators)
                ? result.creators
                : []
        );

    } catch (error) {
        console.error(
            "Explore page error:",
            error
        );

        creatorCount.textContent = "Unable to load";

        creatorList.innerHTML = `
            <div class="empty-state">
                <h3>Unable to load mentors</h3>
                <p>Please try again later.</p>
            </div>
        `;
    }
}


// ===============================
// DISPLAY CREATOR CARDS
// ===============================

function displayCreators(creators) {
    const totalCreators = creators.length;

    creatorCount.textContent =
        `${totalCreators} ${
            totalCreators === 1
                ? "mentor"
                : "mentors"
        }`;

    if (totalCreators === 0) {
        creatorList.innerHTML = `
            <div class="empty-state">
                <h3>No mentors available yet</h3>
                <p>Please check again later.</p>
            </div>
        `;

        return;
    }

    creatorList.innerHTML = creators
        .map((creator) => {
            const image = sanitizeImageUrl(creator.profile_image);

            const name =
                creator.name ||
                "Creator";

            const category =
                creator.category ||
                "Knowledge Sharing";

            const bio =
                creator.bio ||
                "Explore this profile and learn from their experience.";

            const price = Number(
                creator.price || 0
            ).toLocaleString("en-IN");

            const profileLink =
                `friend_profile.html?id=${encodeURIComponent(
                    creator.id
                )}`;

            return `
                <article class="creator-card">

                    <img
                        src="${escapeHTML(image)}"
                        alt="${escapeHTML(name)}"
                        loading="lazy"
                    >

                    <h3>
                        ${escapeHTML(name)}
                    </h3>

                    <p class="creator-category">
                        ${escapeHTML(category)}
                    </p>

                    <p class="creator-bio">
                        ${escapeHTML(bio)}
                    </p>

                    <div class="creator-price">
                        ₹${price}
                    </div>

                    <div class="creator-actions">

                        <a
                            class="view-profile-button"
                            href="${profileLink}"
                        >
                            View Profile
                        </a>

                    </div>

                </article>
            `;
        })
        .join("");
}

creatorList.addEventListener("error", function (event) {
    const target = event.target;
    if (
        target &&
        target.tagName === "IMG" &&
        !target.dataset.fallbackApplied
    ) {
        target.dataset.fallbackApplied = "1";
        target.src = "default-avatar.svg";
    }
}, true);


// ===============================
// GOOGLE ANALYTICS - PROFILE CLICKS
// ===============================

creatorList.addEventListener("click", function (event) {
    const profileButton = event.target.closest(
        ".view-profile-button"
    );

    if (!profileButton) return;

    if (typeof window.gtag === "function") {
        let profileId = "unknown";
        try {
            profileId = new URL(
                profileButton.href,
                window.location.href
            ).searchParams.get("id") || "unknown";
        } catch {
            profileId = "unknown";
        }

        window.gtag("event", "view_profile_click", {
            profile_id: profileId,
            page_location: window.location.href
        });
    }
});


// ===============================
// START APP
// ===============================

loadCreators();
const FALLBACK_API_URL = "https://creatorpay-backend.onrender.com";
let resolvedApiBase = "";

const creatorPricingGrid =
    document.getElementById("creatorPricingGrid");

const creatorPricingStatus =
    document.getElementById("creatorPricingStatus");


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


async function loadCreatorPricing() {

    try {

        const response =
            await apiFetch("/api/creators");

        const contentType = (response.headers.get("content-type") || "").toLowerCase();
        if (!response.ok || !contentType.includes("application/json")) {
            throw new Error("Creators load नहीं हो पाए");
        }

        const result = await response.json();
        const creators = Array.isArray(result)
            ? result
            : (Array.isArray(result.creators) ? result.creators : []);

        creatorPricingGrid.innerHTML = "";

        if (!creators || creators.length === 0) {

            creatorPricingStatus.textContent =
                "अभी कोई mentor listed नहीं है।";

            return;
        }

        creatorPricingStatus.textContent =
            `${creators.length} mentor pricing options available.`;

        creators.forEach((creator) => {

            const card =
                document.createElement("div");

            card.className = "creator-price-card";

            const name =
                creator.name || "Unnamed Mentor";

            const category =
                creator.category || "Educational Guidance";

            const bio =
                creator.bio ||
                "Educational guidance session available.";

            const price =
                Number(creator.price || 0);

            const profileHref = creator.id
                ? `friend_profile.html?id=${encodeURIComponent(creator.id)}`
                : "explore.html";

            card.innerHTML = `

                <h3>
                    ${escapeHTML(name)}
                </h3>

                <div class="creator-category">
                    ${escapeHTML(category)}
                </div>

                <p class="creator-bio">
                    ${escapeHTML(bio)}
                </p>

                <div class="creator-amount">
                    ₹${price.toLocaleString("en-IN")}
                </div>

                <a
                    href="${profileHref}"
                    class="creator-view-button"
                >
                    View Mentor
                </a>

            `;

            creatorPricingGrid.appendChild(card);

        });

    } catch (error) {

        console.error(
            "Pricing loading error:",
            error
        );

        creatorPricingStatus.textContent =
            "Mentor pricing load नहीं हो सकी। Backend running है या नहीं, check करें.";

    }

}


function escapeHTML(value) {

    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");

}


loadCreatorPricing();
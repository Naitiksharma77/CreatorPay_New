const FALLBACK_API_URL = "https://creatorpay-backend.onrender.com";
let resolvedApiBase = "";

const profileContent = document.getElementById("profileContent");

const params = new URLSearchParams(window.location.search);
const creatorId = params.get("id");

let selectedCreator = null;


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

async function parseApiResponse(response) {
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("application/json")) {
        return await response.json();
    }
    const text = await response.text();
    return {
        success: false,
        message: text || `Request failed with status ${response.status}`
    };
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

function showPaymentFeedback(message) {
    const el = document.getElementById("paymentFeedback");
    if (!el) return;
    if (!message) {
        el.textContent = "";
        el.hidden = true;
        return;
    }
    el.textContent = message;
    el.hidden = false;
}


// ===============================
// LOAD CREATOR PROFILE
// ===============================

async function loadProfile() {
    if (!creatorId) {
        showError("Profile not found.");
        return;
    }

    try {
        const response = await apiFetch("/api/creators");
        const result = await parseApiResponse(response);

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Unable to load profile."
            );
        }

        const creators = Array.isArray(result.creators) ? result.creators : [];
        const creator = creators.find(
            (item) => String(item.id) === String(creatorId)
        );

        if (!creator) {
            showError("This profile does not exist.");
            return;
        }

        selectedCreator = creator;

        displayProfile(creator);

    } catch (error) {
        console.error("Profile loading error:", error);

        showError(
            "Unable to load this profile. Please try again."
        );
    }
}


// ===============================
// DISPLAY PROFILE
// ===============================

function displayProfile(creator) {
    const image = sanitizeImageUrl(creator.profile_image);

    const category =
        creator.category ||
        "Personal Guidance";

    const bio =
        creator.bio ||
        "Connect with this person for a personal conversation and guidance.";

    const price = Number(creator.price || 0).toLocaleString("en-IN");

    profileContent.innerHTML = `
        <div class="profile-card">

            <div class="profile-image-wrapper">
                <img
                    src="${escapeHTML(image)}"
                    alt="${escapeHTML(creator.name)}"
                    loading="lazy"
                >
            </div>

            <div class="profile-info">

                <p class="eyebrow">
                    PROFILE DETAILS
                </p>

                <h1>
                    ${escapeHTML(creator.name)}
                </h1>

                <p class="profile-category">
                    ${escapeHTML(category)}
                </p>

                <p class="profile-bio">
                    ${escapeHTML(bio)}
                </p>

                <div class="price-box">

                    <span class="price-label">
                        Personal conversation session
                    </span>

                    <span class="price">
                        ₹${price}
                    </span>

                </div>

                <button
                    class="pay-button"
                    id="payButton"
                    type="button"
                >
                    Pay via Razorpay
                </button>

                <div id="paymentFeedback" class="payment-feedback" hidden></div>

                <p class="secure-payment-text">
                    Secure payment powered by Razorpay
                </p>

            </div>

        </div>
    `;

    const imgEl = profileContent.querySelector(".profile-image-wrapper img");
    if (imgEl) {
        imgEl.addEventListener("error", () => {
            if (!imgEl.dataset.fallbackApplied) {
                imgEl.dataset.fallbackApplied = "1";
                imgEl.src = "default-avatar.svg";
            }
        });
    }

    document
        .getElementById("payButton")
        .addEventListener(
            "click",
            startRazorpayPayment
        );
}


// ===============================
// START RAZORPAY PAYMENT
// ===============================

async function startRazorpayPayment() {
    showPaymentFeedback("");

    if (!selectedCreator) {
        showPaymentFeedback("Profile information is not available.");
        return;
    }

    const amount = Number(selectedCreator.price);

    if (!Number.isFinite(amount) || amount <= 0) {
        showPaymentFeedback("Invalid creator price.");
        return;
    }

    const payButton = document.getElementById("payButton");

    payButton.disabled = true;
    payButton.textContent = "Please wait...";

    try {
        const response = await apiFetch(
            "/api/create-order",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    creatorId: selectedCreator.id
                })
            }
        );

        const result = await parseApiResponse(response);

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                "Unable to create Razorpay order."
            );
        }

        if (result.mock) {
            try {
                localStorage.setItem(
                    "creatorpay_payment",
                    JSON.stringify({
                        creatorName: selectedCreator.name,
                        amount: selectedCreator.price,
                        paymentId: result.order?.id || "mock_payment"
                    })
                );
            } catch {
                // Ignore storage failures
            }
            window.location.href = "payment_success.html";
            return;
        }

        if (typeof Razorpay === "undefined") {
            throw new Error(
                "Razorpay Checkout script is missing."
            );
        }

        const options = {
            key: result.keyId,

            amount: result.order.amount,

            currency: result.order.currency || "INR",

            name: "FriendConnect",

            description:
                `Personal session with ${selectedCreator.name}`,

            order_id: result.order.id,

            handler: async function (paymentResponse) {
                try {
                    const verifyRes = await apiFetch("/api/verify-payment", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            razorpay_order_id: paymentResponse.razorpay_order_id,
                            razorpay_payment_id: paymentResponse.razorpay_payment_id,
                            razorpay_signature: paymentResponse.razorpay_signature
                        })
                    });

                    const verifyResult = await parseApiResponse(verifyRes);

                    if (!verifyRes.ok || !verifyResult.success) {
                        throw new Error(
                            verifyResult.message || "Payment verification failed."
                        );
                    }

                    try {
                        localStorage.setItem(
                            "creatorpay_payment",
                            JSON.stringify({
                                creatorName: selectedCreator.name,
                                amount: selectedCreator.price,
                                paymentId: paymentResponse.razorpay_payment_id
                            })
                        );
                    } catch {
                        // Ignore storage failures
                    }

                    window.location.href = "payment_success.html";
                } catch (verifyError) {
                    console.error("Payment verification error:", verifyError);
                    showPaymentFeedback(
                        verifyError.message || "Unable to verify payment."
                    );
                    resetPayButton();
                }
            },

            notes: {
                creatorId: selectedCreator.id,

                creatorName: selectedCreator.name
            },

            theme: {
                color: "#2563eb"
            },

            modal: {
                ondismiss: function () {
                    resetPayButton();
                }
            }
        };

        const razorpayCheckout =
            new Razorpay(options);

        razorpayCheckout.on(
            "payment.failed",
            function (response) {
                console.error(
                    "Payment failed:",
                    response.error
                );

                showPaymentFeedback(
                    response.error?.description ||
                    "Payment failed. Please try again."
                );

                resetPayButton();
            }
        );

        razorpayCheckout.open();

    } catch (error) {
        console.error(
            "Razorpay error:",
            error
        );

        showPaymentFeedback(
            error.message ||
            "Unable to start payment."
        );

        resetPayButton();
    }
}


// ===============================
// RESET PAYMENT BUTTON
// ===============================

function resetPayButton() {
    const payButton =
        document.getElementById("payButton");

    if (!payButton) {
        return;
    }

    payButton.disabled = false;

    payButton.textContent =
        "Pay via Razorpay";
}


// ===============================
// SHOW ERROR
// ===============================

function showError(message) {
    profileContent.innerHTML = `
        <div class="error-state">

            <h2>
                Something went wrong
            </h2>

            <p>
                ${escapeHTML(message)}
            </p>

        </div>
    `;
}


// ===============================
// ESCAPE HTML
// ===============================

function escapeHTML(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}


// ===============================
// START APP
// ===============================

loadProfile();
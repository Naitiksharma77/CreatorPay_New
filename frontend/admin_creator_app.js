const API_URL = "";

let allCreators = [];
let adminToken = null;
let authMode = "login";
let pendingDeleteId = null;

const adminAuthGate = document.getElementById("adminAuthGate");
const authEyebrow = document.getElementById("authEyebrow");
const authHeading = document.getElementById("authHeading");
const authDescription = document.getElementById("authDescription");
const authErrorBanner = document.getElementById("authErrorBanner");
const adminAuthForm = document.getElementById("adminAuthForm");
const adminPasscodeInput = document.getElementById("adminPasscodeInput");
const adminAuthSubmit = document.getElementById("adminAuthSubmit");

const adminDashboardContent = document.getElementById("adminDashboardContent");
const adminLogoutButton = document.getElementById("adminLogoutButton");
const adminStatusBanner = document.getElementById("adminStatusBanner");

const editCreatorModal = document.getElementById("editCreatorModal");
const closeEditModalButton = document.getElementById("closeEditModalButton");
const editCreatorForm = document.getElementById("editCreatorForm");
const editModalError = document.getElementById("editModalError");
const editSubmitButton = document.getElementById("editSubmitButton");
const editCurrentPhotoRow = document.getElementById("editCurrentPhotoRow");
const editCurrentPhotoImg = document.getElementById("editCurrentPhotoImg");

const creatorModal = document.getElementById("creatorModal");
const addCreatorButton = document.getElementById("addCreatorButton");
const closeModalButton = document.getElementById("closeModalButton");
const creatorForm = document.getElementById("creatorForm");
const addModalError = document.getElementById("addModalError");
const addSubmitButton = document.getElementById("addSubmitButton");

const creatorList = document.getElementById("creatorList");
const creatorCount = document.getElementById("creatorCount");


// ===============================
// SAFE HELPERS
// ===============================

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
    if (!trimmed) return "";
    if (trimmed.startsWith("/uploads/") || trimmed.startsWith("/avatars/")) {
        return trimmed;
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.toString();
        }
    } catch {
        return "";
    }
    return "";
}

async function parseApiResponse(response) {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
        return await response.json();
    }
    const text = await response.text();
    return {
        success: false,
        message: text || `Request failed with status ${response.status}`
    };
}

function showBanner(element, message, type = "error") {
    if (!element) return;
    element.textContent = message;
    element.className =
        element.id === "adminStatusBanner"
            ? `admin-status-banner ${type}`
            : `modal-feedback ${type}`;
    element.hidden = false;
}

function clearBanner(element) {
    if (!element) return;
    element.textContent = "";
    element.hidden = true;
}

function getAuthHeaders(extra = {}) {
    const headers = { ...extra };
    if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
    }
    return headers;
}


// ===============================
// AUTHENTICATION FLOW
// ===============================

function renderAuthView(mode, errorMessage = "") {
    authMode = mode;
    adminAuthGate.hidden = false;
    adminDashboardContent.hidden = true;
    adminLogoutButton.hidden = true;
    clearBanner(adminStatusBanner);

    if (mode === "setup_required") {
        authEyebrow.textContent = "FIRST-TIME SETUP";
        authHeading.textContent = "Set Admin Passcode";
        authDescription.textContent =
            "Create an administrator passcode (at least 6 characters) to protect creator management.";
        adminAuthSubmit.textContent = "Save Passcode & Continue";
        adminPasscodeInput.setAttribute("autocomplete", "new-password");
    } else {
        authEyebrow.textContent = "ADMIN ACCESS";
        authHeading.textContent = "Admin Sign In";
        authDescription.textContent =
            "Enter your administrator passcode to add, edit, or delete creator profiles.";
        adminAuthSubmit.textContent = "Sign In";
        adminPasscodeInput.setAttribute("autocomplete", "current-password");
    }

    if (errorMessage) {
        showBanner(authErrorBanner, errorMessage, "error");
    } else {
        clearBanner(authErrorBanner);
    }
}

function renderDashboardView() {
    adminAuthGate.hidden = true;
    adminDashboardContent.hidden = false;
    adminLogoutButton.hidden = false;
    clearBanner(authErrorBanner);
    loadCreators();
}

async function checkAuthStatus() {
    try {
        const response = await fetch(`${API_URL}/api/admin/auth-status`, {
            headers: getAuthHeaders()
        });
        const result = await parseApiResponse(response);

        if (response.ok && result.success && result.authenticated) {
            renderDashboardView();
            return;
        }

        adminToken = null;
        renderAuthView(result.mode || "login");
    } catch (error) {
        console.error("Auth check failed:", error);
        renderAuthView("login", "Unable to reach the backend server.");
    }
}

function handleUnauthorized(message) {
    adminToken = null;
    creatorModal.classList.remove("active");
    editCreatorModal.classList.remove("active");
    renderAuthView(
        "login",
        message || "Unauthorized administrator. Please sign in again."
    );
}

adminAuthForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearBanner(authErrorBanner);

    const passcode = adminPasscodeInput.value.trim();
    if (!passcode) {
        showBanner(authErrorBanner, "Please enter a passcode.", "error");
        return;
    }

    const endpoint =
        authMode === "setup_required"
            ? "/api/admin/setup"
            : "/api/admin/login";

    adminAuthSubmit.disabled = true;

    try {
        const response = await fetch(`${API_URL}${endpoint}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ passcode })
        });

        const result = await parseApiResponse(response);

        if (!response.ok || !result.success || !result.token) {
            throw new Error(result.message || "Authentication failed.");
        }

        adminToken = result.token;
        adminPasscodeInput.value = "";
        renderDashboardView();
    } catch (error) {
        showBanner(
            authErrorBanner,
            error.message || "Authentication failed.",
            "error"
        );
    } finally {
        adminAuthSubmit.disabled = false;
    }
});

adminLogoutButton.addEventListener("click", async () => {
    try {
        await fetch(`${API_URL}/api/admin/logout`, {
            method: "POST",
            headers: getAuthHeaders()
        });
    } catch {
        // Ignore network errors on sign out
    }
    adminToken = null;
    renderAuthView("login");
});


// ===============================
// MODALS
// ===============================

addCreatorButton.addEventListener("click", () => {
    clearBanner(addModalError);
    creatorModal.classList.add("active");
});

closeModalButton.addEventListener("click", () => {
    creatorModal.classList.remove("active");
});

creatorModal.addEventListener("click", (event) => {
    if (event.target === creatorModal) {
        creatorModal.classList.remove("active");
    }
});

closeEditModalButton.addEventListener("click", () => {
    editCreatorModal.classList.remove("active");
});

editCreatorModal.addEventListener("click", (event) => {
    if (event.target === editCreatorModal) {
        editCreatorModal.classList.remove("active");
    }
});


// ===============================
// LOAD & DISPLAY CREATORS
// ===============================

async function loadCreators() {
    try {
        const response = await fetch(`${API_URL}/api/creators`);
        const result = await parseApiResponse(response);

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Unable to load creators.");
        }

        allCreators = Array.isArray(result.creators) ? result.creators : [];
        pendingDeleteId = null;
        displayCreators(allCreators);
    } catch (error) {
        console.error("Unable to load creators:", error);
        creatorList.innerHTML = `
            <div class="empty-state">
                <h3>Unable to load creators</h3>
                <p>${escapeHTML(error.message || "Please make sure the backend server is running.")}</p>
            </div>
        `;
    }
}

function displayCreators(creators) {
    creatorCount.textContent = `${creators.length} ${
        creators.length === 1 ? "creator" : "creators"
    }`;

    if (creators.length === 0) {
        creatorList.innerHTML = `
            <div class="empty-state">
                <h3>No creators yet</h3>
                <p>Add your first creator to get started.</p>
            </div>
        `;
        return;
    }

    creatorList.innerHTML = creators
        .map((creator) => {
            const safeImage = sanitizeImageUrl(creator.profile_image);
            const imageTag = safeImage
                ? `<img src="${escapeHTML(safeImage)}" class="creator-image" alt="${escapeHTML(creator.name)}">`
                : `<div class="creator-image" aria-hidden="true"></div>`;

            const isConfirming = String(pendingDeleteId) === String(creator.id);

            return `
                <div class="creator-item">
                    ${imageTag}

                    <div class="creator-details">
                        <h3>${escapeHTML(creator.name)}</h3>
                        <p>${escapeHTML(creator.category || "No category")}</p>
                    </div>

                    <div class="creator-price">
                        ₹${Number(creator.price || 0).toLocaleString("en-IN")}
                    </div>

                    <div class="creator-actions">
                        <button
                            class="creator-action"
                            type="button"
                            data-action="edit"
                            data-creator-id="${escapeHTML(creator.id)}"
                        >
                            Edit
                        </button>

                        <button
                            class="creator-action ${isConfirming ? "confirm-delete" : ""}"
                            type="button"
                            data-action="delete"
                            data-creator-id="${escapeHTML(creator.id)}"
                        >
                            ${isConfirming ? "Confirm Delete" : "Delete"}
                        </button>
                    </div>
                </div>
            `;
        })
        .join("");
}

creatorList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.creatorId;

    if (action === "edit") {
        editCreator(id);
    } else if (action === "delete") {
        if (String(pendingDeleteId) === String(id)) {
            deleteCreator(id);
        } else {
            pendingDeleteId = id;
            displayCreators(allCreators);
        }
    }
});


// ===============================
// OPEN EDIT MODAL
// ===============================

function editCreator(id) {
    clearBanner(editModalError);

    const creator = allCreators.find(
        (item) => String(item.id) === String(id)
    );

    if (!creator) {
        showBanner(adminStatusBanner, "Creator record not found.", "error");
        return;
    }

    document.getElementById("editCreatorId").value = creator.id;
    document.getElementById("editCreatorName").value = creator.name || "";
    document.getElementById("editCreatorCategory").value = creator.category || "";
    document.getElementById("editCreatorBio").value = creator.bio || "";
    document.getElementById("editCreatorPrice").value = creator.price ?? "";
    document.getElementById("editCreatorInstagram").value =
        creator.instagram_url || "";
    document.getElementById("editCreatorUpi").value = creator.upi_id || "";

    const safePhoto = sanitizeImageUrl(creator.profile_image);
    if (safePhoto) {
        editCurrentPhotoImg.src = safePhoto;
        editCurrentPhotoRow.hidden = false;
    } else {
        editCurrentPhotoImg.removeAttribute("src");
        editCurrentPhotoRow.hidden = true;
    }

    const editImageInput = document.getElementById("editProfileImage");
    if (editImageInput) {
        editImageInput.value = "";
    }

    editCreatorModal.classList.add("active");
}


// ===============================
// IMAGE UPLOAD HELPER
// ===============================

async function uploadProfileImage(file) {
    if (!file) {
        return null;
    }

    const allowedTypes = [
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/gif"
    ];

    if (!allowedTypes.includes(String(file.type || "").toLowerCase())) {
        throw new Error(
            "Image upload failed: please select a JPG, PNG, WEBP, or GIF image."
        );
    }

    if (file.size === 0) {
        throw new Error("Image upload failed: selected file is empty.");
    }

    if (file.size > 5 * 1024 * 1024) {
        throw new Error(
            "Image upload failed: file size must be 5MB or smaller."
        );
    }

    const imageFormData = new FormData();
    imageFormData.append("profile_image", file);

    const uploadResponse = await fetch(`${API_URL}/api/upload-creator-image`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: imageFormData
    });

    if (uploadResponse.status === 401) {
        const unauthorizedResult = await parseApiResponse(uploadResponse);
        handleUnauthorized(unauthorizedResult.message);
        throw new Error(
            unauthorizedResult.message || "Unauthorized administrator."
        );
    }

    const uploadResult = await parseApiResponse(uploadResponse);

    if (!uploadResponse.ok || !uploadResult.success || !uploadResult.image_url) {
        throw new Error(uploadResult.message || "Image upload failed.");
    }

    return uploadResult.image_url;
}


// ===============================
// ADD CREATOR
// ===============================

creatorForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearBanner(addModalError);
    clearBanner(adminStatusBanner);

    const name = document.getElementById("creatorName").value.trim();
    const category = document.getElementById("creatorCategory").value.trim();
    const bio = document.getElementById("creatorBio").value.trim();
    const price = document.getElementById("creatorPrice").value;
    const instagram_url = document
        .getElementById("creatorInstagram")
        .value.trim();
    const upi_id = document.getElementById("creatorUpi").value.trim();
    const imageFile = document.getElementById("creatorImage").files[0];

    addSubmitButton.disabled = true;
    addSubmitButton.textContent = "Saving...";

    try {
        let profileImageUrl = "";

        if (imageFile) {
            profileImageUrl = await uploadProfileImage(imageFile);
        }

        const response = await fetch(`${API_URL}/api/creators`, {
            method: "POST",
            headers: getAuthHeaders({
                "Content-Type": "application/json"
            }),
            body: JSON.stringify({
                name,
                category,
                bio,
                price,
                instagram_url,
                upi_id,
                profile_image: profileImageUrl
            })
        });

        if (response.status === 401) {
            const unauthorizedResult = await parseApiResponse(response);
            handleUnauthorized(unauthorizedResult.message);
            return;
        }

        const result = await parseApiResponse(response);

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Unable to add creator.");
        }

        creatorForm.reset();
        creatorModal.classList.remove("active");
        const addNotice =
            Array.isArray(result.warnings) && result.warnings.length > 0
                ? `Creator added. ${result.warnings.join(" ")}`
                : "Creator added successfully.";
        showBanner(adminStatusBanner, addNotice, "success");
        await loadCreators();
    } catch (error) {
        console.error("Add creator error:", error);
        showBanner(
            addModalError,
            error.message || "Unable to add creator.",
            "error"
        );
    } finally {
        addSubmitButton.disabled = false;
        addSubmitButton.textContent = "Save Creator";
    }
});


// ===============================
// UPDATE CREATOR
// ===============================

editCreatorForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearBanner(editModalError);
    clearBanner(adminStatusBanner);

    const id = document.getElementById("editCreatorId").value.trim();
    const name = document.getElementById("editCreatorName").value.trim();
    const category = document.getElementById("editCreatorCategory").value.trim();
    const bio = document.getElementById("editCreatorBio").value.trim();
    const price = document.getElementById("editCreatorPrice").value;
    const instagram_url = document
        .getElementById("editCreatorInstagram")
        .value.trim();
    const upi_id = document.getElementById("editCreatorUpi").value.trim();
    const editImageInput = document.getElementById("editProfileImage");

    if (!id) {
        showBanner(editModalError, "Invalid creator ID.", "error");
        return;
    }

    editSubmitButton.disabled = true;
    editSubmitButton.textContent = "Updating...";

    try {
        const updatedCreatorData = {
            name,
            category,
            bio,
            price,
            instagram_url,
            upi_id
        };

        // Upload a new photo only if one was selected; otherwise preserve existing photo
        if (editImageInput && editImageInput.files.length > 0) {
            const newImageUrl = await uploadProfileImage(editImageInput.files[0]);
            if (newImageUrl) {
                updatedCreatorData.profile_image = newImageUrl;
            }
        }

        const response = await fetch(
            `${API_URL}/api/creators/${encodeURIComponent(id)}`,
            {
                method: "PUT",
                headers: getAuthHeaders({
                    "Content-Type": "application/json"
                }),
                body: JSON.stringify(updatedCreatorData)
            }
        );

        if (response.status === 401) {
            const unauthorizedResult = await parseApiResponse(response);
            handleUnauthorized(unauthorizedResult.message);
            return;
        }

        const result = await parseApiResponse(response);

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Unable to update creator.");
        }

        editCreatorForm.reset();
        editCreatorModal.classList.remove("active");
        const updateNotice =
            Array.isArray(result.warnings) && result.warnings.length > 0
                ? `Creator updated. ${result.warnings.join(" ")}`
                : "Creator updated successfully.";
        showBanner(
            adminStatusBanner,
            updateNotice,
            "success"
        );
        await loadCreators();
    } catch (error) {
        console.error("Update creator error:", error);
        showBanner(
            editModalError,
            error.message || "Unable to update creator.",
            "error"
        );
    } finally {
        editSubmitButton.disabled = false;
        editSubmitButton.textContent = "Update Creator";
    }
});


// ===============================
// DELETE CREATOR
// ===============================

async function deleteCreator(id) {
    clearBanner(adminStatusBanner);

    try {
        const response = await fetch(
            `${API_URL}/api/creators/${encodeURIComponent(id)}`,
            {
                method: "DELETE",
                headers: getAuthHeaders()
            }
        );

        if (response.status === 401) {
            const unauthorizedResult = await parseApiResponse(response);
            handleUnauthorized(unauthorizedResult.message);
            return;
        }

        const result = await parseApiResponse(response);

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Unable to delete creator.");
        }

        showBanner(
            adminStatusBanner,
            "Creator deleted successfully.",
            "success"
        );
        await loadCreators();
    } catch (error) {
        console.error("Delete creator error:", error);
        showBanner(
            adminStatusBanner,
            error.message || "Unable to delete creator.",
            "error"
        );
    }
}


// Initialize admin page
checkAuthStatus();
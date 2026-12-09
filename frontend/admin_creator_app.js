const FALLBACK_API_URL = "https://creatorpay-backend.onrender.com";
let resolvedApiBase = "";

let allCreators = [];
let pendingDeleteId = null;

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
    if (!trimmed) return "";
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
        const response = await apiFetch("/api/creators");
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

creatorList.addEventListener("error", (event) => {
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

    const uploadResponse = await apiFetch("/api/upload-creator-image", {
        method: "POST",
        body: imageFormData
    });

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

        const response = await apiFetch("/api/creators", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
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

        const response = await apiFetch(
            `/api/creators/${encodeURIComponent(id)}`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(updatedCreatorData)
            }
        );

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
        const response = await apiFetch(
            `/api/creators/${encodeURIComponent(id)}`,
            {
                method: "DELETE"
            }
        );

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


// Load creators when page opens
loadCreators();
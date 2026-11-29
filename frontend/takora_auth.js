/**
 * Takora — Client Authentication, Subscription Entitlements & Call Session Module
 * Zero hardcoded secrets, cookie/in-memory auth, strict server-verified gating.
 */
(function () {
    "use strict";

    let authState = {
        loaded: false,
        authenticated: false,
        user: null,
        subscription: null,
        entitlements: { chat: false, voice: false, video: false },
        payments: [],
        plans: null
    };

    let memoryBearerToken = null;
    let pendingCallback = null;
    let activeStream = null;
    let callTimerInterval = null;

    function escapeHTML(val) {
        if (val === undefined || val === null) return "";
        return String(val)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function safeImageUrl(url) {
        if (typeof url === "string") {
            const trimmed = url.trim();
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

    function formatDate(iso) {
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

    const RENDER_BACKEND_URL = "https://creatorpay-backend.onrender.com";
    let resolvedApiBase = null;

    function detectInitialApiBase() {
        if (resolvedApiBase !== null) return resolvedApiBase;
        if (typeof window.TAKORA_API_BASE === "string" && window.TAKORA_API_BASE.trim()) {
            resolvedApiBase = window.TAKORA_API_BASE.trim().replace(/\/+$/, "");
            return resolvedApiBase;
        }
        const metaEl = document.querySelector('meta[name="takora-api-base"]');
        if (metaEl && metaEl.content && metaEl.content.trim()) {
            resolvedApiBase = metaEl.content.trim().replace(/\/+$/, "");
            return resolvedApiBase;
        }
        const host = (window.location && window.location.hostname || "").toLowerCase();
        if (
            host.endsWith(".vercel.app") ||
            host.endsWith(".netlify.app") ||
            host.endsWith(".pages.dev") ||
            host.endsWith(".github.io")
        ) {
            resolvedApiBase = RENDER_BACKEND_URL;
            return resolvedApiBase;
        }
        return "";
    }

    function resolveApiUrl(url, forceBase = null) {
        if (!url || typeof url !== "string") return url;
        if (url.startsWith("http://") || url.startsWith("https://")) return url;
        const path = url.startsWith("/") ? url : `/${url}`;
        const base = forceBase !== null ? forceBase : detectInitialApiBase();
        return base ? `${base}${path}` : path;
    }

    async function parseApiResponse(res) {
        let data = {};
        const rawText = await res.text();
        if (rawText) {
            try {
                data = JSON.parse(rawText);
            } catch (_) {
                if (!res.ok) {
                    data = {
                        success: false,
                        message: `Server returned HTTP ${res.status} (${res.statusText || "Error"}).`
                    };
                }
            }
        }
        return data;
    }

    async function apiFetch(url, options = {}) {
        const headers = { ...(options.headers || {}) };
        if (options.body && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }
        headers["X-Requested-With"] = "Takora-Web";
        if (memoryBearerToken && !headers["Authorization"]) {
            headers["Authorization"] = `Bearer ${memoryBearerToken}`;
        }

        const primaryBase = detectInitialApiBase();
        const primaryUrl = resolveApiUrl(url, primaryBase);
        let res = null;
        let primaryErr = null;

        try {
            res = await fetch(primaryUrl, {
                ...options,
                headers,
                credentials: "include"
            });
        } catch (err) {
            primaryErr = err;
        }

        const isRelativeApiCall = typeof url === "string" && url.startsWith("/api/");
        const shouldFallbackToRender =
            isRelativeApiCall &&
            primaryBase === "" &&
            (
                primaryErr ||
                !res ||
                res.status === 404 ||
                res.status === 405 ||
                (res.ok && !(res.headers.get("content-type") || "").includes("application/json"))
            );

        if (shouldFallbackToRender) {
            const fallbackUrl = resolveApiUrl(url, RENDER_BACKEND_URL);
            const fallbackRes = await fetch(fallbackUrl, {
                ...options,
                headers,
                credentials: "include"
            });
            resolvedApiBase = RENDER_BACKEND_URL;
            const fallbackData = await parseApiResponse(fallbackRes);
            return { res: fallbackRes, data: fallbackData };
        }

        if (primaryErr) {
            throw primaryErr;
        }

        const data = await parseApiResponse(res);
        return { res, data };
    }

    function injectStyles() {
        if (document.getElementById("takora-auth-styles")) return;
        const style = document.createElement("style");
        style.id = "takora-auth-styles";
        style.textContent = `
            .tk-modal-backdrop {
                position: fixed;
                inset: 0;
                z-index: 9500;
                background: rgba(0, 0, 0, 0.72);
                backdrop-filter: blur(10px);
                -webkit-backdrop-filter: blur(10px);
                display: none;
                align-items: center;
                justify-content: center;
                padding: 16px;
                font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
            }
            .tk-modal-backdrop.open {
                display: flex;
            }
            .tk-modal-card {
                width: 100%;
                max-width: 440px;
                max-height: 90vh;
                overflow-y: auto;
                background: #14171F;
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 22px;
                padding: 24px;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
                color: #F8FAFC;
                position: relative;
                animation: tkModalIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            }
            .tk-modal-card.wide {
                max-width: 520px;
            }
            @keyframes tkModalIn {
                from { opacity: 0; transform: translateY(10px) scale(0.98); }
                to { opacity: 1; transform: translateY(0) scale(1); }
            }
            .tk-modal-head {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 16px;
            }
            .tk-modal-title {
                font-family: "Outfit", "Plus Jakarta Sans", sans-serif;
                font-size: 20px;
                font-weight: 800;
                color: #F8FAFC;
                letter-spacing: -0.4px;
                line-height: 1.2;
            }
            .tk-modal-sub {
                font-size: 13px;
                color: #94A3B8;
                margin-top: 4px;
                line-height: 1.45;
            }
            .tk-close-btn {
                width: 40px;
                height: 40px;
                border-radius: 50%;
                background: #1C202B;
                border: 1px solid rgba(255, 255, 255, 0.12);
                color: #CBD5E1;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
            }
            .tk-close-btn:hover {
                background: rgba(0, 175, 240, 0.14);
                color: #00AFF0;
                border-color: rgba(0, 175, 240, 0.35);
            }
            .tk-free-notice {
                background: rgba(0, 175, 240, 0.12);
                border: 1px solid rgba(0, 175, 240, 0.28);
                border-radius: 12px;
                padding: 10px 14px;
                font-size: 12.5px;
                font-weight: 600;
                color: #E0F2FE;
                margin-bottom: 16px;
                display: flex;
                align-items: center;
                gap: 8px;
                line-height: 1.4;
            }
            .tk-tabs {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 6px;
                background: #0A0C10;
                padding: 4px;
                border-radius: 12px;
                margin-bottom: 18px;
            }
            .tk-tab-btn {
                height: 40px;
                border: none;
                background: transparent;
                border-radius: 9px;
                font-size: 13.5px;
                font-weight: 700;
                color: #94A3B8;
                cursor: pointer;
                transition: all 0.15s ease;
            }
            .tk-tab-btn.active {
                background: #1C202B;
                color: #F8FAFC;
            }
            .tk-field {
                margin-bottom: 14px;
            }
            .tk-field label {
                display: block;
                font-size: 12.5px;
                font-weight: 700;
                color: #CBD5E1;
                margin-bottom: 6px;
            }
            .tk-field input {
                width: 100%;
                min-height: 44px;
                padding: 10px 14px;
                border-radius: 12px;
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: #0A0C10;
                color: #F8FAFC;
                font-size: 14px;
                outline: none;
                transition: border-color 0.15s ease, box-shadow 0.15s ease;
            }
            .tk-field input:focus {
                border-color: #00AFF0;
                box-shadow: 0 0 0 3px rgba(0, 175, 240, 0.18);
            }
            .tk-error-box {
                display: none;
                background: rgba(239, 68, 68, 0.12);
                border: 1px solid rgba(239, 68, 68, 0.35);
                color: #FECACA;
                border-radius: 12px;
                padding: 10px 12px;
                font-size: 12.5px;
                font-weight: 600;
                margin-bottom: 14px;
                line-height: 1.4;
            }
            .tk-error-box.show {
                display: block;
            }
            .tk-primary-btn {
                width: 100%;
                min-height: 48px;
                padding: 12px 18px;
                border-radius: 999px;
                border: none;
                background: #00AFF0;
                color: #04131C;
                font-size: 14.5px;
                font-weight: 800;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                text-decoration: none;
                transition: background 0.15s ease, transform 0.15s ease;
            }
            .tk-primary-btn:hover:not(:disabled) {
                background: #22C0FA;
            }
            .tk-primary-btn:active:not(:disabled) {
                transform: scale(0.985);
            }
            .tk-primary-btn:disabled {
                opacity: 0.6;
                cursor: not-allowed;
            }
            .tk-secondary-btn {
                width: 100%;
                min-height: 44px;
                padding: 10px 16px;
                border-radius: 999px;
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: #1C202B;
                color: #F8FAFC;
                font-size: 13.5px;
                font-weight: 700;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                text-decoration: none;
                transition: background 0.15s ease, border-color 0.15s ease;
            }
            .tk-secondary-btn:hover {
                background: #252B3B;
                border-color: rgba(0, 175, 240, 0.35);
            }
            .tk-danger-btn {
                width: 100%;
                min-height: 44px;
                padding: 10px 16px;
                border-radius: 999px;
                border: 1px solid rgba(239, 68, 68, 0.35);
                background: rgba(239, 68, 68, 0.12);
                color: #FCA5A5;
                font-size: 13.5px;
                font-weight: 700;
                cursor: pointer;
                transition: background 0.15s ease;
            }
            .tk-danger-btn:hover {
                background: rgba(239, 68, 68, 0.2);
            }
            .tk-sub-panel {
                background: #0A0C10;
                border: 1px solid rgba(255, 255, 255, 0.10);
                border-radius: 16px;
                padding: 16px;
                margin-bottom: 16px;
            }
            .tk-sub-panel.active-blue {
                background: rgba(0, 175, 240, 0.10);
                border-color: rgba(0, 175, 240, 0.32);
            }
            .tk-sub-top {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                margin-bottom: 10px;
            }
            .tk-plan-name {
                font-family: "Outfit", "Plus Jakarta Sans", sans-serif;
                font-size: 17px;
                font-weight: 800;
                color: #F8FAFC;
            }
            .tk-status-text {
                font-size: 12px;
                font-weight: 700;
                color: #34D399;
            }
            .tk-status-text.warn {
                color: #FBBF24;
            }
            .tk-status-text.muted {
                color: #94A3B8;
            }
            .tk-meta-line {
                font-size: 12.5px;
                color: #94A3B8;
                line-height: 1.5;
                font-variant-numeric: tabular-nums;
            }
            .tk-cap-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 8px;
                margin-top: 12px;
            }
            .tk-cap-item {
                background: #14171F;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 10px;
                padding: 8px 6px;
                text-align: center;
                font-size: 11.5px;
                font-weight: 700;
                color: #64748B;
            }
            .tk-cap-item.enabled {
                border-color: rgba(0, 175, 240, 0.35);
                color: #00AFF0;
                background: rgba(0, 175, 240, 0.08);
            }
            .tk-history-list {
                display: flex;
                flex-direction: column;
                gap: 8px;
                margin-top: 10px;
            }
            .tk-history-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 10px 12px;
                background: #0A0C10;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 12px;
                font-size: 12.5px;
                font-variant-numeric: tabular-nums;
            }
            .tk-header-auth-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                min-height: 38px;
                padding: 7px 14px;
                border-radius: 999px;
                border: 1px solid rgba(0, 175, 240, 0.35);
                background: rgba(0, 175, 240, 0.12);
                color: #00AFF0;
                font-size: 12.5px;
                font-weight: 800;
                cursor: pointer;
                white-space: nowrap;
                flex-shrink: 0;
                transition: all 0.15s ease;
            }
            .tk-header-auth-btn:hover {
                background: rgba(0, 175, 240, 0.22);
            }
            .tk-header-auth-btn.solid {
                background: #00AFF0;
                border-color: #00AFF0;
                color: #04131C;
            }
            .tk-header-auth-btn.solid:hover {
                background: #22C0FA;
            }
            .tk-toast {
                position: fixed;
                bottom: 84px;
                left: 50%;
                transform: translateX(-50%) translateY(16px);
                background: #1C202B;
                border: 1px solid rgba(0, 175, 240, 0.35);
                color: #F8FAFC;
                padding: 11px 18px;
                border-radius: 999px;
                font-size: 13px;
                font-weight: 700;
                z-index: 9999;
                opacity: 0;
                pointer-events: none;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
                transition: opacity 0.2s ease, transform 0.2s ease;
                max-width: calc(100vw - 32px);
                text-align: center;
            }
            .tk-toast.show {
                opacity: 1;
                transform: translateX(-50%) translateY(0);
            }
            .tk-toast.error {
                background: #991B1B;
                border-color: rgba(252, 165, 165, 0.4);
            }
            .tk-call-room {
                text-align: center;
                padding: 12px 4px 4px;
            }
            .tk-call-video-stage {
                position: relative;
                width: 100%;
                aspect-ratio: 4/3;
                border-radius: 18px;
                overflow: hidden;
                background: #0A0C10;
                border: 1px solid rgba(255, 255, 255, 0.10);
                margin-bottom: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .tk-call-video-stage img.remote-photo {
                width: 100%;
                height: 100%;
                object-fit: cover;
                opacity: 0.92;
            }
            .tk-call-local-pip {
                position: absolute;
                bottom: 12px;
                right: 12px;
                width: 96px;
                height: 128px;
                border-radius: 12px;
                overflow: hidden;
                border: 2px solid #00AFF0;
                background: #14171F;
                object-fit: cover;
            }
            .tk-call-avatar-ring {
                width: 96px;
                height: 96px;
                border-radius: 50%;
                margin: 8px auto 14px;
                padding: 3px;
                border: 3px solid #00AFF0;
                overflow: hidden;
                background: #1C202B;
                display: flex;
                align-items: center;
                justify-content: center;
                color: #00AFF0;
                font-size: 28px;
                font-weight: 800;
            }
            .tk-call-avatar-ring img {
                width: 100%;
                height: 100%;
                object-fit: cover;
                border-radius: 50%;
            }
            .tk-call-timer {
                font-size: 16px;
                font-weight: 800;
                color: #00AFF0;
                font-variant-numeric: tabular-nums;
                margin: 6px 0 14px;
            }
            .tk-call-controls {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 12px;
                margin-top: 14px;
                flex-wrap: wrap;
            }
            .tk-call-ctrl-btn {
                min-width: 54px;
                height: 48px;
                padding: 0 18px;
                border-radius: 999px;
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: #1C202B;
                color: #F8FAFC;
                font-size: 13px;
                font-weight: 700;
                cursor: pointer;
            }
            .tk-call-ctrl-btn.active {
                background: rgba(0, 175, 240, 0.14);
                border-color: #00AFF0;
                color: #00AFF0;
            }
            .tk-call-end-btn {
                min-width: 112px;
                height: 48px;
                padding: 0 22px;
                border-radius: 999px;
                border: none;
                background: #DC2626;
                color: #FFFFFF;
                font-size: 13.5px;
                font-weight: 800;
                cursor: pointer;
            }
        `;
        document.head.appendChild(style);
    }

    function ensureContainers() {
        injectStyles();
        if (!document.getElementById("tkModalBackdrop")) {
            const backdrop = document.createElement("div");
            backdrop.id = "tkModalBackdrop";
            backdrop.className = "tk-modal-backdrop";
            backdrop.setAttribute("aria-hidden", "true");
            backdrop.addEventListener("click", (e) => {
                if (e.target === backdrop && !document.getElementById("tkCallActiveFlag")) {
                    closeModal();
                }
            });
            document.body.appendChild(backdrop);
        }
        if (!document.getElementById("tkToastEl")) {
            const toast = document.createElement("div");
            toast.id = "tkToastEl";
            toast.className = "tk-toast";
            document.body.appendChild(toast);
        }
    }

    let toastTimer = null;
    function showToast(msg, isError = false) {
        ensureContainers();
        const el = document.getElementById("tkToastEl");
        if (!el) return;
        el.textContent = msg;
        el.className = `tk-toast show${isError ? " error" : ""}`;
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.className = "tk-toast";
        }, 3600);
    }

    function stopActiveCallResources() {
        if (callTimerInterval) {
            clearInterval(callTimerInterval);
            callTimerInterval = null;
        }
        if (activeStream) {
            try {
                activeStream.getTracks().forEach((t) => t.stop());
            } catch (_) {}
            activeStream = null;
        }
    }

    function closeModal() {
        stopActiveCallResources();
        const backdrop = document.getElementById("tkModalBackdrop");
        if (!backdrop) return;
        backdrop.classList.remove("open");
        backdrop.setAttribute("aria-hidden", "true");
        backdrop.innerHTML = "";
    }

    function emitAuthChanged() {
        syncHeaderAndSheetUI();
        try {
            window.dispatchEvent(new CustomEvent("takora:auth-changed", { detail: { ...authState } }));
        } catch (_) {}
    }

    function normalizeSubscription(sub, ent) {
        if (!sub && !ent) return null;
        const planCode = (sub && sub.plan_code) || (ent && ent.planCode) || null;
        const planName = (sub && sub.plan_name) || (ent && ent.planName) || "Free";
        const priceInr = (sub && sub.amount_inr !== undefined) ? Number(sub.amount_inr) : Number((ent && ent.amountInr) || 0);
        const hasActiveAccess = Boolean(ent && ent.hasActiveSubscription);
        return {
            ...(sub || {}),
            planCode,
            planName,
            priceInr,
            hasActiveAccess,
            cancelAtPeriodEnd: Boolean((sub && sub.cancel_at_period_end) || (ent && ent.cancelAtPeriodEnd)),
            currentEnd: (sub && sub.current_end) || (ent && ent.currentEnd) || null,
            nextBillingDate: (sub && sub.next_billing_date) || (ent && ent.nextBillingDate) || null
        };
    }

    function normalizeEntitlements(ent) {
        const raw = ent || {};
        return {
            ...raw,
            hasActiveSubscription: Boolean(raw.hasActiveSubscription),
            chat: Boolean(raw.canChat || raw.chat),
            voice: Boolean(raw.canVoiceCall || raw.voice),
            video: Boolean(raw.canVideoCall || raw.video),
            canChat: Boolean(raw.canChat || raw.chat),
            canVoiceCall: Boolean(raw.canVoiceCall || raw.voice),
            canVideoCall: Boolean(raw.canVideoCall || raw.video)
        };
    }

    async function refreshSession() {
        try {
            const { res, data } = await apiFetch("/api/auth/me", { method: "GET" });
            if (res.ok && data && data.authenticated) {
                const ent = normalizeEntitlements(data.entitlements);
                authState.loaded = true;
                authState.authenticated = true;
                authState.user = data.user || null;
                authState.entitlements = ent;
                authState.subscription = data.subscription ? normalizeSubscription(data.subscription, ent) : null;
                authState.payments = Array.isArray(data.paymentHistory)
                    ? data.paymentHistory
                    : (Array.isArray(data.payments) ? data.payments : []);
                emitAuthChanged();
                return authState;
            }
        } catch (_) {}

        authState.loaded = true;
        authState.authenticated = false;
        authState.user = null;
        authState.subscription = null;
        authState.entitlements = normalizeEntitlements(null);
        authState.payments = [];
        emitAuthChanged();
        return authState;
    }

    async function loadPlans() {
        if (authState.plans) return authState.plans;
        try {
            const { res, data } = await apiFetch("/api/subscriptions/plans", { method: "GET" });
            if (res.ok && data && data.success && Array.isArray(data.plans)) {
                authState.plans = data.plans;
                return authState.plans;
            }
        } catch (_) {}
        return [
            { code: "basic", name: "Basic", priceInr: 9, intervalLabel: "month", permissions: { chat: true, voice: false, video: false } },
            { code: "pro", name: "Pro", priceInr: 29, intervalLabel: "month", permissions: { chat: true, voice: true, video: false } },
            { code: "premium", name: "Premium", priceInr: 99, intervalLabel: "month", permissions: { chat: true, voice: true, video: true } }
        ];
    }

    function setSessionToken(token) {
        if (token && typeof token === "string") {
            memoryBearerToken = token;
        }
    }

    async function ensureGuestSession() {
        if (authState.loaded && authState.authenticated && authState.user) {
            return authState;
        }
        try {
            const { res, data } = await apiFetch("/api/auth/guest", {
                method: "POST",
                body: JSON.stringify({})
            });
            if (res.ok && data && data.authenticated && data.user) {
                if (data.token) {
                    memoryBearerToken = data.token;
                }
                const ent = normalizeEntitlements(data.entitlements);
                authState.loaded = true;
                authState.authenticated = true;
                authState.user = data.user;
                authState.entitlements = ent;
                authState.subscription = data.subscription ? normalizeSubscription(data.subscription, ent) : null;
                authState.payments = Array.isArray(data.paymentHistory) ? data.paymentHistory : [];
                emitAuthChanged();
                return authState;
            }
        } catch (_) {}
        return authState;
    }

    function isGuestAccount(user) {
        if (!user) return true;
        const email = String(user.email || "");
        return !email || email.endsWith("@member.takora.local");
    }

    function displayUserLabel(user) {
        if (!user) return "";
        const email = String(user.email || "");
        if (email && !email.endsWith("@member.takora.local")) return email;
        if (user.phone) return String(user.phone);
        return "Takora Membership";
    }

    function syncHeaderAndSheetUI() {
        const headerBtn = document.getElementById("headerAuthButton");
        const headerPlanBadge = document.getElementById("headerPlanBadge");
        const sub = authState.subscription;
        const hasActivePlan = Boolean(authState.authenticated && sub && sub.hasActiveAccess);

        if (headerBtn) {
            if (hasActivePlan) {
                headerBtn.textContent = `${sub.planName} Plan`;
                headerBtn.className = "tk-header-auth-btn";
                headerBtn.onclick = () => openAccountModal();
            } else {
                headerBtn.textContent = headerBtn.dataset.guestLabel || "Plans · ₹9/mo";
                headerBtn.className = "tk-header-auth-btn solid";
                headerBtn.onclick = () => {
                    if (window.location.pathname && window.location.pathname.endsWith("pricing.html")) {
                        const grid = document.getElementById("plansGrid");
                        if (grid) grid.scrollIntoView({ behavior: "smooth" });
                    } else {
                        window.location.href = "pricing.html";
                    }
                };
            }
        }
        if (headerPlanBadge) {
            if (hasActivePlan) {
                headerPlanBadge.textContent = `${sub.planName} · ₹${sub.priceInr}/mo`;
                headerPlanBadge.style.display = "inline-flex";
            } else {
                headerPlanBadge.style.display = "none";
            }
        }

        // Hydrate bottom sheet #profileSheetModal slots if present
        const sheetNameEl = document.getElementById("sheetUserName");
        const sheetSubEl = document.getElementById("sheetUserSubtitle");
        const sheetAuthSection = document.getElementById("sheetAuthSection");
        if (sheetNameEl) {
            if (authState.authenticated && authState.user && !isGuestAccount(authState.user)) {
                sheetNameEl.textContent = authState.user.name || "Takora Member";
            } else if (hasActivePlan) {
                sheetNameEl.textContent = `${sub.planName} Member`;
            } else {
                sheetNameEl.textContent = "Takora Visitor";
            }
        }
        if (sheetSubEl) {
            if (hasActivePlan) {
                sheetSubEl.textContent = `${sub.planName} Plan · ₹${sub.priceInr}/month`;
            } else {
                sheetSubEl.textContent = "Choose a monthly plan to unlock Chat & Calls";
            }
        }
        if (sheetAuthSection) {
            if (!authState.authenticated || !hasActivePlan) {
                const statusText = sub && sub.status === "authenticated"
                    ? `${escapeHTML(sub.planName || "")} AutoPay Mandate Pending`
                    : "No active monthly membership yet";
                sheetAuthSection.innerHTML = `
                    <div style="margin-top:16px; padding:14px; border-radius:14px; background:#0A0C10; border:1px solid rgba(255,255,255,0.10);">
                        <div style="font-size:12px; font-weight:700; color:#94A3B8; margin-bottom:4px;">Membership Status</div>
                        <div style="font-size:14px; font-weight:700; color:#F8FAFC;">${statusText}</div>
                    </div>
                    <div style="margin-top:12px; display:flex; flex-direction:column; gap:8px;">
                        <a href="pricing.html" class="tk-primary-btn">
                            View Monthly Plans (from ₹9/mo)
                        </a>
                        ${authState.authenticated && (authState.payments || []).length > 0 ? `
                            <button type="button" class="tk-secondary-btn" onclick="if(window.toggleProfileSheet)toggleProfileSheet(); window.TakoraAuth.openAccountModal()">
                                Manage Membership &amp; AutoPay
                            </button>
                        ` : ""}
                    </div>
                `;
            } else {
                const planLine = `${escapeHTML(sub.planName)} Plan (₹${escapeHTML(sub.priceInr)}/month)${sub.cancelAtPeriodEnd ? " · Cancels " + formatDate(sub.currentEnd) : ""}`;
                const showSignOut = !isGuestAccount(authState.user);
                sheetAuthSection.innerHTML = `
                    <div style="margin-top:16px; padding:14px; border-radius:14px; background:rgba(0,175,240,0.12); border:1px solid rgba(0,175,240,0.28);">
                        <div style="font-size:12px; font-weight:700; color:#00AFF0; margin-bottom:4px;">Membership Status</div>
                        <div style="font-size:14px; font-weight:700; color:#F8FAFC;">${planLine}</div>
                    </div>
                    <div style="margin-top:12px; display:flex; flex-direction:column; gap:8px;">
                        <button type="button" class="tk-primary-btn" onclick="if(window.toggleProfileSheet)toggleProfileSheet(); window.TakoraAuth.openAccountModal()">
                            Manage Membership &amp; AutoPay
                        </button>
                        <a href="pricing.html" class="tk-secondary-btn">
                            Upgrade or Compare Plans
                        </a>
                        ${showSignOut ? `
                            <button type="button" class="tk-secondary-btn" style="color:#94A3B8;" onclick="window.TakoraAuth.logout()">
                                Sign Out
                            </button>
                        ` : ""}
                    </div>
                `;
            }
        }
    }

    async function openAuthModal(_initialMode = "login", onSuccessCallback = null) {
        await ensureGuestSession();
        if (typeof onSuccessCallback === "function") {
            onSuccessCallback(authState);
        }
    }

    async function openAccountModal() {
        ensureContainers();
        if (!authState.loaded) {
            await refreshSession();
        }

        const backdrop = document.getElementById("tkModalBackdrop");
        if (!authState.authenticated || !authState.user) {
            backdrop.innerHTML = `
                <div class="tk-modal-card wide" role="dialog" aria-modal="true" aria-labelledby="tkAccTitle">
                    <div class="tk-modal-head">
                        <div>
                            <h2 id="tkAccTitle" class="tk-modal-title">Membership &amp; AutoPay</h2>
                            <p class="tk-modal-sub">Takora Monthly Membership</p>
                        </div>
                        <button type="button" class="tk-close-btn" id="tkAccCloseBtn" aria-label="Close">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                        </button>
                    </div>
                    <div class="tk-sub-panel">
                        <div class="tk-sub-top">
                            <span class="tk-plan-name">No Active Membership</span>
                            <span class="tk-status-text muted">Visitor</span>
                        </div>
                        <div class="tk-meta-line">
                            Subscribe to Basic (₹9/mo), Pro (₹29/mo), or Premium (₹99/mo) to unlock creator interactions.
                        </div>
                    </div>
                    <a href="pricing.html" class="tk-primary-btn">Choose a Monthly Plan</a>
                </div>
            `;
            backdrop.classList.add("open");
            backdrop.setAttribute("aria-hidden", "false");
            document.getElementById("tkAccCloseBtn").onclick = closeModal;
            return;
        }

        const modalSubTitle = !isGuestAccount(authState.user)
            ? `${escapeHTML(authState.user.name || "Takora Member")} · ${escapeHTML(displayUserLabel(authState.user))}`
            : escapeHTML(displayUserLabel(authState.user));

        backdrop.innerHTML = `
            <div class="tk-modal-card wide" role="dialog" aria-modal="true" aria-labelledby="tkAccTitle">
                <div class="tk-modal-head">
                    <div>
                        <h2 id="tkAccTitle" class="tk-modal-title">Membership &amp; AutoPay</h2>
                        <p class="tk-modal-sub">${modalSubTitle}</p>
                    </div>
                    <button type="button" class="tk-close-btn" id="tkAccCloseBtn" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
                <div style="padding:20px; text-align:center; color:#94A3B8; font-size:13.5px;">Loading membership details...</div>
            </div>
        `;
        backdrop.classList.add("open");
        backdrop.setAttribute("aria-hidden", "false");
        document.getElementById("tkAccCloseBtn").onclick = closeModal;

        const { res, data } = await apiFetch("/api/subscriptions/me", { method: "GET" });
        if (res.ok && data && data.success) {
            const entNorm = normalizeEntitlements(data.entitlements);
            authState.entitlements = entNorm;
            authState.subscription = data.subscription ? normalizeSubscription(data.subscription, entNorm) : null;
            authState.payments = Array.isArray(data.paymentHistory)
                ? data.paymentHistory
                : (Array.isArray(data.payments) ? data.payments : []);
            emitAuthChanged();
        }

        const sub = authState.subscription;
        const ent = authState.entitlements;
        const payments = authState.payments || [];

        const hasSub = Boolean(sub && sub.hasActiveAccess);
        const canCancelAutoPay = Boolean(hasSub && !sub.cancelAtPeriodEnd && sub.status !== "cancelled");
        const statusLabel = !sub
            ? "Free Account"
            : sub.cancelAtPeriodEnd
                ? `Cancelled · Paid through ${formatDate(sub.currentEnd)}`
                : sub.status === "active"
                    ? "Active · AutoPay On"
                    : sub.status === "authenticated"
                        ? "Pending First Payment"
                        : (sub.status || "Inactive");

        const statusClass = sub && sub.status === "active" && !sub.cancelAtPeriodEnd
            ? ""
            : (sub && (sub.cancelAtPeriodEnd || sub.status === "authenticated") ? "warn" : "muted");

        backdrop.innerHTML = `
            <div class="tk-modal-card wide" role="dialog" aria-modal="true" aria-labelledby="tkAccTitle">
                <div class="tk-modal-head">
                    <div>
                        <h2 id="tkAccTitle" class="tk-modal-title">Membership &amp; AutoPay</h2>
                        <p class="tk-modal-sub">${modalSubTitle}</p>
                    </div>
                    <button type="button" class="tk-close-btn" id="tkAccCloseBtn" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                <div class="tk-sub-panel ${hasSub ? "active-blue" : ""}">
                    <div class="tk-sub-top">
                        <span class="tk-plan-name">${hasSub ? `${escapeHTML(sub.planName)} Plan (₹${escapeHTML(sub.priceInr)}/mo)` : "No Active Membership"}</span>
                        <span class="tk-status-text ${statusClass}">${escapeHTML(statusLabel)}</span>
                    </div>
                    <div class="tk-meta-line">
                        ${sub && sub.currentEnd && hasSub
                            ? (sub.cancelAtPeriodEnd
                                ? `Cancellation confirmed. AutoPay will not renew, and your membership access stays active through <strong>${formatDate(sub.currentEnd)}</strong>.`
                                : `Next billing date: <strong>${formatDate(sub.nextBillingDate || sub.currentEnd)}</strong> via Razorpay AutoPay (renews monthly until cancelled).`)
                            : "Subscribe to Basic (₹9/mo), Pro (₹29/mo), or Premium (₹99/mo) to unlock creator interactions."}
                    </div>
                    <div class="tk-cap-grid">
                        <div class="tk-cap-item ${ent.chat ? "enabled" : ""}">${ent.chat ? "✓" : "✕"} 1:1 Chat</div>
                        <div class="tk-cap-item ${ent.voice ? "enabled" : ""}">${ent.voice ? "✓" : "✕"} Voice Call</div>
                        <div class="tk-cap-item ${ent.video ? "enabled" : ""}">${ent.video ? "✓" : "✕"} Video Call</div>
                    </div>
                </div>

                <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:18px;">
                    <a href="pricing.html" class="tk-primary-btn">
                        ${hasSub ? (sub.planCode === "premium" ? "View Plan Details" : "Upgrade Plan") : "Choose a Monthly Plan"}
                    </a>
                    ${canCancelAutoPay ? `
                        <button type="button" id="tkCancelAutoPayBtn" class="tk-danger-btn">Cancel Subscription</button>
                        <div id="tkCancelConfirmWrap" style="display:none; background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.35); border-radius:12px; padding:12px;">
                            <div style="font-size:12.5px; color:#FECACA; font-weight:600; margin-bottom:10px;">
                                Confirm cancellation of your ${escapeHTML(sub.planName)} Plan? Future automatic AutoPay renewals will stop after your current cycle, and you keep access until ${formatDate(sub.currentEnd)}.
                            </div>
                            <div style="display:flex; gap:8px;">
                                <button type="button" id="tkConfirmCancelBtn" class="tk-danger-btn" style="background:#DC2626; color:#FFFFFF; border-color:#DC2626;">Confirm Cancellation</button>
                                <button type="button" id="tkAbortCancelBtn" class="tk-secondary-btn">Keep Subscription</button>
                            </div>
                        </div>
                    ` : ""}
                </div>

                <div style="border-top:1px solid rgba(255,255,255,0.08); padding-top:14px; margin-bottom:14px;">
                    <div style="font-size:13px; font-weight:700; color:#F8FAFC; margin-bottom:8px;">Subscription Payment History</div>
                    ${payments.length === 0
                        ? `<div style="font-size:12.5px; color:#94A3B8;">No subscription payments recorded yet.</div>`
                        : `<div class="tk-history-list">
                            ${payments.slice(0, 6).map((p) => `
                                <div class="tk-history-row">
                                    <div>
                                        <div style="font-weight:700; color:#F8FAFC;">${escapeHTML((p.plan_code || "plan").toUpperCase())} · ₹${escapeHTML(p.amount_inr || 0)}</div>
                                        <div style="font-size:11.5px; color:#94A3B8;">${formatDate(p.paid_at || p.created_at)}${p.razorpay_payment_id ? ` · ${escapeHTML(p.razorpay_payment_id)}` : ""}</div>
                                    </div>
                                    <span style="font-weight:700; color:${p.status === "captured" ? "#34D399" : "#FCA5A5"}; text-transform:capitalize;">${escapeHTML(p.status || "recorded")}</span>
                                </div>
                            `).join("")}
                        </div>`
                    }
                </div>

                ${!isGuestAccount(authState.user) ? `<button type="button" id="tkLogoutBtn" class="tk-secondary-btn" style="color:#94A3B8;">Sign Out</button>` : ""}
            </div>
        `;

        document.getElementById("tkAccCloseBtn").onclick = closeModal;
        const logoutBtnEl = document.getElementById("tkLogoutBtn");
        if (logoutBtnEl) logoutBtnEl.onclick = () => logout();

        const cancelBtn = document.getElementById("tkCancelAutoPayBtn");
        const confirmWrap = document.getElementById("tkCancelConfirmWrap");
        const confirmBtn = document.getElementById("tkConfirmCancelBtn");
        const abortBtn = document.getElementById("tkAbortCancelBtn");

        if (cancelBtn && confirmWrap) {
            let cancelModalInFlight = false;
            cancelBtn.onclick = () => {
                cancelBtn.style.display = "none";
                confirmWrap.style.display = "block";
            };
            abortBtn.onclick = () => {
                if (cancelModalInFlight) return;
                confirmWrap.style.display = "none";
                cancelBtn.style.display = "block";
            };
            confirmBtn.onclick = async () => {
                if (cancelModalInFlight) return;
                cancelModalInFlight = true;
                confirmBtn.disabled = true;
                abortBtn.disabled = true;
                confirmBtn.textContent = "Cancelling...";
                try {
                    const { res: cRes, data: cData } = await apiFetch("/api/subscriptions/cancel", {
                        method: "POST",
                        body: JSON.stringify({})
                    });
                    if (!cRes.ok || !cData.success) {
                        throw new Error(cData.message || "Unable to cancel AutoPay");
                    }
                    await refreshSession();
                    showToast("Subscription cancelled. Access stays active until cycle end.");
                    openAccountModal();
                } catch (err) {
                    cancelModalInFlight = false;
                    showToast(err.message || "Cancellation failed", true);
                    confirmBtn.disabled = false;
                    abortBtn.disabled = false;
                    confirmBtn.textContent = "Confirm Cancellation";
                }
            };
        }
    }

    function openUpgradeModal({ feature, requiredPlanCode, creator, message }) {
        ensureContainers();
        const planMeta = {
            basic: { name: "Basic", price: 9, summary: "Unlock creator browsing and 1-on-1 Chat." },
            pro: { name: "Pro", price: 29, summary: "Unlock Chat and Voice / Audio Calls with any creator." },
            premium: { name: "Premium", price: 99, summary: "Unlock Chat, Voice Calls, and HD Video Calls across all creators." }
        };
        const target = planMeta[requiredPlanCode] || planMeta.basic;
        const featureLabel = feature === "video" ? "HD Video Calls" : feature === "voice" ? "Voice Calls" : "1-on-1 Chat";

        const backdrop = document.getElementById("tkModalBackdrop");
        backdrop.innerHTML = `
            <div class="tk-modal-card" role="dialog" aria-modal="true" aria-labelledby="tkUpgTitle">
                <div class="tk-modal-head">
                    <div>
                        <h2 id="tkUpgTitle" class="tk-modal-title">${authState.subscription && authState.subscription.hasActiveAccess ? `Upgrade to ${target.name}` : "Membership Required"}</h2>
                        <p class="tk-modal-sub">${creator && creator.name ? `Connect with ${escapeHTML(creator.name)} via ${featureLabel}` : `${featureLabel} Access`}</p>
                    </div>
                    <button type="button" class="tk-close-btn" id="tkUpgCloseBtn" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                <div class="tk-sub-panel active-blue">
                    <div class="tk-sub-top">
                        <span class="tk-plan-name">${target.name} Plan</span>
                        <span style="font-size:20px; font-weight:800; color:#00AFF0;">₹${target.price}<span style="font-size:12px; font-weight:600; color:#94A3B8;">/month</span></span>
                    </div>
                    <p class="tk-meta-line">${escapeHTML(message || target.summary)}</p>
                </div>

                <div style="display:flex; flex-direction:column; gap:10px;">
                    <a href="pricing.html?plan=${encodeURIComponent(requiredPlanCode || "basic")}" class="tk-primary-btn">
                        ${authState.subscription && authState.subscription.hasActiveAccess ? `Upgrade to ${target.name} · ₹${target.price}/mo` : `View Monthly Plans (from ₹9/mo)`}
                    </a>
                    <button type="button" id="tkUpgCancelBtn" class="tk-secondary-btn">Maybe Later</button>
                </div>
            </div>
        `;
        backdrop.classList.add("open");
        backdrop.setAttribute("aria-hidden", "false");
        document.getElementById("tkUpgCloseBtn").onclick = closeModal;
        document.getElementById("tkUpgCancelBtn").onclick = closeModal;
    }

    async function openCallRoomModal({ creator, mode }) {
        ensureContainers();
        stopActiveCallResources();

        const isVideo = mode === "video";
        const backdrop = document.getElementById("tkModalBackdrop");
        const name = (creator && creator.name) || "Creator";
        const avatar = safeImageUrl(creator && creator.profile_image);

        const initials = getInitials(name);
        const videoAvatarMarkup = avatar
            ? `<img src="${escapeHTML(avatar)}" alt="${escapeHTML(name)}" class="remote-photo" referrerpolicy="no-referrer" onerror="this.style.display='none';">`
            : `<span style="font-size:40px; font-weight:800; color:#00AFF0;">${escapeHTML(initials)}</span>`;
        const voiceAvatarMarkup = avatar
            ? `<img src="${escapeHTML(avatar)}" alt="${escapeHTML(name)}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='inline';"><span style="display:none;">${escapeHTML(initials)}</span>`
            : `<span>${escapeHTML(initials)}</span>`;

        backdrop.innerHTML = `
            <div class="tk-modal-card" id="tkCallActiveFlag" role="dialog" aria-modal="true">
                <div class="tk-modal-head">
                    <div>
                        <h2 class="tk-modal-title">${isVideo ? "HD Video Call" : "Voice Call"}</h2>
                        <p class="tk-modal-sub">Connected via ${escapeHTML(authState.subscription ? authState.subscription.planName : "Membership")} Plan · ${escapeHTML(name)}</p>
                    </div>
                    <button type="button" class="tk-close-btn" id="tkCallHeaderEnd" aria-label="End Call">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                <div class="tk-call-room">
                    ${isVideo ? `
                        <div class="tk-call-video-stage">
                            ${videoAvatarMarkup}
                            <video id="tkLocalVideoPreview" class="tk-call-local-pip" autoplay muted playsinline></video>
                        </div>
                    ` : `
                        <div class="tk-call-avatar-ring">
                            ${voiceAvatarMarkup}
                        </div>
                    `}
                    <div style="font-size:18px; font-weight:800; color:#F8FAFC;">${escapeHTML(name)}</div>
                    <div id="tkCallStatusNote" style="font-size:12.5px; color:#94A3B8; margin-top:4px;">Initializing encrypted media stream...</div>
                    <div id="tkCallTimer" class="tk-call-timer">00:00</div>

                    <div class="tk-call-controls">
                        <button type="button" id="tkToggleMicBtn" class="tk-call-ctrl-btn active">Mic On</button>
                        ${isVideo ? `<button type="button" id="tkToggleCamBtn" class="tk-call-ctrl-btn active">Camera On</button>` : ""}
                        <button type="button" id="tkEndCallBtn" class="tk-call-end-btn">End Call</button>
                    </div>
                </div>
            </div>
        `;
        backdrop.classList.add("open");
        backdrop.setAttribute("aria-hidden", "false");

        let seconds = 0;
        const timerEl = document.getElementById("tkCallTimer");
        const statusEl = document.getElementById("tkCallStatusNote");
        callTimerInterval = setInterval(() => {
            seconds += 1;
            const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
            const secs = String(seconds % 60).padStart(2, "0");
            if (timerEl) timerEl.textContent = `${mins}:${secs}`;
        }, 1000);

        let micEnabled = true;
        let camEnabled = isVideo;

        try {
            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                activeStream = await navigator.mediaDevices.getUserMedia({
                    audio: true,
                    video: isVideo
                });
                const localVid = document.getElementById("tkLocalVideoPreview");
                if (localVid && isVideo) {
                    localVid.srcObject = activeStream;
                }
                if (statusEl) statusEl.textContent = isVideo ? "HD Video & Audio Ready" : "Voice Session Active";
            } else {
                if (statusEl) statusEl.textContent = "Browser media devices unavailable — session active in listen mode";
            }
        } catch (_) {
            if (statusEl) statusEl.textContent = "Camera/Microphone access blocked by browser — audio/video muted";
        }

        const micBtn = document.getElementById("tkToggleMicBtn");
        if (micBtn) {
            micBtn.onclick = () => {
                micEnabled = !micEnabled;
                if (activeStream) {
                    activeStream.getAudioTracks().forEach((t) => { t.enabled = micEnabled; });
                }
                micBtn.textContent = micEnabled ? "Mic On" : "Mic Muted";
                micBtn.className = `tk-call-ctrl-btn ${micEnabled ? "active" : ""}`;
            };
        }

        const camBtn = document.getElementById("tkToggleCamBtn");
        if (camBtn) {
            camBtn.onclick = () => {
                camEnabled = !camEnabled;
                if (activeStream) {
                    activeStream.getVideoTracks().forEach((t) => { t.enabled = camEnabled; });
                }
                camBtn.textContent = camEnabled ? "Camera On" : "Camera Off";
                camBtn.className = `tk-call-ctrl-btn ${camEnabled ? "active" : ""}`;
            };
        }

        document.getElementById("tkEndCallBtn").onclick = () => {
            closeModal();
            showToast(`${isVideo ? "Video" : "Voice"} call ended.`);
        };
        document.getElementById("tkCallHeaderEnd").onclick = () => {
            closeModal();
        };
    }

    async function checkAndStartInteraction(creator, feature) {
        const normalizedFeature = feature === "video" || feature === "voice" ? feature : "chat";
        if (!authState.loaded) {
            await refreshSession();
        }

        const requiredPlanForFeature = normalizedFeature === "video"
            ? "premium"
            : normalizedFeature === "voice"
                ? "pro"
                : "basic";

        if (!authState.authenticated) {
            openUpgradeModal({
                feature: normalizedFeature,
                requiredPlanCode: requiredPlanForFeature,
                creator
            });
            return;
        }

        const creatorId = creator && creator.id ? creator.id : null;
        const apiFeature = normalizedFeature === "video"
            ? "video_call"
            : normalizedFeature === "voice"
                ? "voice_call"
                : "chat";
        try {
            const { res, data } = await apiFetch("/api/interactions/start", {
                method: "POST",
                body: JSON.stringify({
                    creatorId,
                    feature: apiFeature
                })
            });

            if (res.status === 401 || res.status === 403 || !data.allowed) {
                openUpgradeModal({
                    feature: normalizedFeature,
                    requiredPlanCode: data.requiredPlan || requiredPlanForFeature,
                    creator,
                    message: data.message
                });
                return;
            }

            if (normalizedFeature === "chat") {
                window.location.href = `chat.html?id=${encodeURIComponent(creatorId || "")}`;
                return;
            }

            await openCallRoomModal({
                creator,
                mode: normalizedFeature,
                sessionId: data.session ? data.session.id : null
            });
        } catch (err) {
            showToast(err.message || "Unable to verify membership access.", true);
        }
    }

    async function logout() {
        try {
            await apiFetch("/api/auth/logout", { method: "POST", body: JSON.stringify({}) });
        } catch (_) {}
        memoryBearerToken = null;
        await refreshSession();
        closeModal();
        showToast("Signed out.");
    }

    window.TakoraAuth = {
        RENDER_BACKEND_URL,
        getApiBase: () => detectInitialApiBase(),
        resolveApiUrl,
        getState: () => ({ ...authState }),
        setSessionToken,
        refreshSession,
        ensureGuestSession,
        loadPlans,
        openAuthModal,
        openAccountModal,
        openUpgradeModal,
        checkAndStartInteraction,
        logout,
        apiFetch,
        showToast,
        closeModal,
        syncHeaderAndSheetUI
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
            refreshSession();
        });
    } else {
        refreshSession();
    }
})();

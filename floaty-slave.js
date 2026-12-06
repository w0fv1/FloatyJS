const FLOATY_NAMESPACE = "floatyjs";
const FLOATY_VERSION = "2.0.0";
const DEFAULT_DEPTH = 5;

function createRequestId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createEnvelope({
    source,
    target,
    type,
    action,
    requestId = null,
    payload = null,
    success = true,
    error = null,
}) {
    return {
        namespace: FLOATY_NAMESPACE,
        version: FLOATY_VERSION,
        source,
        target,
        type,
        action,
        requestId,
        success,
        payload,
        error,
        sentAt: new Date().toISOString(),
    };
}

function isFloatyEnvelope(message) {
    return Boolean(
        message
        && typeof message === "object"
        && message.namespace === FLOATY_NAMESPACE
        && typeof message.type === "string"
        && typeof message.action === "string",
    );
}

function normalizeDepth(value, defaultValue = DEFAULT_DEPTH) {
    const numericValue = Number(value);

    if (!Number.isFinite(numericValue)) {
        return defaultValue;
    }

    return Math.max(1, Math.min(15, Math.floor(numericValue)));
}

function getParentOrigin() {
    const searchParams = new URLSearchParams(window.location.search);
    const explicitOrigin = searchParams.get("floaty-origin");

    if (explicitOrigin) {
        return explicitOrigin;
    }

    if (document.referrer) {
        try {
            return new URL(document.referrer).origin;
        } catch {
            return "*";
        }
    }

    return "*";
}

class FloatySlaveController {
    constructor() {
        this.parentOrigin = getParentOrigin();
        this.pendingRequests = new Map();
        this.eventHandlers = new Map();
        this.boundHandleMessage = this.handleMessage.bind(this);
        this.boundHandleEscape = this.handleEscape.bind(this);
        window.addEventListener("message", this.boundHandleMessage);
        window.addEventListener("keydown", this.boundHandleEscape);
        this.signalReady();
    }

    signalReady() {
        if (!window.parent || window.parent === window) {
            return;
        }

        window.parent.postMessage(
            createEnvelope({
                source: "floaty-slave",
                target: "floaty-main",
                type: "event",
                action: "ready",
                payload: {
                    location: window.location.href,
                },
            }),
            this.parentOrigin,
        );
    }

    handleEscape(event) {
        if (window.parent === window || this.parentOrigin === window.location.origin || this.parentOrigin === "*"
            || event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
            return;
        }

        window.parent.postMessage(
            createEnvelope({
                source: "floaty-slave",
                target: "floaty-main",
                type: "event",
                action: "window:dismiss",
            }),
            this.parentOrigin,
        );
    }

    handleMessage(event) {
        if (this.parentOrigin !== "*" && event.origin !== this.parentOrigin) {
            return;
        }

        if (!isFloatyEnvelope(event.data)) {
            return;
        }

        const message = event.data;

        if (message.type === "response" && message.requestId) {
            const pendingRequest = this.pendingRequests.get(message.requestId);

            if (!pendingRequest) {
                return;
            }

            this.pendingRequests.delete(message.requestId);

            if (message.success) {
                pendingRequest.resolve(message.payload);
            } else {
                pendingRequest.reject(
                    new Error(message.error?.message || "Floaty request failed."),
                );
            }
        }

        if (message.type === "event") {
            const handlers = this.eventHandlers.get(message.action) || [];
            handlers.forEach((handler) => {
                handler(message.payload, message);
            });
        }
    }

    request(action, payload = {}) {
        if (!window.parent || window.parent === window) {
            return Promise.reject(new Error("FloatySlave can only run inside an iframe."));
        }

        const requestId = createRequestId();
        const envelope = createEnvelope({
            source: "floaty-slave",
            target: "floaty-main",
            type: "request",
            action,
            requestId,
            payload,
        });

        return new Promise((resolve, reject) => {
            this.pendingRequests.set(requestId, { resolve, reject });
            window.parent.postMessage(envelope, this.parentOrigin);
        });
    }

    on(action, handler) {
        const handlers = this.eventHandlers.get(action) || [];
        handlers.push(handler);
        this.eventHandlers.set(action, handlers);

        return () => {
            const nextHandlers = (this.eventHandlers.get(action) || []).filter(
                (registeredHandler) => registeredHandler !== handler,
            );
            this.eventHandlers.set(action, nextHandlers);
        };
    }

    getPageText() {
        return this.request("page:getText");
    }

    getFocusContext(options = {}) {
        return this.request("page:getFocusContext", {
            depth: normalizeDepth(options.depth, DEFAULT_DEPTH),
        });
    }

    getPointerContext(options = {}) {
        return this.request("page:getPointerContext", {
            depth: normalizeDepth(options.depth, DEFAULT_DEPTH),
        });
    }

    getInteractionContext(options = {}) {
        return this.request("page:getInteractionContext", {
            depth: normalizeDepth(options.depth, DEFAULT_DEPTH),
        });
    }

    captureScreenshot(options = {}) {
        return this.request("page:getScreenshot", {
            includePointer: options.includePointer !== false,
            fullPage: Boolean(options.fullPage),
            format: options.format || "image/png",
            quality: typeof options.quality === "number" ? options.quality : 0.92,
            scale: typeof options.scale === "number" ? options.scale : 1,
        });
    }

    getAISnapshot(options = {}) {
        return this.request("page:getAISnapshot", {
            depth: normalizeDepth(options.depth, DEFAULT_DEPTH),
            includeScreenshot: Boolean(options.includeScreenshot),
            screenshot: options.screenshot || {},
        });
    }

    destroy() {
        window.removeEventListener("message", this.boundHandleMessage);
        window.removeEventListener("keydown", this.boundHandleEscape);
        this.pendingRequests.clear();
        this.eventHandlers.clear();
        delete window.FloatySlave;
    }

    getPublicApi() {
        if (this.publicApi) {
            return this.publicApi;
        }

        this.publicApi = {
            version: FLOATY_VERSION,
            parentOrigin: this.parentOrigin,
            request: (action, payload) => this.request(action, payload),
            on: (action, handler) => this.on(action, handler),
            getPageText: () => this.getPageText(),
            getFocusContext: (options) => this.getFocusContext(options),
            getPointerContext: (options) => this.getPointerContext(options),
            getInteractionContext: (options) => this.getInteractionContext(options),
            captureScreenshot: (options) => this.captureScreenshot(options),
            getAISnapshot: (options) => this.getAISnapshot(options),
            destroy: () => this.destroy(),
        };

        return this.publicApi;
    }
}

function initializeFloatySlave() {
    if (window.FloatySlave && window.FloatySlave.version === FLOATY_VERSION) {
        return window.FloatySlave;
    }

    const controller = new FloatySlaveController();
    window.FloatySlave = controller.getPublicApi();
    return window.FloatySlave;
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeFloatySlave, {
        once: true,
    });
} else {
    initializeFloatySlave();
}

export { initializeFloatySlave };

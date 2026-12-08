const FLOATY_NAMESPACE = "floatyjs";
const FLOATY_VERSION = "2.0.0";
const DEFAULT_POSITION = "bottom-right";
const DEFAULT_DEPTH = 5;
const DEFAULT_SCREENSHOT_LIBRARY_URL =
    "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";

let cachedCurrentScript = null;
let cachedHtml2CanvasPromise = null;

function getEntryScriptCandidates() {
    const candidates = [import.meta.url];

    if (window.__FLOATY_ENTRY_SCRIPT_URL__) {
        candidates.push(window.__FLOATY_ENTRY_SCRIPT_URL__);
    }

    return candidates.filter(Boolean);
}

function getCurrentScriptTag() {
    if (cachedCurrentScript) {
        return cachedCurrentScript;
    }

    const candidates = new Set(
        getEntryScriptCandidates().map((url) => new URL(url, document.baseURI).href),
    );

    const scripts = document.querySelectorAll("script[src]");
    cachedCurrentScript = Array.from(scripts).find((script) => {
        const scriptUrl = new URL(script.src, document.baseURI).href;
        return candidates.has(scriptUrl);
    }) || null;

    return cachedCurrentScript;
}

function getConfigValue(key, defaultValue) {
    const currentScript = getCurrentScriptTag();

    if (!currentScript) {
        return defaultValue;
    }

    const value = currentScript.getAttribute(`data-${key}`);
    return value !== null && value !== "" ? value : defaultValue;
}

function getBooleanConfigValue(key, defaultValue = false) {
    const value = getConfigValue(key, null);

    if (value === null) {
        return defaultValue;
    }

    const normalizedValue = String(value).trim().toLowerCase();

    if (["true", "1", "yes", "on"].includes(normalizedValue)) {
        return true;
    }

    if (["false", "0", "no", "off"].includes(normalizedValue)) {
        return false;
    }

    return defaultValue;
}

function normalizePosition(value) {
    const normalizedValue = String(value || "").trim().toLowerCase();
    const allowedPositions = new Set([
        "bottom-right",
        "bottom-left",
        "top-right",
        "top-left",
    ]);

    return allowedPositions.has(normalizedValue)
        ? normalizedValue
        : DEFAULT_POSITION;
}

function normalizeDepth(value, defaultValue = DEFAULT_DEPTH) {
    const numericValue = Number(value);

    if (!Number.isFinite(numericValue)) {
        return defaultValue;
    }

    return Math.max(1, Math.min(15, Math.floor(numericValue)));
}

function resolveUrl(url, base = window.location.href) {
    try {
        return new URL(url, base);
    } catch {
        return null;
    }
}

function resolveOrigin(url, base = window.location.href) {
    return resolveUrl(url, base)?.origin || null;
}

function isLikelySvgMarkup(value) {
    return typeof value === "string" && value.trim().startsWith("<svg");
}

function createButtonIconElement(buttonIcon) {
    const normalizedButtonIcon = String(buttonIcon || "").trim();

    if (!normalizedButtonIcon) {
        return null;
    }

    const iconElement = document.createElement("span");
    iconElement.className = "floaty-main-button-icon";
    iconElement.setAttribute("aria-hidden", "true");

    if (isLikelySvgMarkup(normalizedButtonIcon)) {
        iconElement.innerHTML = normalizedButtonIcon;
        return iconElement;
    }

    iconElement.textContent = normalizedButtonIcon;
    return iconElement;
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

function trimText(value, maxLength = 240) {
    const normalizedValue = String(value || "").replace(/\s+/g, " ").trim();
    return normalizedValue.length > maxLength
        ? `${normalizedValue.slice(0, maxLength)}...`
        : normalizedValue;
}

function cloneSerializableValue(value) {
    if (typeof structuredClone === "function") {
        return structuredClone(value);
    }

    return JSON.parse(JSON.stringify(value));
}

function normalizePageInfo(value) {
    if (value === undefined || value === null) {
        return null;
    }

    if (typeof value === "string") {
        const normalizedValue = value.trim();
        return normalizedValue || null;
    }

    try {
        return cloneSerializableValue(value);
    } catch {
        throw new Error(
            "pageInfo must be a structured-cloneable value such as a string, number, boolean, array, or plain object.",
        );
    }
}

function getElementAttributes(element) {
    const safeAttributeNames = [
        "id",
        "class",
        "name",
        "type",
        "role",
        "href",
        "src",
        "alt",
        "title",
        "placeholder",
        "aria-label",
        "aria-labelledby",
        "aria-describedby",
        "data-testid",
    ];

    const attributes = {};

    safeAttributeNames.forEach((attributeName) => {
        const value = element.getAttribute(attributeName);
        if (value !== null && value !== "") {
            attributes[attributeName] = trimText(value, 200);
        }
    });

    return attributes;
}

function buildElementSelector(element) {
    if (!(element instanceof Element)) {
        return null;
    }

    const tagName = element.tagName.toLowerCase();
    const id = element.id ? `#${CSS.escape(element.id)}` : "";
    const classNames = Array.from(element.classList)
        .slice(0, 3)
        .map((className) => `.${CSS.escape(className)}`)
        .join("");

    return `${tagName}${id}${classNames}`;
}

function serializeRect(element) {
    const rect = element.getBoundingClientRect();

    return {
        top: Math.round(rect.top),
        left: Math.round(rect.left),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
    };
}

function serializeElementNode(element, level) {
    return {
        level,
        tagName: element.tagName.toLowerCase(),
        selector: buildElementSelector(element),
        id: element.id || null,
        className: trimText(element.className || "", 200) || null,
        role: element.getAttribute("role") || null,
        name: element.getAttribute("name") || null,
        ariaLabel: element.getAttribute("aria-label") || null,
        text: trimText(element.textContent || "", 200) || null,
        value:
            "value" in element && typeof element.value === "string"
                ? trimText(element.value, 200)
                : null,
        attributes: getElementAttributes(element),
        rect: serializeRect(element),
        html: trimText(element.outerHTML || "", 600),
    };
}

function serializeElementChain(element, depth = DEFAULT_DEPTH) {
    if (!(element instanceof Element)) {
        return null;
    }

    const normalizedDepth = normalizeDepth(depth);
    const chain = [];
    let currentElement = element;
    let level = 0;

    while (currentElement && level < normalizedDepth) {
        chain.push(serializeElementNode(currentElement, level));
        currentElement = currentElement.parentElement;
        level += 1;
    }

    return {
        depth: normalizedDepth,
        chain,
    };
}

function getAllTextContent() {
    const cloneBody = document.body.cloneNode(true);
    const elementsToRemove = cloneBody.querySelectorAll(
        "script, style, noscript, link, meta",
    );

    elementsToRemove.forEach((element) => element.remove());

    return cloneBody.innerText
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function getPageMetadata() {
    return {
        title: document.title,
        url: window.location.href,
        origin: window.location.origin,
        lang: document.documentElement.lang || null,
        viewport: {
            width: window.innerWidth,
            height: window.innerHeight,
            scrollX: window.scrollX,
            scrollY: window.scrollY,
        },
    };
}

function injectStyles() {
    if (document.getElementById("floaty-main-styles")) {
        return;
    }

    const styleElement = document.createElement("style");
    styleElement.id = "floaty-main-styles";
    styleElement.textContent = `
        .floaty-main-root {
            --floaty-button-color: #111827;
            --floaty-window-background: #ffffff;
            --floaty-window-foreground: #111827;
            --floaty-window-toolbar-background: rgba(255, 255, 255, 0.95);
            --floaty-window-border-color: rgba(15, 23, 42, 0.08);
            --floaty-window-shadow: 0 18px 48px rgba(15, 23, 42, 0.18);
            --floaty-window-offset: 20px;
            --floaty-window-gap: 88px;
            --floaty-viewport-width: 100vw;
            --floaty-viewport-height: 100vh;
            all: initial;
            font-family: Arial, sans-serif;
        }

        .floaty-main-root[data-dark="true"] {
            --floaty-window-background: #111827;
            --floaty-window-foreground: #f9fafb;
            --floaty-window-toolbar-background: rgba(17, 24, 39, 0.96);
            --floaty-window-border-color: rgba(255, 255, 255, 0.1);
            --floaty-window-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
        }

        .floaty-main-button,
        .floaty-main-window,
        .floaty-main-window * {
            box-sizing: border-box;
            font-family: inherit;
        }

        .floaty-main-button {
            position: fixed;
            z-index: 2147483645;
            display: flex;
            align-items: center;
            transition: opacity 0.18s ease, transform 0.18s ease;
        }

        .floaty-main-button[data-hidden="true"] {
            opacity: 0;
            pointer-events: none;
            transform: translateY(8px) scale(0.96);
        }

        .floaty-main-button[data-position="bottom-right"] {
            right: var(--floaty-window-offset);
            bottom: var(--floaty-window-offset);
        }

        .floaty-main-button[data-position="bottom-left"] {
            left: var(--floaty-window-offset);
            bottom: var(--floaty-window-offset);
        }

        .floaty-main-button[data-position="top-right"] {
            right: var(--floaty-window-offset);
            top: var(--floaty-window-offset);
        }

        .floaty-main-button[data-position="top-left"] {
            left: var(--floaty-window-offset);
            top: var(--floaty-window-offset);
        }

        .floaty-main-tooltip {
            position: absolute;
            right: calc(100% + 10px);
            max-width: 280px;
            padding: 8px 12px;
            border-radius: 8px;
            background: rgba(17, 24, 39, 0.92);
            color: #ffffff;
            font-size: 12px;
            line-height: 1.4;
            white-space: nowrap;
            opacity: 0;
            transform: translateY(4px);
            pointer-events: none;
            transition: opacity 0.2s ease, transform 0.2s ease;
        }

        .floaty-main-button[data-show-tooltip="true"] .floaty-main-tooltip {
            opacity: 1;
            transform: translateY(0);
        }

        .floaty-main-button[data-position="bottom-left"] .floaty-main-tooltip,
        .floaty-main-button[data-position="top-left"] .floaty-main-tooltip {
            left: calc(100% + 10px);
            right: auto;
        }

        .floaty-main-button-trigger {
            --floaty-trigger-size: 58px;
            --floaty-icon-size: 22px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            min-width: var(--floaty-trigger-size);
            min-height: var(--floaty-trigger-size);
            padding-block: 0;
            padding-inline: calc(1em + var(--floaty-trigger-size) * 0.1073);
            border: none;
            border-radius: 999px;
            background: var(--floaty-button-color);
            color: #ffffff;
            cursor: pointer;
            font-size: 15px;
            font-weight: 700;
            line-height: 1;
            box-shadow: 0 18px 40px rgba(15, 23, 42, 0.24);
            transition: transform 0.12s ease, filter 0.2s ease, box-shadow 0.2s ease;
        }

        .floaty-main-button-trigger:has(.floaty-main-button-icon) {
            padding-inline-start: calc((var(--floaty-trigger-size) - var(--floaty-icon-size)) / 2);
        }

        .floaty-main-button-trigger:has(.floaty-main-button-icon:only-child) {
            padding-inline-end: calc((var(--floaty-trigger-size) - var(--floaty-icon-size)) / 2);
        }

        .floaty-main-button-trigger:hover {
            filter: brightness(1.08);
            box-shadow: 0 22px 44px rgba(15, 23, 42, 0.3);
        }

        .floaty-main-button-trigger:active {
            transform: scale(0.96);
        }

        .floaty-main-button-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: var(--floaty-icon-size);
            height: var(--floaty-icon-size);
            flex: 0 0 auto;
        }

        .floaty-main-button-icon svg {
            width: 100%;
            height: 100%;
            display: block;
            fill: currentColor;
        }

        .floaty-main-button-label {
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }

        .floaty-main-window {
            position: fixed;
            z-index: 2147483644;
            display: none;
            width: var(--floaty-window-width, 520px);
            max-width: calc(var(--floaty-viewport-width, 100vw) - 16px);
            height: var(--floaty-window-height, 420px);
            max-height: calc(var(--floaty-viewport-height, 100vh) - 16px);
            background: var(--floaty-window-background);
            color: var(--floaty-window-foreground);
            border-radius: 24px;
            overflow: hidden;
            box-shadow: var(--floaty-window-shadow);
            border: 1px solid var(--floaty-window-border-color);
        }

        .floaty-main-window[data-visible="true"] {
            display: flex;
            flex-direction: column;
        }

        .floaty-main-window[data-position="bottom-right"] {
            right: var(--floaty-window-offset);
            bottom: calc(var(--floaty-window-gap) + 8px);
        }

        .floaty-main-window[data-position="bottom-left"] {
            left: var(--floaty-window-offset);
            bottom: calc(var(--floaty-window-gap) + 8px);
        }

        .floaty-main-window[data-visible="true"][data-position="bottom-right"] {
            bottom: var(--floaty-window-offset);
        }

        .floaty-main-window[data-visible="true"][data-position="bottom-left"] {
            bottom: var(--floaty-window-offset);
        }

        .floaty-main-window[data-position="top-right"] {
            right: var(--floaty-window-offset);
            top: var(--floaty-window-gap);
        }

        .floaty-main-window[data-position="top-left"] {
            left: var(--floaty-window-offset);
            top: var(--floaty-window-gap);
        }

        .floaty-main-toolbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 14px 18px;
            background: var(--floaty-window-toolbar-background);
            border-bottom: 1px solid var(--floaty-window-border-color);
        }

        .floaty-main-title {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: 14px;
            font-weight: 700;
        }

        .floaty-main-close {
            border: none;
            background: transparent;
            color: inherit;
            cursor: pointer;
            font-size: 18px;
            line-height: 1;
            padding: 4px;
        }

        .floaty-main-frame {
            width: 100%;
            height: 100%;
            border: none;
            background: #ffffff;
            flex: 1;
        }

        @media (max-width: 768px) {
            .floaty-main-button-trigger {
                --floaty-trigger-size: 54px;
                font-size: 14px;
            }

            .floaty-main-window {
                max-width: calc(var(--floaty-viewport-width, 100vw) - 12px);
                max-height: calc(var(--floaty-viewport-height, 100vh) - 12px);
                border-radius: 20px;
            }
        }
    `;
    document.head.appendChild(styleElement);
}

function ensureHtml2Canvas(libraryUrl = DEFAULT_SCREENSHOT_LIBRARY_URL) {
    if (window.html2canvas) {
        return Promise.resolve(window.html2canvas);
    }

    if (cachedHtml2CanvasPromise) {
        return cachedHtml2CanvasPromise;
    }

    cachedHtml2CanvasPromise = new Promise((resolve, reject) => {
        const scriptElement = document.createElement("script");
        scriptElement.src = libraryUrl;
        scriptElement.async = true;
        scriptElement.onload = () => resolve(window.html2canvas);
        scriptElement.onerror = () => reject(new Error("Failed to load html2canvas."));
        document.head.appendChild(scriptElement);
    });

    return cachedHtml2CanvasPromise;
}

function drawPointer(canvas, pointer, { fullPage = false } = {}) {
    if (!pointer || typeof pointer.clientX !== "number" || typeof pointer.clientY !== "number") {
        return;
    }

    const context = canvas.getContext("2d");
    const x = fullPage ? pointer.pageX : pointer.clientX;
    const y = fullPage ? pointer.pageY : pointer.clientY;

    context.save();
    context.translate(x, y);
    context.fillStyle = "#111827";
    context.strokeStyle = "#ffffff";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, 20);
    context.lineTo(6, 14);
    context.lineTo(11, 25);
    context.lineTo(16, 23);
    context.lineTo(11, 12);
    context.lineTo(20, 12);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
}

class FloatyMainController {
    constructor(options) {
        this.options = options;
        this.pageInfo = normalizePageInfo(options.pageInfo);
        this.visible = false;
        this.iframeReady = false;
        this.pendingMessages = [];
        this.lastPointer = null;
        this.lastPointerTarget = null;
        this.lastFocusedElement = null;
        this.boundHandleMessage = this.handleMessage.bind(this);
        this.boundHandlePointerMove = this.handlePointerMove.bind(this);
        this.boundHandleFocusIn = this.handleFocusIn.bind(this);
        this.boundHandleOutsidePointerDown = this.handleOutsidePointerDown.bind(this);
        this.boundToggle = this.toggle.bind(this);
        this.boundClose = this.close.bind(this);
        this.boundHandleIframeLoad = this.handleIframeLoad.bind(this);
        this.boundHandleEscape = this.handleEscape.bind(this);
        this.boundHandleViewportChange = this.handleViewportChange.bind(this);
        this.initialize();
    }

    initialize() {
        injectStyles();
        this.render();
        this.attachEvents();
        this.showTooltip();
        window.FloatyMain = this.getPublicApi();
        window.floaty = window.FloatyMain;
    }

    render() {
        this.root = document.createElement("div");
        this.root.className = "floaty-main-root";
        this.root.dataset.dark = String(Boolean(this.options.dark));
        this.root.style.setProperty("--floaty-button-color", this.options.themeColor);
        this.root.style.setProperty("--floaty-window-width", this.options.windowWidth);
        this.root.style.setProperty("--floaty-window-height", this.options.windowHeight);
        this.updateViewportMetrics();

        if (this.options.windowThemeColor) {
            this.root.style.setProperty(
                "--floaty-window-background",
                this.options.windowThemeColor,
            );
        }

        this.buttonContainer = document.createElement("div");
        this.buttonContainer.className = "floaty-main-button";
        this.buttonContainer.dataset.position = this.options.position;
        this.buttonContainer.dataset.showTooltip = "false";
        this.buttonContainer.dataset.hidden = "false";

        this.tooltip = document.createElement("div");
        this.tooltip.className = "floaty-main-tooltip";
        this.tooltip.textContent = this.options.tooltipText;

        this.button = document.createElement("button");
        this.button.type = "button";
        this.button.className = "floaty-main-button-trigger";
        this.button.setAttribute("aria-haspopup", "dialog");
        this.button.setAttribute("aria-expanded", "false");
        const buttonIcon = createButtonIconElement(this.options.buttonIcon);
        if (buttonIcon) {
            this.button.appendChild(buttonIcon);
        }
        if (this.options.buttonText) {
            this.buttonLabel = document.createElement("span");
            this.buttonLabel.className = "floaty-main-button-label";
            this.buttonLabel.textContent = this.options.buttonText;
            this.button.appendChild(this.buttonLabel);
        }

        this.windowElement = document.createElement("div");
        this.windowElement.className = "floaty-main-window";
        this.windowElement.setAttribute("role", "dialog");
        this.windowElement.setAttribute("aria-label", this.options.windowTitle);
        this.windowElement.dataset.position = this.options.position;
        this.windowElement.dataset.visible = "false";

        this.toolbar = document.createElement("div");
        this.toolbar.className = "floaty-main-toolbar";

        this.titleElement = document.createElement("div");
        this.titleElement.className = "floaty-main-title";
        this.titleElement.textContent = this.options.windowTitle;

        this.closeButton = document.createElement("button");
        this.closeButton.type = "button";
        this.closeButton.className = "floaty-main-close";
        this.closeButton.setAttribute("aria-label", "Close Floaty window");
        this.closeButton.textContent = "×";

        this.iframe = document.createElement("iframe");
        this.iframe.className = "floaty-main-frame";
        this.iframe.title = this.options.windowTitle;
        if (!this.options.loadOnOpen) {
            this.iframe.src = this.buildIframeUrl();
        }
        this.iframe.setAttribute("allow", "clipboard-read; clipboard-write");

        this.toolbar.append(this.titleElement, this.closeButton);
        this.buttonContainer.append(this.tooltip, this.button);
        this.windowElement.append(this.toolbar, this.iframe);
        this.root.append(this.buttonContainer, this.windowElement);
        document.body.appendChild(this.root);
    }

    attachEvents() {
        this.button.addEventListener("click", this.boundToggle);
        this.closeButton.addEventListener("click", this.boundClose);
        this.windowElement.addEventListener("keydown", this.boundHandleEscape);
        this.iframe.addEventListener("load", this.boundHandleIframeLoad);
        window.addEventListener("message", this.boundHandleMessage);
        window.addEventListener("resize", this.boundHandleViewportChange);
        window.visualViewport?.addEventListener("resize", this.boundHandleViewportChange);
        window.visualViewport?.addEventListener("scroll", this.boundHandleViewportChange);
        document.addEventListener("mousemove", this.boundHandlePointerMove, true);
        document.addEventListener("focusin", this.boundHandleFocusIn, true);
        document.addEventListener(
            "pointerdown",
            this.boundHandleOutsidePointerDown,
            true,
        );
    }

    detachEvents() {
        this.button.removeEventListener("click", this.boundToggle);
        this.closeButton.removeEventListener("click", this.boundClose);
        this.windowElement.removeEventListener("keydown", this.boundHandleEscape);
        this.iframeKeyboardDocument?.removeEventListener("keydown", this.boundHandleEscape);
        this.iframeKeyboardDocument = null;
        this.iframe.removeEventListener("load", this.boundHandleIframeLoad);
        window.removeEventListener("message", this.boundHandleMessage);
        window.removeEventListener("resize", this.boundHandleViewportChange);
        window.visualViewport?.removeEventListener("resize", this.boundHandleViewportChange);
        window.visualViewport?.removeEventListener("scroll", this.boundHandleViewportChange);
        document.removeEventListener("mousemove", this.boundHandlePointerMove, true);
        document.removeEventListener("focusin", this.boundHandleFocusIn, true);
        document.removeEventListener(
            "pointerdown",
            this.boundHandleOutsidePointerDown,
            true,
        );
    }

    buildIframeUrl() {
        const targetUrl = resolveUrl(this.options.targetLink);

        if (!targetUrl) {
            return this.options.targetLink;
        }

        targetUrl.searchParams.set("floaty-origin", window.location.origin);
        return targetUrl.href;
    }

    getTargetOrigin() {
        return resolveOrigin(this.options.targetLink);
    }

    getIframeWindow() {
        return this.iframe?.contentWindow || null;
    }

    getViewportMetrics() {
        const viewport = window.visualViewport;
        return {
            width: Math.round(viewport?.width || window.innerWidth || 0),
            height: Math.round(viewport?.height || window.innerHeight || 0),
        };
    }

    updateViewportMetrics() {
        if (!this.root) {
            return;
        }
        const viewport = this.getViewportMetrics();
        this.root.style.setProperty("--floaty-viewport-width", `${viewport.width}px`);
        this.root.style.setProperty("--floaty-viewport-height", `${viewport.height}px`);
    }

    handleViewportChange() {
        this.updateViewportMetrics();
    }

    syncButtonVisibility() {
        if (!this.buttonContainer) {
            return;
        }
        this.buttonContainer.dataset.hidden = String(this.visible);
        this.buttonContainer.inert = this.visible;
        this.button.setAttribute("aria-expanded", String(this.visible));
    }

    getAllowedIframePathname() {
        return resolveUrl(this.options.targetLink)?.pathname || null;
    }

    getIframeLocationHref() {
        try {
            const iframeWindow = this.getIframeWindow();
            return iframeWindow?.location?.href || null;
        } catch {
            return null;
        }
    }

    shouldProxyIframeNavigation(locationHref) {
        if (!locationHref) {
            return false;
        }
        const allowedPathname = this.getAllowedIframePathname();
        const nextUrl = resolveUrl(locationHref);
        if (!allowedPathname || !nextUrl) {
            return false;
        }
        return nextUrl.origin === window.location.origin
            && nextUrl.pathname !== allowedPathname;
    }

    proxyNavigationToHost(locationHref) {
        if (!locationHref) {
            return false;
        }
        window.location.assign(locationHref);
        return true;
    }

    resetIframeToAssistant() {
        if (!this.iframe) {
            return;
        }
        const assistantUrl = this.buildIframeUrl();
        if (this.iframe.src !== assistantUrl) {
            this.iframe.src = assistantUrl;
        }
    }

    postMessage(message, { queueUntilReady = false } = {}) {
        const iframeWindow = this.getIframeWindow();
        const targetOrigin = this.getTargetOrigin();

        if (!iframeWindow || !targetOrigin) {
            return false;
        }

        if (queueUntilReady && !this.iframeReady) {
            this.pendingMessages.push(message);
            return false;
        }

        iframeWindow.postMessage(message, targetOrigin);
        return true;
    }

    flushPendingMessages() {
        if (!this.iframeReady || this.pendingMessages.length === 0) {
            return;
        }

        const messages = [...this.pendingMessages];
        this.pendingMessages = [];
        messages.forEach((message) => this.postMessage(message));
    }

    handleIframeLoad() {
        this.iframeKeyboardDocument?.removeEventListener("keydown", this.boundHandleEscape);
        this.iframeKeyboardDocument = this.iframe.contentDocument;
        this.iframeKeyboardDocument?.addEventListener("keydown", this.boundHandleEscape);
        this.iframeReady = false;
        const currentLocationHref = this.getIframeLocationHref();
        if (this.shouldProxyIframeNavigation(currentLocationHref)) {
            this.resetIframeToAssistant();
            this.proxyNavigationToHost(currentLocationHref);
        }
    }

    handleEscape(event) {
        if (!this.visible || event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.close();
    }

    handlePointerMove(event) {
        if (this.root.contains(event.target)) {
            return;
        }

        this.lastPointer = {
            clientX: event.clientX,
            clientY: event.clientY,
            pageX: event.pageX,
            pageY: event.pageY,
        };

        this.lastPointerTarget = document.elementFromPoint(
            event.clientX,
            event.clientY,
        ) || event.target;
    }

    handleFocusIn(event) {
        if (this.root.contains(event.target)) {
            return;
        }

        if (event.target instanceof Element) {
            this.lastFocusedElement = event.target;
        }
    }

    handleOutsidePointerDown(event) {
        if (!this.visible || !this.options.closeOnOutsideClick) {
            return;
        }

        const path = event.composedPath();
        if (!path.includes(this.windowElement) && !path.includes(this.buttonContainer)) {
            this.close();
        }
    }

    handleMessage(event) {
        const iframeWindow = this.getIframeWindow();
        const targetOrigin = this.getTargetOrigin();

        if (!iframeWindow || !targetOrigin) {
            return;
        }

        if (event.source !== iframeWindow || event.origin !== targetOrigin) {
            return;
        }

        if (event.data?.type === "nfirco-assistant:navigate") {
            const targetUrl = typeof event.data?.payload?.url === "string"
                ? event.data.payload.url
                : "";
            if (targetUrl) {
                this.close();
                this.proxyNavigationToHost(targetUrl);
            }
            return;
        }

        if (!isFloatyEnvelope(event.data)) {
            return;
        }

        if (event.data.type === "event" && event.data.action === "window:dismiss") {
            if (document.activeElement === this.iframe) this.close();
            return;
        }

        if (event.data.type === "event" && event.data.action === "ready") {
            this.iframeReady = true;
            this.flushPendingMessages();
            return;
        }

        if (event.data.type === "request") {
            this.handleRequest(event.data);
        }
    }

    async handleRequest(message) {
        try {
            const payload = await this.resolveRequest(message.action, message.payload || {});
            this.postMessage(
                createEnvelope({
                    source: "floaty-main",
                    target: "floaty-slave",
                    type: "response",
                    action: message.action,
                    requestId: message.requestId,
                    payload,
                    success: true,
                }),
            );
        } catch (error) {
            this.postMessage(
                createEnvelope({
                    source: "floaty-main",
                    target: "floaty-slave",
                    type: "response",
                    action: message.action,
                    requestId: message.requestId,
                    payload: null,
                    success: false,
                    error: {
                        message: error instanceof Error ? error.message : String(error),
                    },
                }),
            );
        }
    }

    async resolveRequest(action, payload) {
        switch (action) {
            case "page:getText":
                return this.buildPageTextPayload();
            case "page:getFocusContext":
                return this.getFocusContext(payload);
            case "page:getPointerContext":
                return this.getPointerContext(payload);
            case "page:getInteractionContext":
                return this.getInteractionContext(payload);
            case "page:getScreenshot":
                return this.captureScreenshot(payload);
            case "page:getAISnapshot":
                return this.getAISnapshot(payload);
            default:
                throw new Error(`Unsupported action: ${action}`);
        }
    }

    buildPageTextPayload() {
        return {
            text: getAllTextContent(),
            page: getPageMetadata(),
            pageInfo: this.getPageInfo(),
        };
    }

    getFocusContext(payload = {}) {
        const depth = normalizeDepth(payload.depth, DEFAULT_DEPTH);
        const activeElement = document.activeElement instanceof Element
            ? document.activeElement
            : null;
        const targetElement = activeElement
            && activeElement !== this.iframe
            && !this.root.contains(activeElement)
            ? activeElement
            : this.lastFocusedElement;

        return {
            page: getPageMetadata(),
            focus: serializeElementChain(targetElement, depth),
        };
    }

    getPointerContext(payload = {}) {
        const depth = normalizeDepth(payload.depth, DEFAULT_DEPTH);
        const pointer = this.lastPointer;
        const hoveredElement = pointer
            ? document.elementFromPoint(pointer.clientX, pointer.clientY)
                || this.lastPointerTarget
            : this.lastPointerTarget;
        const targetElement = hoveredElement && !this.root.contains(hoveredElement)
            ? hoveredElement
            : this.lastPointerTarget;

        return {
            page: getPageMetadata(),
            pointer,
            hovered: serializeElementChain(targetElement, depth),
        };
    }

    getInteractionContext(payload = {}) {
        const depth = normalizeDepth(payload.depth, DEFAULT_DEPTH);
        const pointerContext = this.getPointerContext({ depth });

        return {
            page: getPageMetadata(),
            focus: this.getFocusContext({ depth }).focus,
            pointer: pointerContext.pointer,
            hovered: pointerContext.hovered,
        };
    }

    async captureScreenshot(payload = {}) {
        const includePointer = payload.includePointer !== false;
        const fullPage = Boolean(payload.fullPage);
        const format = payload.format === "image/jpeg" ? "image/jpeg" : "image/png";
        const quality = typeof payload.quality === "number" ? payload.quality : 0.92;
        const scale = typeof payload.scale === "number" ? payload.scale : 1;
        const html2canvas = await ensureHtml2Canvas(
            payload.libraryUrl || this.options.screenshotLibraryUrl,
        );
        const documentElement = document.documentElement;
        const pageWidth = Math.max(
            documentElement.scrollWidth,
            document.body.scrollWidth,
            window.innerWidth,
        );
        const pageHeight = Math.max(
            documentElement.scrollHeight,
            document.body.scrollHeight,
            window.innerHeight,
        );
        const previousVisibility = this.root.style.visibility;

        this.root.style.visibility = "hidden";

        try {
            const canvas = await html2canvas(document.body, {
                useCORS: true,
                allowTaint: true,
                logging: false,
                backgroundColor: "#ffffff",
                scale,
                x: fullPage ? 0 : window.scrollX,
                y: fullPage ? 0 : window.scrollY,
                width: fullPage ? pageWidth : window.innerWidth,
                height: fullPage ? pageHeight : window.innerHeight,
                windowWidth: pageWidth,
                windowHeight: pageHeight,
                scrollX: 0,
                scrollY: 0,
            });

            if (includePointer) {
                drawPointer(canvas, this.lastPointer, { fullPage });
            }

            return {
                format,
                fullPage,
                includePointer,
                cursorIncluded: includePointer,
                note: includePointer
                    ? "Pointer is rendered as a simulated overlay based on the latest tracked mouse position."
                    : null,
                width: canvas.width,
                height: canvas.height,
                dataUrl: canvas.toDataURL(format, quality),
                page: getPageMetadata(),
                pointer: this.lastPointer,
            };
        } finally {
            this.root.style.visibility = previousVisibility;
        }
    }

    async getAISnapshot(payload = {}) {
        const depth = normalizeDepth(payload.depth, DEFAULT_DEPTH);
        const includeScreenshot = Boolean(payload.includeScreenshot);
        const interaction = this.getInteractionContext({ depth });
        const snapshot = {
            ...interaction,
            text: getAllTextContent(),
            pageInfo: this.getPageInfo(),
        };

        if (includeScreenshot) {
            snapshot.screenshot = await this.captureScreenshot(payload.screenshot || {});
        }

        return snapshot;
    }

    sendEventToSlave(action, payload = null) {
        return this.postMessage(
            createEnvelope({
                source: "floaty-main",
                target: "floaty-slave",
                type: "event",
                action,
                payload,
            }),
            { queueUntilReady: true },
        );
    }

    syncPageText() {
        return this.sendEventToSlave("page:text", this.buildPageTextPayload());
    }

    setPageInfo(value) {
        this.pageInfo = normalizePageInfo(value);
        return this.getPageInfo();
    }

    getPageInfo() {
        return this.pageInfo === null ? null : cloneSerializableValue(this.pageInfo);
    }

    showTooltip() {
        this.buttonContainer.dataset.showTooltip = "true";
        window.setTimeout(() => {
            if (this.buttonContainer) {
                this.buttonContainer.dataset.showTooltip = "false";
            }
        }, 2000);
    }

    open() {
        const wasVisible = this.visible;
        if (!this.iframe.hasAttribute("src")) {
            this.resetIframeToAssistant();
        }
        this.visible = true;
        this.windowElement.dataset.visible = "true";
        this.syncButtonVisibility();
        this.updateViewportMetrics();
        if (!wasVisible) {
            this.closeButton.focus({ preventScroll: true });
        }
        this.syncPageText();
        return true;
    }

    close() {
        const restoreFocus = this.visible && this.windowElement.contains(document.activeElement);
        this.visible = false;
        this.windowElement.dataset.visible = "false";
        this.syncButtonVisibility();
        if (restoreFocus) {
            this.button.focus({ preventScroll: true });
        }
        return false;
    }

    toggle() {
        return this.visible ? this.close() : this.open();
    }

    getState() {
        return {
            visible: this.visible,
            iframeReady: this.iframeReady,
            position: this.options.position,
            dark: this.options.dark,
            targetLink: this.options.targetLink,
            pointerTracked: Boolean(this.lastPointer),
            hasPageInfo: this.pageInfo !== null,
        };
    }

    destroy() {
        this.detachEvents();
        this.root?.remove();

        if (window.FloatyMain === this.publicApi) {
            delete window.FloatyMain;
        }
        if (window.floaty === this.publicApi) {
            delete window.floaty;
        }
    }

    getPublicApi() {
        if (this.publicApi) {
            return this.publicApi;
        }

        this.publicApi = {
            version: FLOATY_VERSION,
            open: () => this.open(),
            close: () => this.close(),
            toggle: () => this.toggle(),
            syncPageText: () => this.syncPageText(),
            setPageInfo: (value) => this.setPageInfo(value),
            getPageInfo: () => this.getPageInfo(),
            sendEvent: (action, payload) => this.sendEventToSlave(action, payload),
            getState: () => this.getState(),
            getFocusContext: (options) => this.getFocusContext(options),
            getPointerContext: (options) => this.getPointerContext(options),
            getInteractionContext: (options) => this.getInteractionContext(options),
            captureScreenshot: (options) => this.captureScreenshot(options),
            getAISnapshot: (options) => this.getAISnapshot(options),
            destroy: () => this.destroy(),
            elements: {
                root: this.root,
                button: this.button,
                window: this.windowElement,
                iframe: this.iframe,
            },
        };

        return this.publicApi;
    }
}

function buildOptionsFromScript() {
    return {
        themeColor: getConfigValue("theme-color", "#111827"),
        buttonText: getConfigValue("button-text", "💬"),
        buttonIcon: getConfigValue("button-icon", ""),
        tooltipText: getConfigValue("tooltip-text", "点击这里打开悬浮窗口"),
        windowWidth: getConfigValue("window-width", "520px"),
        windowHeight: getConfigValue("window-height", "420px"),
        windowTitle: getConfigValue("window-title", "FloatyJS"),
        windowThemeColor: getConfigValue("window-theme-color", ""),
        targetLink: getConfigValue("target-link", "/"),
        loadOnOpen: getBooleanConfigValue("load-on-open", false),
        position: normalizePosition(getConfigValue("position", DEFAULT_POSITION)),
        dark: getBooleanConfigValue("dark", false),
        closeOnOutsideClick: getBooleanConfigValue("close-on-outside-click", true),
        pageInfo: getConfigValue("page-info", null),
        screenshotLibraryUrl: getConfigValue(
            "screenshot-library-url",
            DEFAULT_SCREENSHOT_LIBRARY_URL,
        ),
    };
}

function initializeFloatyMain() {
    if (window.FloatyMain && window.FloatyMain.version === FLOATY_VERSION) {
        return window.FloatyMain;
    }

    const controller = new FloatyMainController(buildOptionsFromScript());
    return controller.getPublicApi();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeFloatyMain, {
        once: true,
    });
} else {
    initializeFloatyMain();
}

export { initializeFloatyMain };

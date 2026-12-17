import { consumeLoginPending, inBase44Editor } from "@/lib/loginIntent";

const isNode = typeof window === 'undefined';
const windowObj = isNode ? { localStorage: new Map() } : window;
const storage = windowObj.localStorage;

const toSnakeCase = (str) => {
	return str.replace(/([A-Z])/g, '_$1').toLowerCase();
}

const readUrlParam = (paramName, { removeFromUrl = false } = {}) => {
	const urlParams = new URLSearchParams(window.location.search);
	const value = urlParams.get(paramName);
	if (removeFromUrl && urlParams.has(paramName)) {
		urlParams.delete(paramName);
		const newUrl = `${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ""}${window.location.hash}`;
		window.history.replaceState({}, document.title, newUrl);
	}
	return value;
}

// Resolve a bootstrap parameter.
//
// Security: values in the page URL are only honored when `trustUrl` says so.
// Otherwise a crafted link could repoint the app at another backend
// (app_base_url), pin it to an old functions build (functions_version) or
// plant an attacker's session (access_token). Untrusted URL values are dropped
// from the address bar and never stored.
// Parameters that must never be taken from an untrusted link.
const SENSITIVE = ['app_id', 'app_base_url', 'functions_version'];

const getAppParamValue = (paramName, { defaultValue = undefined, trustUrl = false, validate = () => true } = {}) => {
	if (isNode) {
		return defaultValue;
	}
	const storageKey = `base44_${toSnakeCase(paramName)}`;
	const searchParam = readUrlParam(paramName, { removeFromUrl: paramName === 'access_token' || (!trustUrl && SENSITIVE.includes(paramName)) });
	if (searchParam && trustUrl && validate(searchParam)) {
		storage.setItem(storageKey, searchParam);
		return searchParam;
	}
	if (defaultValue) {
		storage.setItem(storageKey, defaultValue);
		return defaultValue;
	}
	const storedValue = storage.getItem(storageKey);
	if (storedValue && validate(storedValue)) {
		return storedValue;
	}
	if (storedValue) storage.removeItem(storageKey);
	return null;
}

const isAppId = (v) => /^[a-f0-9]{24}$/i.test(v);
const isFunctionsVersion = (v) => /^[\w.-]{1,64}$/.test(v);
const isBase44Url = (v) => {
	try {
		const u = new URL(v);
		return u.protocol === 'https:' && (u.origin === window.location.origin || /(^|\.)base44\.(app|com)$/.test(u.hostname));
	} catch {
		return false;
	}
};

const getAppParams = () => {
	const editor = inBase44Editor();
	if (new URLSearchParams(window.location.search).get('clear_access_token') === 'true') {
		storage.removeItem('base44_access_token');
		storage.removeItem('token');
	}
	readUrlParam('clear_access_token', { removeFromUrl: true });

	// A token in the URL is accepted only right after this tab started a sign-in
	// (see loginIntent.js), or inside the Base44 editor preview.
	const hasUrlToken = Boolean(new URLSearchParams(window.location.search).get('access_token'));
	const acceptUrlToken = hasUrlToken && (editor || consumeLoginPending());

	const appId = getAppParamValue("app_id", { defaultValue: import.meta.env.VITE_BASE44_APP_ID, trustUrl: editor, validate: isAppId });
	const token = getAppParamValue("access_token", { trustUrl: acceptUrlToken });
	const functionsVersion = getAppParamValue("functions_version", { defaultValue: import.meta.env.VITE_BASE44_FUNCTIONS_VERSION, trustUrl: editor, validate: isFunctionsVersion });
	const appBaseUrl = getAppParamValue("app_base_url", { defaultValue: import.meta.env.VITE_BASE44_APP_BASE_URL, trustUrl: editor, validate: isBase44Url });
	// Read last, so the return address never carries the parameters removed above.
	const fromUrl = getAppParamValue("from_url", { defaultValue: window.location.href });
	return { appId, token, fromUrl, functionsVersion, appBaseUrl };
}


export const appParams = {
	...getAppParams()
}

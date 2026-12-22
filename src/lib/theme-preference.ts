export type Theme = 'light' | 'dark';

export function syncThemeColor(theme: Theme) {
	// Explicit theme choices override the device preference for both media variants.
	for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
		meta.setAttribute('content', theme === 'dark' ? '#181e27' : '#f8efd9');
	}
}

export function applyTheme(theme: Theme) {
	document.documentElement.dataset.theme = theme;
	syncThemeColor(theme);
	try {
		localStorage.setItem('theme', theme);
	} catch {
		// Storage may be unavailable even when the page can change theme.
	}
}

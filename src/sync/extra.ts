import { renderTemplate, type TemplateVariables } from './filename';
import { isManagedKey, type Properties } from './properties';

const KEY = /^[A-Za-z_][\w-]*$/;

/**
 * Reads the extra properties setting: one `key: template` per line. Empty lines, lines
 * starting with `#`, invalid keys and keys the plugin already owns are ignored.
 */
export function parseExtraProperties(text: string): [string, string][] {
	const entries: [string, string][] = [];
	const seen = new Set<string>();
	for (const raw of text.split('\n')) {
		const line = raw.trim();
		if (line === '' || line.startsWith('#')) continue;
		const colon = line.indexOf(':');
		if (colon < 1) continue;
		const key = line.slice(0, colon).trim();
		if (!KEY.test(key) || isManagedKey(key) || seen.has(key)) continue;
		seen.add(key);
		entries.push([key, line.slice(colon + 1).trim()]);
	}
	return entries;
}

/**
 * Renders the extra properties for one document. The document text is never available
 * here, and a template that renders to nothing leaves its property out.
 */
export function buildExtraProperties(text: string, variables: TemplateVariables): Properties {
	const properties: Properties = {};
	const safe = { ...variables, content: '' };
	for (const [key, template] of parseExtraProperties(text)) {
		const value = renderTemplate(template, safe).trim();
		if (value !== '') properties[key] = value;
	}
	return properties;
}

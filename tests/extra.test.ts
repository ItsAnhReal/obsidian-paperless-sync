import { describe, expect, it } from 'vitest';
import { buildExtraProperties, parseExtraProperties } from '../src/sync/extra';

describe('parseExtraProperties', () => {
	it('reads key: template lines and skips comments, bad keys, duplicates and owned keys', () => {
		const text = [
			'source: paperless',
			'',
			'# a comment',
			'source_link: {{url}}',
			'no colon here',
			': empty key',
			'bad key: x',
			'paperless_title: overwritten?',
			'source: twice',
			'path: a: b',
		].join('\n');
		expect(parseExtraProperties(text)).toEqual([
			['source', 'paperless'],
			['source_link', '{{url}}'],
			['path', 'a: b'],
		]);
	});
});

describe('buildExtraProperties', () => {
	it('renders templates, leaves out empty values and never uses the document text', () => {
		const variables = { url: 'https://p.test/documents/1/details', storage_path: '', content: 'secret text', title: 'Brief' };
		expect(
			buildExtraProperties('link: {{url}}\npath: {{storage_path}}\ntext: {{content}}\nname: {{title}}', variables),
		).toEqual({ link: 'https://p.test/documents/1/details', name: 'Brief' });
	});
});

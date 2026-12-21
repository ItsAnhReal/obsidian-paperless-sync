import { describe, expect, it } from 'vitest';
import { PaperlessClient, type HttpGet } from '../src/paperless/client';
import { runSync, type SyncOptions, type SyncResult } from '../src/sync/engine';
import {
	createFakeServer,
	DEFAULT_OPTIONS,
	FakeVault,
	makeDocument,
	SERVER,
	TOKEN,
	type FakeServer,
} from './helpers';
import { CONTENT_START, renderContentSection } from '../src/sync/content';

function setup(): { server: FakeServer; vault: FakeVault; sync: (options?: Partial<SyncOptions>) => Promise<SyncResult> } {
	const server = createFakeServer({
		documents: [
			makeDocument({ id: 1, title: 'Mietvertrag', correspondent: 5, tags: [1] }),
			makeDocument({ id: 2, title: 'Stromrechnung', created: '2024-02-01' }),
		],
		tags: [{ id: 1, name: 'Wohnung' }],
		correspondents: [{ id: 5, name: 'Hausverwaltung' }],
	});
	const vault = new FakeVault();
	const sync = (options: Partial<SyncOptions> = {}) =>
		runSync(new PaperlessClient(SERVER, TOKEN, server.httpGet), vault, { ...DEFAULT_OPTIONS, ...options });
	return { server, vault, sync };
}

describe('runSync', () => {
	it('creates one note per document', async () => {
		const { vault, sync } = setup();
		const result = await sync();

		expect(result).toMatchObject({ documents: 2, created: 2, updated: 0, unchanged: 0, missing: 0, complete: true });
		expect(result.failures).toEqual([]);
		expect([...vault.notes.keys()]).toEqual([
			'Paperless/2024-01-15 Mietvertrag.md',
			'Paperless/2024-02-01 Stromrechnung.md',
		]);
		const note = vault.get('Paperless/2024-01-15 Mietvertrag.md');
		expect(note.properties).toEqual({
			paperless_id: 1,
			paperless_title: 'Mietvertrag',
			paperless_url: 'https://paperless.test/documents/1/details',
			paperless_correspondent: 'Hausverwaltung',
			paperless_tags: ['Wohnung'],
			paperless_created: '2024-01-15',
			paperless_added: '2024-01-16',
		});
		expect(note.body).toBe('[Open in Paperless](https://paperless.test/documents/1/details)\n');
	});

	it('writes nothing when nothing changed', async () => {
		const { vault, sync } = setup();
		await sync();
		const writes = vault.writes;
		const result = await sync();

		expect(result).toMatchObject({ created: 0, updated: 0, unchanged: 2, missing: 0 });
		expect(vault.writes).toBe(writes);
	});

	it('updates properties but keeps path, body and properties of the user', async () => {
		const { server, vault, sync } = setup();
		await sync();
		const path = 'Paperless/2024-01-15 Mietvertrag.md';
		const note = vault.get(path);
		note.body = 'My own notes.\n';
		note.properties.status = 'reviewed';

		server.state.documents[0] = makeDocument({ id: 1, title: 'Mietvertrag Hauptstraße', tags: [1] });
		server.state.tags[0] = { id: 1, name: 'Wohnen' };
		const result = await sync();

		expect(result).toMatchObject({ created: 0, updated: 1, unchanged: 1 });
		expect(vault.get(path).body).toBe('My own notes.\n');
		expect(vault.get(path).properties).toMatchObject({
			status: 'reviewed',
			paperless_title: 'Mietvertrag Hauptstraße',
			paperless_tags: ['Wohnen'],
		});
		expect(vault.get(path).properties).not.toHaveProperty('paperless_correspondent');
	});

	it('finds notes by ID after they were moved or renamed', async () => {
		const { server, vault, sync } = setup();
		await sync();
		vault.move('Paperless/2024-01-15 Mietvertrag.md', 'Wohnung/Vertrag.md');
		server.state.documents[0] = makeDocument({ id: 1, title: 'Neuer Titel' });
		const result = await sync();

		expect(result).toMatchObject({ created: 0, updated: 1 });
		expect(vault.notes.size).toBe(2);
		expect(vault.get('Wohnung/Vertrag.md').properties.paperless_title).toBe('Neuer Titel');
	});

	it('flags notes of removed documents once and clears the flag when they return', async () => {
		const { server, vault, sync } = setup();
		await sync();
		const removed = server.state.documents.shift();
		const path = 'Paperless/2024-01-15 Mietvertrag.md';

		expect(await sync()).toMatchObject({ documents: 1, missing: 1, updated: 0 });
		expect(vault.get(path).properties.paperless_missing).toBe(true);
		expect(vault.notes.size).toBe(2);

		const writes = vault.writes;
		expect(await sync()).toMatchObject({ missing: 0 });
		expect(vault.writes).toBe(writes);

		if (removed !== undefined) server.state.documents.push(removed);
		expect(await sync()).toMatchObject({ updated: 1, missing: 0 });
		expect(vault.get(path).properties).not.toHaveProperty('paperless_missing');
	});

	it('does not flag anything when the document list is incomplete', async () => {
		const { server, vault, sync } = setup();
		await sync();
		server.state.documents.shift();
		server.state.reportedDocumentCount = 2;
		const result = await sync();

		expect(result).toMatchObject({ complete: false, missing: 0 });
		expect(vault.get('Paperless/2024-01-15 Mietvertrag.md').properties).not.toHaveProperty('paperless_missing');
	});

	it('appends the document ID when the file name is taken', async () => {
		const { server, vault, sync } = setup();
		server.state.documents.push(makeDocument({ id: 3, title: 'Mietvertrag' }));
		vault.notes.set('Paperless/2024-02-01 Stromrechnung.md', { properties: {}, body: 'Unrelated note.\n' });
		const result = await sync();

		expect(result.created).toBe(3);
		expect([...vault.notes.keys()].sort()).toEqual([
			'Paperless/2024-01-15 Mietvertrag (3).md',
			'Paperless/2024-01-15 Mietvertrag.md',
			'Paperless/2024-02-01 Stromrechnung (2).md',
			'Paperless/2024-02-01 Stromrechnung.md',
		]);
		expect(vault.get('Paperless/2024-02-01 Stromrechnung.md').body).toBe('Unrelated note.\n');
	});

	it('reports duplicate notes and keeps all of them up to date', async () => {
		const { server, vault, sync } = setup();
		await sync();
		vault.notes.set('Copy.md', { properties: { paperless_id: 1, paperless_title: 'stale' }, body: '' });
		server.state.documents[0] = makeDocument({ id: 1, title: 'Changed' });
		const result = await sync();

		expect(result.duplicateIds).toEqual([1]);
		expect(result.updated).toBe(1);
		expect(vault.get('Copy.md').properties.paperless_title).toBe('Changed');
		expect(vault.get('Paperless/2024-01-15 Mietvertrag.md').properties.paperless_title).toBe('Changed');
	});

	it('records a failed document and continues with the rest', async () => {
		const { vault, sync } = setup();
		vault.failCreateFor = (path) => path.includes('Mietvertrag');
		const result = await sync();

		expect(result.created).toBe(1);
		expect(result.failures).toHaveLength(1);
		expect(result.failures[0]?.documentId).toBe(1);
		expect(vault.notes.size).toBe(1);
	});

	it('requests document text only for new notes and only when the note template uses it', async () => {
		const { server, vault, sync } = setup();
		server.state.documents = [
			makeDocument({ id: 1, title: 'Brief', content: 'Sehr geehrte Damen und Herren' }),
			makeDocument({ id: 2, title: 'Antwort', content: 'Vielen Dank' }),
		];
		const asksForText = (): boolean =>
			server.requests.some((request) => request.url.searchParams.get('fields')?.includes('content'));
		await sync();
		expect(asksForText()).toBe(false);

		vault.notes.delete('Paperless/2024-01-15 Brief.md');
		server.requests.length = 0;
		await sync({ noteTemplate: '{{content}}' });
		expect(vault.get('Paperless/2024-01-15 Brief.md').body).toBe('Sehr geehrte Damen und Herren\n');
		const textRequests = server.requests.filter((request) =>
			request.url.searchParams.get('fields')?.includes('content'),
		);
		expect(textRequests.map((request) => request.url.searchParams.get('id__in'))).toEqual(['1']);

		server.requests.length = 0;
		await sync({ noteTemplate: '{{content}}' });
		expect(asksForText()).toBe(false);
	});

	it('syncs the text of documents with the content tag only, and removes it with the tag', async () => {
		const { server, vault, sync } = setup();
		server.state.tags.push({ id: 9, name: 'obs-sync' });
		server.state.documents = [
			makeDocument({ id: 1, title: 'Brief', tags: [9], content: 'Sehr geehrte Damen und Herren' }),
			makeDocument({ id: 2, title: 'Steuer', content: 'Geheim' }),
		];
		const options = { contentMode: 'tagged', contentTag: 'obs-sync' } as const;
		await sync(options);
		const brief = 'Paperless/2024-01-15 Brief.md';
		const steuer = 'Paperless/2024-01-15 Steuer.md';
		expect(vault.get(brief).body).toBe(
			'[Open in Paperless](https://paperless.test/documents/1/details)\n\n' +
				`${renderContentSection('Sehr geehrte Damen und Herren') ?? ''}\n`,
		);
		expect(vault.get(steuer).body).not.toContain('Geheim');
		const textRequests = server.requests.filter((request) =>
			request.url.searchParams.get('fields')?.includes('content'),
		);
		expect(textRequests.map((request) => request.url.searchParams.get('id__in'))).toEqual(['1']);

		const writes = vault.writes;
		expect(await sync(options)).toMatchObject({ updated: 0, unchanged: 2 });
		expect(vault.writes).toBe(writes);

		vault.get(brief).body += 'My own notes.\n';
		server.state.documents[0] = makeDocument({ id: 1, title: 'Brief', tags: [9], content: 'Neuer Text' });
		expect(await sync(options)).toMatchObject({ updated: 1, unchanged: 1 });
		expect(vault.get(brief).body).toContain('> Neuer Text');
		expect(vault.get(brief).body).toContain('My own notes.');

		server.state.documents[0] = makeDocument({ id: 1, title: 'Brief', tags: [], content: 'Neuer Text' });
		expect(await sync(options)).toMatchObject({ updated: 1 });
		expect(vault.get(brief).body).toBe(
			'[Open in Paperless](https://paperless.test/documents/1/details)\nMy own notes.\n',
		);
	});

	it('syncs the text of all documents in the all mode and removes it when off', async () => {
		const { server, vault, sync } = setup();
		server.state.documents = [
			makeDocument({ id: 1, title: 'Brief', content: 'Hallo' }),
			makeDocument({ id: 2, title: 'Leer', content: '' }),
		];
		await sync({ contentMode: 'all', contentTag: 'ignored' });
		const brief = 'Paperless/2024-01-15 Brief.md';
		expect(vault.get(brief).body).toContain('> Hallo');
		expect(vault.get('Paperless/2024-01-15 Leer.md').body).not.toContain(CONTENT_START);

		expect(await sync({ contentMode: 'off' })).toMatchObject({ updated: 1, unchanged: 1 });
		expect(vault.get(brief).body).toBe('[Open in Paperless](https://paperless.test/documents/1/details)\n');
		const writes = vault.writes;
		expect(await sync({ contentMode: 'off' })).toMatchObject({ updated: 0, unchanged: 2 });
		expect(vault.writes).toBe(writes);
	});

	it('downloads the text again only when the document changed', async () => {
		const { server, vault, sync } = setup();
		server.state.documents = [
			makeDocument({ id: 1, title: 'Brief', content: 'Hallo', modified: '2024-01-16T10:00:00Z' }),
			makeDocument({ id: 2, title: 'Notiz', content: 'Text', modified: '2024-01-16T10:00:00Z' }),
		];
		const textRequests = (): (string | null)[] =>
			server.requests
				.filter((request) => request.url.searchParams.get('fields')?.includes('content'))
				.map((request) => request.url.searchParams.get('id__in'));
		await sync({ contentMode: 'all' });
		expect(textRequests()).toEqual(['1,2']);

		server.requests.length = 0;
		const writes = vault.writes;
		expect(await sync({ contentMode: 'all' })).toMatchObject({ updated: 0, unchanged: 2 });
		expect(textRequests()).toEqual([]);
		expect(vault.writes).toBe(writes);

		server.requests.length = 0;
		server.state.documents[0] = makeDocument({ id: 1, title: 'Brief', content: 'Neu', modified: '2024-02-01T08:00:00Z' });
		expect(await sync({ contentMode: 'all' })).toMatchObject({ updated: 1, unchanged: 1 });
		expect(textRequests()).toEqual(['1']);
		expect(vault.get('Paperless/2024-01-15 Brief.md').body).toContain('> Neu');
	});

	it('leaves document text sections alone in the tagged mode without a tag', async () => {
		const { server, vault, sync } = setup();
		server.state.documents = [makeDocument({ id: 1, title: 'Brief', content: 'Text' })];
		await sync({ contentMode: 'all' });
		const body = vault.get('Paperless/2024-01-15 Brief.md').body;

		expect(await sync({ contentMode: 'tagged', contentTag: ' ' })).toMatchObject({ updated: 0 });
		expect(vault.get('Paperless/2024-01-15 Brief.md').body).toBe(body);
	});

	it('leaves document text sections alone when the tags cannot be read', async () => {
		const { server, vault, sync } = setup();
		server.state.tags.push({ id: 9, name: 'obs-sync' });
		server.state.documents = [makeDocument({ id: 1, title: 'Brief', tags: [9], content: 'Text' })];
		await sync({ contentMode: 'tagged', contentTag: 'obs-sync' });
		const body = vault.get('Paperless/2024-01-15 Brief.md').body;
		expect(body).toContain('> Text');

		server.state.forbidden = ['/api/tags/'];
		await sync({ contentMode: 'tagged', contentTag: 'obs-sync' });
		expect(vault.get('Paperless/2024-01-15 Brief.md').body).toBe(body);
	});

	it('does not flag a document that slipped between pages while the list was fetched', async () => {
		const server = createFakeServer({
			documents: Array.from({ length: 150 }, (_, index) => makeDocument({ id: index + 1 })),
		});
		const vault = new FakeVault();
		await runSync(new PaperlessClient(SERVER, TOKEN, server.httpGet), vault, DEFAULT_OPTIONS);

		// After the first page, document 5 is deleted and document 151 is added, so document
		// 101 moves to the first page and is not part of the listing.
		const httpGet: HttpGet = async (url, headers) => {
			const response = await server.httpGet(url, headers);
			const params = new URL(url).searchParams;
			if (params.get('ordering') === 'id' && params.get('page') === '1') {
				server.state.documents = server.state.documents.filter((document) => document.id !== 5);
				server.state.documents.push(makeDocument({ id: 151 }));
			}
			return response;
		};
		const result = await runSync(new PaperlessClient(SERVER, TOKEN, httpGet), vault, DEFAULT_OPTIONS);

		expect(result).toMatchObject({ complete: true, missing: 0 });
		const flagged = [...vault.notes.values()].filter((note) => note.properties.paperless_missing === true);
		expect(flagged).toEqual([]);
	});

	it('keeps properties from lists the user may not read and reports them', async () => {
		const { server, vault, sync } = setup();
		await sync();
		const path = 'Paperless/2024-01-15 Mietvertrag.md';
		server.state.forbidden = ['/api/tags/', '/api/correspondents/'];
		server.state.documents[0] = makeDocument({ id: 1, title: 'Mietvertrag neu', correspondent: 5, tags: [1] });
		const result = await sync();

		expect(result.unavailable).toEqual(['correspondents', 'tags']);
		expect(result.updated).toBe(1);
		expect(vault.get(path).properties).toMatchObject({
			paperless_title: 'Mietvertrag neu',
			paperless_correspondent: 'Hausverwaltung',
			paperless_tags: ['Wohnung'],
		});
	});

	it('records a document whose properties cannot be built and continues', async () => {
		const { server, vault, sync } = setup();
		server.state.correspondents = [{ id: 5, name: null as unknown as string }];
		const result = await sync({ linkMetadata: true });

		expect(result.failures.map((failure) => failure.documentId)).toEqual([1]);
		expect(result.created).toBe(1);
		expect(vault.notes.size).toBe(1);
	});

	it('uses the configured folder, file name template and link options', async () => {
		const { vault, sync } = setup();
		await sync({
			folder: 'Archive/Docs',
			fileNameTemplate: '{{created_year}}/{{title}} ({{id}})',
			linkBaseUrl: 'https://docs.example.com',
			linkMetadata: true,
		});
		const note = vault.get('Archive/Docs/2024/Mietvertrag (1).md');
		expect(note.properties.paperless_url).toBe('https://docs.example.com/documents/1/details');
		expect(note.properties.paperless_correspondent).toBe('[[Hausverwaltung]]');
	});

	it('writes extra properties and keeps them up to date', async () => {
		const { vault, sync } = setup();
		const extraProperties = 'source: paperless\nsource_link: {{url}}';
		await sync({ extraProperties });
		const path = 'Paperless/2024-01-15 Mietvertrag.md';
		expect(vault.get(path).properties).toMatchObject({
			source: 'paperless',
			source_link: `${SERVER}/documents/1/details`,
		});
		const result = await sync({ extraProperties, linkBaseUrl: 'https://docs.example.com' });
		expect(result.updated).toBe(2);
		expect(vault.get(path).properties.source_link).toBe('https://docs.example.com/documents/1/details');
		expect((await sync({ extraProperties, linkBaseUrl: 'https://docs.example.com' })).unchanged).toBe(2);
	});

	it('writes the modified date', async () => {
		const { server, vault, sync } = setup();
		server.state.documents[0] = makeDocument({ id: 1, title: 'Mietvertrag', modified: '2024-05-02T12:00:00+02:00' });
		await sync();
		expect(vault.get('Paperless/2024-01-15 Mietvertrag.md').properties.paperless_modified).toBe('2024-05-02');
	});

	it('skips documents left out by the tag filters without flagging their notes', async () => {
		const { server, vault, sync } = setup();
		server.state.tags.push({ id: 7, name: 'Privat' });
		await sync();
		server.state.documents[1] = makeDocument({ id: 2, title: 'Stromrechnung', created: '2024-02-01', tags: [7] });
		server.state.documents.push(makeDocument({ id: 3, title: 'Tagebuch', tags: [7] }));

		const result = await sync({ excludeTags: 'privat' });
		expect(result).toMatchObject({ created: 0, excluded: 2, missing: 0, unchanged: 1 });
		expect(vault.notes.has('Paperless/2024-01-15 Tagebuch.md')).toBe(false);
		expect(vault.get('Paperless/2024-02-01 Stromrechnung.md').properties.paperless_tags).toBeUndefined();

		expect(await sync({ includeTags: 'Wohnung' })).toMatchObject({ created: 0, excluded: 2, unchanged: 1 });
		expect((await sync({ includeTags: 'Wohnung, Wohnnug' })).unknownFilterTags).toEqual(['wohnnug']);
	});

	it('fails instead of guessing when a tag filter is set but tags cannot be read', async () => {
		const { server, vault, sync } = setup();
		server.state.forbidden = ['/api/tags/'];
		await expect(sync({ excludeTags: 'privat' })).rejects.toThrow(/tag filters/);
		expect(vault.notes.size).toBe(0);
	});

	it('keeps the Paperless-ngx notes in a managed section', async () => {
		const { server, vault, sync } = setup();
		const note = { id: 1, note: 'Kaution gezahlt', created: '2024-03-01T08:00:00Z', user: { id: 1, username: 'anh' } };
		server.state.documents = [makeDocument({ id: 1, title: 'Mietvertrag', notes: [note] })];
		await sync({ includeNotes: true });
		const path = 'Paperless/2024-01-15 Mietvertrag.md';
		expect(server.requests.at(-1)?.url.searchParams.get('fields')).toMatch(/,notes$/);
		expect(vault.get(path).body).toContain('> Kaution gezahlt');

		const writes = vault.writes;
		expect(await sync({ includeNotes: true })).toMatchObject({ unchanged: 1 });
		expect(vault.writes).toBe(writes);

		server.state.documents = [makeDocument({ id: 1, title: 'Mietvertrag', notes: [] })];
		expect(await sync({ includeNotes: true })).toMatchObject({ updated: 1 });
		expect(vault.get(path).body).toBe('[Open in Paperless](https://paperless.test/documents/1/details)\n');

		// Turned off, notes are not requested and existing sections are removed.
		server.state.documents = [makeDocument({ id: 1, title: 'Mietvertrag', notes: [note] })];
		await sync({ includeNotes: true });
		expect(vault.get(path).body).toContain('> Kaution gezahlt');
		expect(await sync()).toMatchObject({ updated: 1 });
		expect(server.requests.at(-1)?.url.searchParams.get('fields')).not.toMatch(/notes/);
		expect(vault.get(path).body).toBe('[Open in Paperless](https://paperless.test/documents/1/details)\n');
	});

	it('syncs only the documents in the scope', async () => {
		const { server, vault, sync } = setup();
		await sync();
		server.state.documents[0] = makeDocument({ id: 1, title: 'Neuer Titel' });
		server.state.documents[1] = makeDocument({ id: 2, title: 'Auch neu' });
		server.state.documents.push(makeDocument({ id: 3, title: 'Neues Dokument' }));
		const client = new PaperlessClient(SERVER, TOKEN, server.httpGet);

		const result = await runSync(client, vault, DEFAULT_OPTIONS, { ids: [1] });
		expect(result).toMatchObject({ documents: 1, updated: 1, created: 0, missing: 0 });
		expect(vault.get('Paperless/2024-01-15 Mietvertrag.md').properties.paperless_title).toBe('Neuer Titel');
		expect(vault.get('Paperless/2024-02-01 Stromrechnung.md').properties.paperless_title).toBe('Stromrechnung');

		const created = await runSync(client, vault, DEFAULT_OPTIONS, { ids: [3] });
		expect(created.createdPaths).toEqual(['Paperless/2024-01-15 Neues Dokument.md']);

		server.state.documents = server.state.documents.filter((document) => document.id !== 2);
		const gone = await runSync(client, vault, DEFAULT_OPTIONS, { ids: [2] });
		expect(gone).toMatchObject({ documents: 0, missing: 1 });
		expect(vault.get('Paperless/2024-02-01 Stromrechnung.md').properties.paperless_missing).toBe(true);
	});
});

describe('runSync with renameNotes', () => {
	it('renames a note with its generated name when the title changes', async () => {
		const { server, vault, sync } = setup();
		await sync({ renameNotes: true });
		vault.get('Paperless/2024-01-15 Mietvertrag.md').body = 'My own notes.\n';

		server.state.documents[0] = makeDocument({ id: 1, title: 'Hausverwaltung – Mietvertrag – Jan 2024', correspondent: 5, tags: [1] });
		const result = await sync({ renameNotes: true });

		expect(result).toMatchObject({ renamed: 1, updated: 1, unchanged: 1 });
		expect(vault.exists('Paperless/2024-01-15 Mietvertrag.md')).toBe(false);
		const note = vault.get('Paperless/2024-01-15 Hausverwaltung – Mietvertrag – Jan 2024.md');
		expect(note.body).toBe('My own notes.\n');
		expect(note.properties.paperless_title).toBe('Hausverwaltung – Mietvertrag – Jan 2024');
	});

	it('keeps the folder a note was moved to', async () => {
		const { server, vault, sync } = setup();
		await sync({ renameNotes: true });
		vault.move('Paperless/2024-01-15 Mietvertrag.md', 'Quellen/Paperless/2024-01-15 Mietvertrag.md');

		server.state.documents[0] = makeDocument({ id: 1, title: 'Mietvertrag Hauptstraße', tags: [1] });
		await sync({ renameNotes: true });

		expect(vault.exists('Quellen/Paperless/2024-01-15 Mietvertrag Hauptstraße.md')).toBe(true);
	});

	it('leaves notes alone that the user renamed', async () => {
		const { server, vault, sync } = setup();
		await sync({ renameNotes: true });
		vault.move('Paperless/2024-01-15 Mietvertrag.md', 'Paperless/Mein Vertrag.md');

		server.state.documents[0] = makeDocument({ id: 1, title: 'Mietvertrag Hauptstraße', tags: [1] });
		const result = await sync({ renameNotes: true });

		expect(result.renamed).toBe(0);
		expect(vault.get('Paperless/Mein Vertrag.md').properties.paperless_title).toBe('Mietvertrag Hauptstraße');
	});

	it('does not rename when the setting is off', async () => {
		const { server, vault, sync } = setup();
		await sync();
		server.state.documents[0] = makeDocument({ id: 1, title: 'Mietvertrag Hauptstraße', tags: [1] });
		const result = await sync();

		expect(result.renamed).toBe(0);
		expect(vault.exists('Paperless/2024-01-15 Mietvertrag.md')).toBe(true);
	});

	it('adds the document ID when the new name is taken', async () => {
		const { server, vault, sync } = setup();
		await sync({ renameNotes: true });
		vault.notes.set('Paperless/2024-01-15 Stromrechnung.md', { properties: {}, body: '' });

		server.state.documents[0] = makeDocument({ id: 1, title: 'Stromrechnung', tags: [1] });
		await sync({ renameNotes: true });

		expect(vault.exists('Paperless/2024-01-15 Stromrechnung (1).md')).toBe(true);
	});
});

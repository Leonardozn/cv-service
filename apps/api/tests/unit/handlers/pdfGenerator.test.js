const { test } = require('node:test')
const assert = require('node:assert/strict')
const PdfGeneratorHandler = require('../../../src/handlers/pdfGenerator')
const { decodePdfText } = require('../../support/decodePdfText')

const SAMPLE_CURRICULUM = {
	fullName: 'Jane Doe',
	headline: ['Backend Engineer'],
	city: 'Bogotá',
	state: 'Cundinamarca',
	country: 'Colombia',
	profileSummary: '5+ years building distributed systems.',
	skills: ['Node.js', 'MongoDB'],
	phones: ['+573007654321', '+573101234567'],
	contactLinks: [{ label: 'LinkedIn', url: 'linkedin.com/in/janedoe' }],
	education: [{ title: 'B.Sc. Computer Science', institution: 'Universidad Nacional', startDate: '2016-01-15', endDate: '2020-01-01' }],
	experience: [{ position: 'Backend Engineer', company: 'Acme Corp', startDate: '2021-03-01', description: 'Built and maintained payment services.' }],
	certificate: [{ name: 'AWS Certified Developer', date: '2022-09-10', code: 'ABC-123-XYZ', url: 'https://www.credly.com/badges/abc-123-xyz' }]
}

// A Link in react-pdf becomes a real PDF link annotation: a '/Annots' entry whose action carries
// '/URI (<the url>)' in the object dictionary (uncompressed, unlike the glyph runs decodePdfText
// reads). Asserting on it proves the url is actually clickable in the resulting PDF, not just
// drawn as text that happens to look like a url.
function hasLinkAnnotation(buffer, url) {
	const raw = buffer.toString('latin1')
	return raw.includes('/Annots') && raw.includes(`/URI (${url})`)
}

test('PdfGeneratorHandler getTemplateKeys() — lists the registered design keys', () => {
	const handler = PdfGeneratorHandler.getInstance()

	assert.deepEqual(handler.getTemplateKeys(), ['classic-two-columns'])
})

test('PdfGeneratorHandler renderCurriculum() — renders a real PDF buffer for a known template', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({ templateKey: 'classic-two-columns', curriculum: SAMPLE_CURRICULUM })

	assert.equal(Buffer.isBuffer(buffer), true)
	assert.ok(buffer.length > 0)
	assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-')
})

test('PdfGeneratorHandler renderCurriculum() — renders with empty optional sections (no photo/links/entries)', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({
		templateKey: 'classic-two-columns',
		curriculum: { fullName: 'John Roe', headline: ['Developer'], profileSummary: 'Summary.' }
	})

	assert.equal(Buffer.isBuffer(buffer), true)
	assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-')
})

test('PdfGeneratorHandler renderCurriculum() — throws for an unknown template key', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	await assert.rejects(
		() => handler.renderCurriculum({ templateKey: 'does-not-exist', curriculum: SAMPLE_CURRICULUM }),
		{ message: "Unknown CV template key: 'does-not-exist'." }
	)
})

test('PdfGeneratorHandler renderCurriculum() — draws city/state/country joined with "/" and phones as a bulleted list (FR contact info)', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({ templateKey: 'classic-two-columns', curriculum: SAMPLE_CURRICULUM })

	const text = decodePdfText(buffer)
	assert.match(text, /Location: Bogotá\/Cundinamarca\/Colombia/)
	assert.match(text, /\* \+573007654321/)
	assert.match(text, /\* \+573101234567/)
})

test('PdfGeneratorHandler renderCurriculum() — omits the Contact section entirely when there is no location, phones or contactLinks', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({
		templateKey: 'classic-two-columns',
		curriculum: { fullName: 'John Roe', headline: ['Developer'], profileSummary: 'Summary.' }
	})

	assert.doesNotMatch(decodePdfText(buffer), /Contact/)
})

test('PdfGeneratorHandler renderCurriculum() — joins multiple headline entries with "|" (FR headline array)', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({
		templateKey: 'classic-two-columns',
		curriculum: { fullName: 'Jane Doe', headline: ['Backend Engineer', '5+ years of experience'], profileSummary: 'Summary.' }
	})

	assert.match(decodePdfText(buffer), /Backend Engineer \| 5\+ years of experience/)
})

// A repository-loaded Experience/Education carries startDate/endDate as native Date objects (see
// services/experience.js's _normalizeContractPayload, which calls the Mongoose document's own
// toObject() rather than re-serializing to JSON) - String(aDateObject) uses Date's
// locale-dependent toString() (e.g. "Sat Mar 01 2021 00:00:00 GMT...") which drops the year (and
// can shift the day) once sliced, unlike String(anIsoString). Assert the rendered PDF text still
// carries the full year for both a native Date and an ISO string input.
test('PdfGeneratorHandler renderCurriculum() — Experience/Education dates keep the year when the repository returns native Date objects (FR date year)', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({
		templateKey: 'classic-two-columns',
		curriculum: {
			fullName: 'Jane Doe',
			headline: ['Backend Engineer'],
			profileSummary: 'Summary.',
			education: [{ title: 'B.Sc. Computer Science', institution: 'Universidad Nacional', startDate: new Date('2016-01-15T00:00:00.000Z'), endDate: new Date('2020-01-01T00:00:00.000Z') }],
			experience: [{ position: 'Backend Engineer', company: 'Acme Corp', startDate: new Date('2021-03-01T00:00:00.000Z'), description: 'x' }]
		}
	})

	const text = decodePdfText(buffer)
	assert.match(text, /2016-01-15 - 2020-01-01/)
	assert.match(text, /2021-03-01 - Present/)
})

test('PdfGeneratorHandler renderCurriculum() — a Certificate url is drawn under its date as a clickable link (FR certificate url)', async () => {
	const handler = PdfGeneratorHandler.getInstance()
	const url = 'https://www.credly.com/badges/abc-123-xyz'

	const buffer = await handler.renderCurriculum({ templateKey: 'classic-two-columns', curriculum: SAMPLE_CURRICULUM })

	// Drawn immediately after the entry's date, so the url follows it in the content stream.
	assert.match(decodePdfText(buffer), /AWS Certified Developer2022-09-10https:\/\/www\.credly\.com\/badges\/abc-123-xyz/)
	assert.equal(hasLinkAnnotation(buffer, url), true)
})

test('PdfGeneratorHandler renderCurriculum() — a Certificate without a url draws no link annotation', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({
		templateKey: 'classic-two-columns',
		curriculum: {
			fullName: 'Jane Doe',
			headline: ['Backend Engineer'],
			profileSummary: 'Summary.',
			certificate: [{ name: 'No Credential Cert', date: '2023-01-15' }]
		}
	})

	const text = decodePdfText(buffer)
	assert.match(text, /No Credential Cert2023-01-15/)
	assert.doesNotMatch(buffer.toString('latin1'), /\/URI \(/)
})

// Same native-Date hazard as Experience/Education above: the Certificate date line used
// String(entry.date).slice(0, 10), which for a repository-loaded native Date renders as
// "Fri Sep 09" - year dropped and day shifted by the local timezone. It now goes through the same
// formatDate helper, so assert the full ISO date survives for both input shapes.
test('PdfGeneratorHandler renderCurriculum() — Certificate dates keep the year when the repository returns native Date objects (FR date year)', async () => {
	const handler = PdfGeneratorHandler.getInstance()

	const buffer = await handler.renderCurriculum({
		templateKey: 'classic-two-columns',
		curriculum: {
			fullName: 'Jane Doe',
			headline: ['Backend Engineer'],
			profileSummary: 'Summary.',
			certificate: [
				{ name: 'From Native Date', date: new Date('2022-09-10T00:00:00.000Z') },
				{ name: 'From Iso String', date: '2021-05-04' }
			]
		}
	})

	const text = decodePdfText(buffer)
	assert.match(text, /From Native Date2022-09-10/)
	assert.match(text, /From Iso String2021-05-04/)
})

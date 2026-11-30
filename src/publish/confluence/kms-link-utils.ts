/**
 * KMS 链接预处理工具
 *
 * @author Anner
 * @since 12.0
 * Created on 2026/2/3
 */

export interface KmsLinkReplaceResult {
	content: string;
	changed: boolean;
}

/**
 * 替换裸露的 KMS 链接为 Markdown 链接
 *
 * @param content 原始文本
 * @param resolveTitle 标题解析函数
 */
export async function replaceBareKmsLinks(
	content: string,
	resolveTitle: (pageId: string, url: string) => Promise<string | null>
): Promise<KmsLinkReplaceResult> {
	const linkRanges = findMarkdownLinkRanges(content);
	const urlRegex = /https?:\/\/[^\s<>()]+/g;
	let out = '';
	let lastIndex = 0;
	let changed = false;
	let match: RegExpExecArray | null;

	while ((match = urlRegex.exec(content)) !== null) {
		const start = match.index;
		const rawUrl = match[0];
		out += content.slice(lastIndex, start);
		const result = await buildBareKmsReplacement(rawUrl, start, linkRanges, resolveTitle);
		out += result.text;
		changed = changed || result.changed;
		lastIndex = start + rawUrl.length;
	}

	out += content.slice(lastIndex);
	return { content: out, changed };
}

interface NoteReference {
	link: string;
	original: string;
	displayText?: string;
	position: { start: { offset: number }; end: { offset: number } };
}

export function replaceNoteLinksForKms(content: string, links: readonly NoteReference[],
	resolve: (path: string) => string | null | undefined): string {
	let out = '', cursor = 0;
	for (const ref of [...links].sort((a, b) => a.position.start.offset - b.position.start.offset)) {
		const start = ref.position.start.offset, end = ref.position.end.offset;
		if (start < cursor || content.slice(start, end) !== ref.original) continue;
		const path = ref.link.split('#')[0];
		if (!path || /^(?:[a-z][a-z+.-]*:|\/\/)/i.test(path)) continue;
		const target = resolve(path);
		// undefined denotes an attachment rather than a note.
		if (target === undefined) continue;
		const label = escapeMarkdownText(ref.displayText || ref.link);
		let url: URL | undefined;
		try { if (target) url = new URL(target); } catch { /* Invalid properties publish as text. */ }
		out += content.slice(cursor, start) + (url && /^https?:$/.test(url.protocol)
			? `[${label}](<${url.href}>)` : label);
		cursor = end;
	}
	return out + content.slice(cursor);
}

async function buildBareKmsReplacement(
	rawUrl: string,
	start: number,
	linkRanges: Array<{ start: number; end: number }>,
	resolveTitle: (pageId: string, url: string) => Promise<string | null>
): Promise<{ text: string; changed: boolean }> {
	if (isInsideRanges(start, linkRanges)) {
		return { text: rawUrl, changed: false };
	}

	const { url, suffix } = splitTrailingPunctuation(rawUrl);
	const pageId = extractPageId(url);
	if (!pageId) {
		return { text: rawUrl, changed: false };
	}

	const title = (await resolveTitle(pageId, url))?.trim();
	if (!title) {
		return { text: rawUrl, changed: false };
	}

	return {
		text: `[${escapeMarkdownText(title)}](${url})${suffix}`,
		changed: true
	};
}

function findMarkdownLinkRanges(content: string): Array<{ start: number; end: number }> {
	const ranges: Array<{ start: number; end: number }> = [];
	const re = /\[[^\]]*]\([^)]+\)/g;
	let match: RegExpExecArray | null;
	while ((match = re.exec(content)) !== null) {
		ranges.push({ start: match.index, end: match.index + match[0].length });
	}
	return ranges;
}

function isInsideRanges(index: number, ranges: Array<{ start: number; end: number }>): boolean {
	for (const range of ranges) {
		if (index >= range.start && index < range.end) {
			return true;
		}
	}
	return false;
}

function splitTrailingPunctuation(rawUrl: string): { url: string; suffix: string } {
	let url = rawUrl;
	let suffix = '';
	while (url.length > 0 && /[).,!?:;]$/.test(url)) {
		suffix = url.slice(-1) + suffix;
		url = url.slice(0, -1);
	}
	return { url, suffix };
}

function extractPageId(url: string): string | null {
	const match = /[?&]pageId=(\d+)/.exec(url);
	return match?.[1] ?? null;
}

function escapeMarkdownText(text: string): string {
	return text.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/]/g, '\\]');
}

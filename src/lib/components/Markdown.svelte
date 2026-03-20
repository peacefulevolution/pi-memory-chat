<script lang="ts">
	import { marked, type TokenizerAndRendererExtension } from 'marked';
	import { codeToHtml, bundledLanguages } from 'shiki';

	let { content }: { content: string } = $props();

	marked.setOptions({
		breaks: true,
		gfm: true,
		async: true
	});

	// Custom renderer for code blocks with syntax highlighting
	const renderer = new marked.Renderer();

	// Track code blocks for async highlighting
	let codeBlockId = 0;
	const codeBlockMap = new Map<string, { code: string; lang: string }>();

	renderer.code = function ({ text, lang }: { text: string; lang?: string }) {
		const id = `__code_${codeBlockId++}__`;
		codeBlockMap.set(id, { code: text, lang: lang || '' });
		return `<div data-code-id="${id}"><pre class="code-placeholder"><code>${escapeHtml(text)}</code></pre></div>`;
	};

	function escapeHtml(str: string): string {
		return str
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

	let htmlContent = $state('');

	$effect(() => {
		renderMarkdown(content);
	});

	async function renderMarkdown(md: string) {
		codeBlockId = 0;
		codeBlockMap.clear();

		// First pass: parse markdown with placeholder code blocks
		let result = await marked.parse(md, { renderer });

		// Second pass: replace placeholders with highlighted code
		for (const [id, { code, lang }] of codeBlockMap) {
			try {
				const resolvedLang = lang && lang in bundledLanguages ? lang : 'text';
				const highlighted = await codeToHtml(code, {
					lang: resolvedLang,
					theme: 'github-dark-default'
				});
				result = result.replace(
					`<div data-code-id="${id}"><pre class="code-placeholder"><code>${escapeHtml(code)}</code></pre></div>`,
					`<div class="code-block-wrapper">${highlighted}</div>`
				);
			} catch {
				// Keep the plain text fallback
			}
		}

		htmlContent = result;
	}
</script>

<div class="prose prose-invert prose-sm max-w-none">
	{@html htmlContent}
</div>

<style>
	/* Code blocks */
	.prose :global(pre) {
		background-color: rgb(13 17 23) !important;
		border: 1px solid rgb(48 54 61);
		border-radius: 0.5rem;
		padding: 1rem;
		overflow-x: auto;
		margin: 0.75rem 0;
		font-size: 0.8125rem;
		line-height: 1.6;
	}

	.prose :global(.code-block-wrapper) {
		position: relative;
		margin: 0.75rem 0;
	}

	.prose :global(.code-block-wrapper pre) {
		margin: 0;
	}

	.prose :global(.shiki) {
		background-color: rgb(13 17 23) !important;
		border: 1px solid rgb(48 54 61);
		border-radius: 0.5rem;
		padding: 1rem;
		overflow-x: auto;
	}

	.prose :global(code) {
		font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
		font-size: 0.8125rem;
	}

	/* Inline code */
	.prose :global(:not(pre) > code) {
		background-color: rgb(31 41 55);
		padding: 0.15rem 0.4rem;
		border-radius: 0.25rem;
		font-size: 0.8125rem;
		border: 1px solid rgb(55 65 81);
	}

	/* Links */
	.prose :global(a) {
		color: rgb(129 140 248);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.prose :global(a:hover) {
		color: rgb(165 180 252);
	}

	/* Blockquotes */
	.prose :global(blockquote) {
		border-left: 3px solid rgb(75 85 99);
		padding-left: 1rem;
		color: rgb(156 163 175);
		margin: 0.75rem 0;
		font-style: italic;
	}

	/* Tables */
	.prose :global(table) {
		width: 100%;
		border-collapse: collapse;
		margin: 0.75rem 0;
		font-size: 0.8125rem;
	}

	.prose :global(th),
	.prose :global(td) {
		border: 1px solid rgb(55 65 81);
		padding: 0.5rem 0.75rem;
		text-align: left;
	}

	.prose :global(th) {
		background-color: rgb(31 41 55);
		font-weight: 600;
	}

	.prose :global(tr:nth-child(even)) {
		background-color: rgb(17 24 39 / 0.5);
	}

	/* Lists */
	.prose :global(ul) {
		list-style-type: disc;
		padding-left: 1.5rem;
		margin: 0.5rem 0;
	}

	.prose :global(ol) {
		list-style-type: decimal;
		padding-left: 1.5rem;
		margin: 0.5rem 0;
	}

	.prose :global(li) {
		margin: 0.25rem 0;
	}

	.prose :global(li > ul),
	.prose :global(li > ol) {
		margin: 0.125rem 0;
	}

	/* Task lists (GFM) */
	.prose :global(ul:has(input[type="checkbox"])) {
		list-style: none;
		padding-left: 0.5rem;
	}

	.prose :global(input[type="checkbox"]) {
		margin-right: 0.5rem;
		accent-color: rgb(99 102 241);
	}

	/* Headings */
	.prose :global(h1),
	.prose :global(h2),
	.prose :global(h3),
	.prose :global(h4) {
		margin-top: 1rem;
		margin-bottom: 0.5rem;
		font-weight: 600;
		line-height: 1.3;
	}

	.prose :global(h1) { font-size: 1.25rem; }
	.prose :global(h2) { font-size: 1.125rem; }
	.prose :global(h3) { font-size: 1rem; }
	.prose :global(h4) { font-size: 0.9375rem; }

	/* Horizontal rule */
	.prose :global(hr) {
		border: none;
		border-top: 1px solid rgb(55 65 81);
		margin: 1rem 0;
	}

	/* Images */
	.prose :global(img) {
		border-radius: 0.5rem;
		max-width: 100%;
	}

	/* Paragraphs */
	.prose :global(p) {
		margin: 0.5rem 0;
		line-height: 1.65;
	}

	.prose :global(p:first-child) {
		margin-top: 0;
	}

	.prose :global(p:last-child) {
		margin-bottom: 0;
	}

	/* Definition lists & details */
	.prose :global(details) {
		border: 1px solid rgb(55 65 81);
		border-radius: 0.5rem;
		padding: 0.5rem 1rem;
		margin: 0.5rem 0;
	}

	.prose :global(summary) {
		cursor: pointer;
		font-weight: 500;
	}

	/* Strong & emphasis */
	.prose :global(strong) {
		font-weight: 600;
		color: rgb(229 231 235);
	}

	.prose :global(em) {
		font-style: italic;
	}

	/* Strikethrough */
	.prose :global(del) {
		text-decoration: line-through;
		color: rgb(107 114 128);
	}
</style>

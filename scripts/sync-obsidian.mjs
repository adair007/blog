import fs from "node:fs";
import path from "node:path";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const SOURCE_DIR =
	process.env.OBSIDIAN_BLOG_DIR ||
	"/Users/lucas/Documents/obsidian-lifeos/5. 表达/博客";
const TARGET_DIR = path.join(PROJECT_ROOT, "src/content/posts/obsidian");

function stripQuotes(val) {
	const s = val.trim();
	if (
		(s.startsWith('"') && s.endsWith('"')) ||
		(s.startsWith("'") && s.endsWith("'"))
	) {
		return s.slice(1, -1);
	}
	return s;
}

function parseFrontmatter(raw) {
	const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
	if (!match) return { data: {}, body: raw };

	const yamlLines = match[1].split(/\r?\n/);
	const data = {};
	let currentKey = null;

	for (const line of yamlLines) {
		if (!line.trim() || line.trim().startsWith("#")) continue;

		const listMatch = line.match(/^\s+-\s+(.*)$/);
		if (listMatch && currentKey) {
			if (!Array.isArray(data[currentKey])) data[currentKey] = [];
			data[currentKey].push(stripQuotes(listMatch[1]));
			continue;
		}

		const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
		if (!kvMatch) continue;

		const [, key, rawVal] = kvMatch;
		currentKey = key;
		const val = rawVal.trim();

		if (val === "") {
			data[key] = [];
		} else if (val.startsWith("[") && val.endsWith("]")) {
			const inner = val.slice(1, -1).trim();
			data[key] = inner
				? inner
						.split(",")
						.map((item) => stripQuotes(item))
						.filter(Boolean)
				: [];
		} else if (val === "true") {
			data[key] = true;
		} else if (val === "false") {
			data[key] = false;
		} else {
			data[key] = stripQuotes(val);
		}
	}

	return { data, body: match[2] };
}

function toDateStr(rawDate, fallbackMtime) {
	if (typeof rawDate === "string" && rawDate.trim()) {
		const s = rawDate.trim();
		const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
		if (m) return m[1];
		const parsed = new Date(s);
		if (!Number.isNaN(parsed.getTime())) {
			return parsed.toISOString().slice(0, 10);
		}
	}
	return fallbackMtime.toISOString().slice(0, 10);
}

function extractDescription(body, fallbackTitle) {
	const lines = body.split(/\r?\n/);
	const chunks = [];
	let inCode = false;

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (line.startsWith("```")) {
			inCode = !inCode;
			continue;
		}
		if (inCode || !line) continue;
		if (
			line.startsWith("#") ||
			line.startsWith(">") ||
			line.startsWith("- ") ||
			line.startsWith("* ") ||
			line.startsWith("|") ||
			line.startsWith("![") ||
			line.startsWith("<!--")
		) {
			continue;
		}
		const cleaned = line
			.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
			.replace(/[*_`~]/g, "")
			.replace(/\s+/g, " ")
			.trim();
		if (cleaned) {
			chunks.push(cleaned);
			if (chunks.join(" ").length >= 90) break;
		}
	}

	const desc = (chunks.join(" ") || fallbackTitle).trim();
	return desc.length > 120 ? `${desc.slice(0, 117)}...` : desc;
}

function yamlStr(val) {
	return JSON.stringify(String(val));
}

function extractInlineTags(body) {
	const found = [];
	const lines = body.split(/\r?\n/);
	let inCode = false;

	for (const rawLine of lines) {
		const trimmed = rawLine.trim();
		if (/^(`{3,}|~{3,})/.test(trimmed)) {
			inCode = !inCode;
			continue;
		}
		if (inCode || !trimmed) continue;

		// 去掉行内代码、Markdown 链接目标、裸 URL、HTML 实体，避免误提取锚点或颜色/实体
		const sanitized = rawLine
			.replace(/`[^`]*`/g, " ")
			.replace(/\]\([^)]*\)/g, "] ")
			.replace(/https?:\/\/\S+/gi, " ")
			.replace(/&#[xX]?[0-9a-fA-F]+;/g, " ");

		// 匹配 Obsidian 行内标签（跳过行首标题 `# 标题`，要求 # 后紧跟非空白且不能是纯数字）
		const tagRegex = /(^|[\s，。！？、；：（）()【】\[\]])#([A-Za-z0-9_\u4e00-\u9fa5][A-Za-z0-9_\-/\u4e00-\u9fa5]*)/g;
		for (const match of sanitized.matchAll(tagRegex)) {
			const tag = match[2].trim();
			if (!tag || /^\d+$/.test(tag)) continue;
			found.push(tag);
		}
	}

	return found;
}

function collectMarkdownFiles(dir, base = dir) {
	const results = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			results.push(...collectMarkdownFiles(fullPath, base));
		} else if (/\.(md|mdx)$/i.test(entry.name)) {
			if (/^template\.(md|mdx)$/i.test(entry.name)) continue;
			results.push(path.relative(base, fullPath));
		}
	}
	return results;
}

function main() {
	if (!fs.existsSync(SOURCE_DIR)) {
		console.error(`[sync-obsidian] 源目录不存在: ${SOURCE_DIR}`);
		process.exit(1);
	}

	fs.rmSync(TARGET_DIR, { recursive: true, force: true });
	fs.mkdirSync(TARGET_DIR, { recursive: true });

	const files = collectMarkdownFiles(SOURCE_DIR);
	console.log(`[sync-obsidian] 源目录: ${SOURCE_DIR}`);
	console.log(`[sync-obsidian] 发现 ${files.length} 个候选文件，同步到 ${TARGET_DIR}`);

	let syncedCount = 0;
	let skippedCount = 0;

	for (const relPath of files) {
		const srcPath = path.join(SOURCE_DIR, relPath);
		const destPath = path.join(TARGET_DIR, relPath);
		const stat = fs.statSync(srcPath);
		const raw = fs.readFileSync(srcPath, "utf8");
		const { data, body } = parseFrontmatter(raw);

		if (!body.trim()) {
			console.log(`  - 跳过空文件: ${relPath}`);
			skippedCount += 1;
			continue;
		}

		const fileStem = path.basename(relPath, path.extname(relPath));
		const title =
			typeof data.title === "string" && data.title.trim()
				? data.title.trim()
				: fileStem;

		const published = toDateStr(
			data.published ?? data.pubDatetime ?? data.date,
			stat.mtime,
		);
		const updated = data.updated ?? data.modDatetime;

		const fmTagsRaw = Array.isArray(data.tags)
			? data.tags
			: typeof data.tags === "string" && data.tags.trim()
				? [data.tags.trim()]
				: [];
		const inlineTags = extractInlineTags(body);
		const tags = [...new Set([...fmTagsRaw, ...inlineTags].map((t) => String(t).trim()).filter(Boolean))];
		if (tags.length === 0) tags.push("随笔");

		const relParts = relPath.split(path.sep);
		const folderCategory = relParts.length > 1 ? relParts[0].trim() : "";

		const category =
			typeof data.category === "string" && data.category.trim()
				? data.category.trim()
				: Array.isArray(data.category) && data.category[0] && String(data.category[0]).trim()
					? String(data.category[0]).trim()
					: typeof data.categories === "string" && data.categories.trim()
						? data.categories.trim()
						: Array.isArray(data.categories) && data.categories[0] && String(data.categories[0]).trim()
							? String(data.categories[0]).trim()
							: folderCategory || "笔记";

		const description =
			typeof data.description === "string" && data.description.trim()
				? data.description.trim()
				: extractDescription(body, title);

		const pinned = data.pinned === true || data.featured === true;
		const draft = data.draft === true;

		const fmLines = ["---", `title: ${yamlStr(title)}`, `published: ${published}`];
		if (updated) fmLines.push(`updated: ${toDateStr(updated, stat.mtime)}`);
		if (description) fmLines.push(`description: ${yamlStr(description)}`);
		fmLines.push(`category: ${yamlStr(category)}`);
		fmLines.push(`tags: [${tags.map(yamlStr).join(", ")}]`);
		if (typeof data.image === "string" && data.image.trim()) {
			fmLines.push(`image: ${yamlStr(data.image.trim())}`);
		}
		if (typeof data.author === "string" && data.author.trim()) {
			fmLines.push(`author: ${yamlStr(data.author.trim())}`);
		}
		fmLines.push(`lang: "zh_CN"`);
		if (pinned) fmLines.push("pinned: true");
		if (draft) fmLines.push("draft: true");
		fmLines.push("---", "");

		const output = `${fmLines.join("\n")}\n${body.replace(/^\r?\n+/, "")}`;
		fs.mkdirSync(path.dirname(destPath), { recursive: true });
		fs.writeFileSync(destPath, output, "utf8");
		syncedCount += 1;
		console.log(`  ✓ ${relPath} [${category}] (${tags.join(", ")})`);
	}

	console.log(`[sync-obsidian] 同步完成！已同步 ${syncedCount} 篇，跳过 ${skippedCount} 篇。`);
}

main();

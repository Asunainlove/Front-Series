import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DOCUMENTATION_FILES = [
  'README.md',
  'README.en.md',
  'ARCHITECTURE.md',
  'CONTRIBUTING.md',
  'CONTRIBUTING.zh-CN.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'SUPPORT.md',
  'CHANGELOG.md'
];

export function extractReferences(markdown) {
  const references = [];
  const patterns = [/!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+[^)]*)?\)/g, /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi];
  for (const pattern of patterns) {
    for (const match of markdown.matchAll(pattern)) {
      const value = match[1].startsWith('<') && match[1].endsWith('>') ? match[1].slice(1, -1) : match[1];
      references.push({ value, index: match.index });
    }
  }
  return references.sort((a, b) => a.index - b.index);
}

function isExternal(value) {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(value);
}

function slugifyHeading(value) {
  return value
    .replace(/\u0060([^\u0060]+)\u0060/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

export function extractAnchors(markdown) {
  const anchors = new Set();
  const duplicateCounts = new Map();
  for (const match of markdown.matchAll(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = slugifyHeading(match[1]);
    if (!base) continue;
    const duplicate = duplicateCounts.get(base) || 0;
    duplicateCounts.set(base, duplicate + 1);
    anchors.add(duplicate ? base + '-' + duplicate : base);
  }
  for (const match of markdown.matchAll(/<a\s+(?:id|name)=["']([^"']+)["'][^>]*>/gi)) {
    anchors.add(match[1].toLocaleLowerCase());
  }
  return anchors;
}

export function checkDocumentation(root = process.cwd(), files = DOCUMENTATION_FILES) {
  const failures = [];
  for (const relativeFile of files) {
    const sourcePath = path.resolve(root, relativeFile);
    const source = fs.readFileSync(sourcePath, 'utf8');
    for (const { value } of extractReferences(source)) {
      if (!value || isExternal(value)) continue;
      const hashIndex = value.indexOf('#');
      const queryIndex = value.indexOf('?');
      const pathnameEnd = [hashIndex, queryIndex]
        .filter(index => index >= 0)
        .reduce((end, index) => Math.min(end, index), value.length);
      let pathname;
      let fragment;
      try {
        pathname = decodeURIComponent(value.slice(0, pathnameEnd));
        fragment =
          hashIndex < 0
            ? ''
            : decodeURIComponent(value.slice(hashIndex + 1, queryIndex > hashIndex ? queryIndex : undefined));
      } catch {
        failures.push({ source: relativeFile, reference: value, reason: 'invalid URL encoding' });
        continue;
      }
      const target = pathname ? path.resolve(path.dirname(sourcePath), pathname) : sourcePath;
      if (!fs.existsSync(target)) {
        failures.push({ source: relativeFile, reference: value, reason: 'target file does not exist' });
        continue;
      }
      if (fragment && /\.md$/i.test(target)) {
        const anchors = extractAnchors(fs.readFileSync(target, 'utf8'));
        if (!anchors.has(fragment.toLocaleLowerCase())) {
          failures.push({ source: relativeFile, reference: value, reason: 'target anchor does not exist' });
        }
      }
    }
  }
  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = checkDocumentation();
  if (failures.length) {
    for (const failure of failures) {
      console.error(failure.source + ': ' + failure.reference + ' (' + failure.reason + ')');
    }
    process.exitCode = 1;
  } else {
    console.log('Documentation links and embedded local assets are valid.');
  }
}

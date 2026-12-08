const ATTRIBUTE_NAME = /^[A-Za-z_$][\w$]*(?:[-:][A-Za-z_$][\w$]*)*$/;
const TAG_NAME_START = /[A-Za-z_$]/;
const TAG_NAME_CHAR = /[A-Za-z0-9_$.:-]/;
const ATTRIBUTE_NAME_START = /[A-Za-z_$]/;
const ATTRIBUTE_NAME_CHAR = /[A-Za-z0-9_$.:-]/;

function skipQuoted(source, index) {
  const quote = source[index];
  if (quote !== "'" && quote !== '"') return index;

  for (let cursor = index + 1; cursor < source.length; cursor++) {
    if (source[cursor] === '\\') {
      cursor++;
      continue;
    }
    if (source[cursor] === quote) return cursor + 1;
  }
  return source.length;
}

function skipTemplateLiteral(source, index) {
  if (source[index] !== '`') return index;

  for (let cursor = index + 1; cursor < source.length; cursor++) {
    if (source[cursor] === '\\') {
      cursor++;
      continue;
    }
    if (source[cursor] === '`') return cursor + 1;
    if (source[cursor] === '$' && source[cursor + 1] === '{') {
      cursor = skipBraces(source, cursor + 1) - 1;
    }
  }
  return source.length;
}

function skipComment(source, index) {
  if (source.startsWith('//', index)) {
    const end = source.indexOf('\n', index + 2);
    return end === -1 ? source.length : end + 1;
  }
  if (source.startsWith('/*', index)) {
    const end = source.indexOf('*/', index + 2);
    return end === -1 ? source.length : end + 2;
  }
  return index;
}

function skipBraces(source, index) {
  const braces = [index];
  let afterBlock = false;
  for (let cursor = index + 1; cursor < source.length; cursor++) {
    const commentEnd = skipComment(source, cursor);
    if (commentEnd !== cursor) {
      cursor = commentEnd - 1;
      continue;
    }
    const quotedEnd = skipQuoted(source, cursor);
    if (quotedEnd !== cursor) {
      afterBlock = false;
      cursor = quotedEnd - 1;
      continue;
    }
    const templateEnd = skipTemplateLiteral(source, cursor);
    if (templateEnd !== cursor) {
      afterBlock = false;
      cursor = templateEnd - 1;
      continue;
    }
    const regexEnd = skipRegexLiteral(source, cursor, afterBlock);
    if (regexEnd !== cursor) {
      afterBlock = false;
      cursor = regexEnd - 1;
      continue;
    }
    if (source[cursor] === '{') {
      braces.push(cursor);
      afterBlock = false;
    } else if (source[cursor] === '}') {
      const openingBrace = braces.pop();
      if (!braces.length) return cursor + 1;
      afterBlock = isBlockOpeningBrace(source, openingBrace);
    } else if (!afterBlock || !/\s/.test(source[cursor])) {
      afterBlock = false;
    }
  }
  return source.length;
}

// Keep regex literals opaque while leaving ordinary division operators visible to the JSX scanner.
const REGEX_PREFIX_KEYWORDS = new Set([
  'await',
  'case',
  'delete',
  'do',
  'else',
  'in',
  'instanceof',
  'of',
  'return',
  'throw',
  'typeof',
  'void',
  'yield'
]);

function isClassDeclarationBody(source, index) {
  return /(?:^|[;{}\n]\s*)(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class(?:\s+[$\w]+)?(?:\s+extends\b[\s\S]*)?\s*$/.test(
    source.slice(0, index)
  );
}

function isBlockOpeningBrace(source, index) {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(source[cursor])) cursor--;
  if (source[cursor] === '>' && source[cursor - 1] === '=') return true;

  if (source[cursor] === ')') {
    let depth = 1;
    let openingParen = -1;
    for (cursor--; cursor >= 0; cursor--) {
      if (source[cursor] === ')') depth++;
      else if (source[cursor] === '(' && --depth === 0) {
        openingParen = cursor;
        break;
      }
    }
    if (openingParen < 0) return false;
    let end = openingParen - 1;
    while (end >= 0 && /\s/.test(source[end])) end--;
    let start = end;
    while (start >= 0 && /[A-Za-z0-9_$]/.test(source[start])) start--;
    if (['catch', 'for', 'if', 'switch', 'while', 'with'].includes(source.slice(start + 1, end + 1))) return true;

    return true;
  }
  if (isClassDeclarationBody(source, index)) return true;

  let end = cursor;
  while (end >= 0 && /[A-Za-z0-9_$]/.test(source[end])) end--;
  if (['do', 'else', 'finally', 'try'].includes(source.slice(end + 1, cursor + 1))) return true;
  return cursor < 0 || [';', '{', '}'].includes(source[cursor]);
}

function canStartRegex(source, index, afterBlock = false) {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(source[cursor])) cursor--;
  if (cursor < 0) return true;

  const previous = source[cursor];
  if ('([{:;,=!?~&|^%*+-<>/'.includes(previous)) return true;
  if (/[A-Za-z0-9_$]/.test(previous)) {
    let start = cursor;
    while (start >= 0 && /[A-Za-z0-9_$]/.test(source[start])) start--;
    return REGEX_PREFIX_KEYWORDS.has(source.slice(start + 1, cursor + 1));
  }
  if (previous === '}') return afterBlock;
  if (previous === ')') {
    let depth = 1;
    for (cursor--; cursor >= 0; cursor--) {
      if (source[cursor] === ')') depth++;
      else if (source[cursor] === '(' && --depth === 0) {
        let end = cursor - 1;
        while (end >= 0 && /\s/.test(source[end])) end--;
        let start = end;
        while (start >= 0 && /[A-Za-z0-9_$]/.test(source[start])) start--;
        return ['catch', 'for', 'if', 'switch', 'while', 'with'].includes(source.slice(start + 1, end + 1));
      }
    }
  }
  return false;
}

function skipRegexLiteral(source, index, afterBlock = false) {
  if (source[index] !== '/' || source.startsWith('//', index) || source.startsWith('/*', index)) return index;
  if (!canStartRegex(source, index, afterBlock)) return index;

  let inCharacterClass = false;
  for (let cursor = index + 1; cursor < source.length; cursor++) {
    const character = source[cursor];
    if (character === '\\') {
      cursor++;
      continue;
    }
    if (character === '\n' || character === '\r') return index;
    if (character === '[') inCharacterClass = true;
    else if (character === ']' && inCharacterClass) inCharacterClass = false;
    else if (character === '/' && !inCharacterClass) {
      cursor++;
      while (cursor < source.length && /[A-Za-z]/.test(source[cursor])) cursor++;
      return cursor;
    }
  }
  return index;
}

function readOpeningTag(source, start) {
  if (source[start] !== '<' || !TAG_NAME_START.test(source[start + 1] || '')) return null;

  let cursor = start + 2;
  while (cursor < source.length && TAG_NAME_CHAR.test(source[cursor])) cursor++;
  const name = source.slice(start + 1, cursor);
  if (!/[\s/>]/.test(source[cursor] || '')) return null;

  const expressions = [];
  for (; cursor < source.length; cursor++) {
    const commentEnd = skipComment(source, cursor);
    if (commentEnd !== cursor) {
      cursor = commentEnd - 1;
      continue;
    }
    const quotedEnd = skipQuoted(source, cursor);
    if (quotedEnd !== cursor) {
      cursor = quotedEnd - 1;
      continue;
    }
    const templateEnd = skipTemplateLiteral(source, cursor);
    if (templateEnd !== cursor) {
      cursor = templateEnd - 1;
      continue;
    }
    if (source[cursor] === '{') {
      const expressionEnd = skipBraces(source, cursor);
      expressions.push({ start: cursor, end: expressionEnd });
      cursor = expressionEnd - 1;
      continue;
    }
    if (source[cursor] === '>') {
      let previous = cursor - 1;
      while (previous > start && /\s/.test(source[previous])) previous--;
      return {
        start,
        end: cursor + 1,
        name,
        selfClosing: source[previous] === '/',
        expressions
      };
    }
  }
  return null;
}

function readAttributes(tagText, tagName) {
  const attributes = [];
  let cursor = tagName.length + 1;
  const end = tagText.length - 1;

  while (cursor < end) {
    while (cursor < end && /\s/.test(tagText[cursor])) cursor++;
    if (tagText[cursor] === '/' || tagText[cursor] === '>') break;
    if (tagText[cursor] === '{') {
      cursor = skipBraces(tagText, cursor);
      continue;
    }
    if (!ATTRIBUTE_NAME_START.test(tagText[cursor] || '')) {
      cursor++;
      continue;
    }

    const start = cursor++;
    while (cursor < end && ATTRIBUTE_NAME_CHAR.test(tagText[cursor])) cursor++;
    const name = tagText.slice(start, cursor);
    let valueEnd = cursor;
    let afterName = cursor;
    while (afterName < end && /\s/.test(tagText[afterName])) afterName++;

    if (tagText[afterName] === '=') {
      cursor = afterName + 1;
      while (cursor < end && /\s/.test(tagText[cursor])) cursor++;
      if (tagText[cursor] === '"' || tagText[cursor] === "'") {
        cursor = skipQuoted(tagText, cursor);
      } else if (tagText[cursor] === '{') {
        cursor = skipBraces(tagText, cursor);
      } else if (tagText[cursor] === '<') {
        const valueTag = readOpeningTag(tagText, cursor);
        cursor = valueTag ? valueTag.end : cursor + 1;
      } else {
        while (cursor < end && !/[\s/>]/.test(tagText[cursor])) cursor++;
      }
      valueEnd = cursor;
    }

    attributes.push({ name, start, end: valueEnd });
    cursor = Math.max(cursor, start + 1);
  }
  return attributes;
}

function addAttributes(tagText, tag, missing, tagIndent) {
  if (!missing.length) return tagText;

  let closeIndex = tagText.length - 1;
  let token = '>';
  if (tag.selfClosing) {
    while (closeIndex > 0 && /\s/.test(tagText[closeIndex - 1])) closeIndex--;
    closeIndex--;
    token = '/>';
  }

  const beforeClose = tagText.slice(0, closeIndex).trimEnd();
  const hasExistingAttributes = readAttributes(tagText, tag.name).length > 0;
  const multiline = /[\r\n]/.test(tagText);
  const newline = tagText.includes('\r\n') ? '\r\n' : tagText.includes('\r') ? '\r' : '\n';
  const attrIndentMatch = tagText.match(/\r?\n([ \t]+)[A-Za-z_$]/);
  const attrIndent = attrIndentMatch?.[1] || `${tagIndent}  `;
  const propLines = missing.join(multiline ? `${newline}${attrIndent}` : ' ');

  if (multiline || (tag.selfClosing && !hasExistingAttributes)) {
    return `${beforeClose}${newline}${attrIndent}${propLines}${newline}${tagIndent}${token}`;
  }

  return `${beforeClose} ${propLines}${tag.selfClosing ? ' ' : ''}${token}`;
}

function updateOpeningTag(tagText, tag, replacements, tagIndent) {
  const attributes = readAttributes(tagText, tag.name);
  const missing = [];
  const edits = [];

  for (const [propName, replacement] of replacements) {
    const matches = attributes.filter(attribute => attribute.name === propName);
    if (!matches.length) {
      missing.push(replacement);
      continue;
    }
    for (const attribute of matches) edits.push({ start: attribute.start, end: attribute.end, text: replacement });
  }

  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    tagText = tagText.slice(0, edit.start) + edit.text + tagText.slice(edit.end);
  }
  return missing.length ? addAttributes(tagText, tag, missing, tagIndent) : tagText;
}

function rewriteOpeningTag(source, tag, componentName, replacements, tagIndent) {
  let tagText = source.slice(tag.start, tag.end);
  for (const expression of [...tag.expressions].reverse()) {
    const start = expression.start - tag.start;
    const end = expression.end - tag.start;
    const inner = source.slice(expression.start + 1, expression.end - 1);
    const rewritten = rewriteJsxSource(inner, componentName, replacements);
    tagText = tagText.slice(0, start + 1) + rewritten + tagText.slice(end - 1);
  }

  return tag.name === componentName ? updateOpeningTag(tagText, tag, replacements, tagIndent) : tagText;
}

function readJsxOpeningTag(source, start) {
  if (source.startsWith('<>', start)) {
    return { start, end: start + 2, name: '', selfClosing: false, expressions: [] };
  }
  return readOpeningTag(source, start);
}

function rewriteTemplateLiteral(source, start, componentName, replacements) {
  const chunks = [];
  let copiedThrough = start;

  for (let cursor = start + 1; cursor < source.length; cursor++) {
    if (source[cursor] === '\\') {
      cursor++;
      continue;
    }
    if (source[cursor] === '`') {
      chunks.push(source.slice(copiedThrough, cursor + 1));
      return { text: chunks.join(''), end: cursor + 1 };
    }
    if (source[cursor] !== '$' || source[cursor + 1] !== '{') continue;

    const expressionEnd = skipBraces(source, cursor + 1);
    if (source[expressionEnd - 1] !== '}') return { text: source.slice(start), end: source.length };
    chunks.push(source.slice(copiedThrough, cursor + 2));
    chunks.push(rewriteJsxSource(source.slice(cursor + 2, expressionEnd - 1), componentName, replacements), '}');
    copiedThrough = expressionEnd;
    cursor = expressionEnd - 1;
  }

  chunks.push(source.slice(copiedThrough));
  return { text: chunks.join(''), end: source.length };
}

function readClosingTag(source, start) {
  if (!source.startsWith('</', start)) return null;
  if (source.startsWith('</>', start)) return { name: '', end: start + 3 };

  let cursor = start + 2;
  if (!TAG_NAME_START.test(source[cursor] || '')) return null;
  cursor++;
  while (cursor < source.length && TAG_NAME_CHAR.test(source[cursor])) cursor++;
  const name = source.slice(start + 2, cursor);
  while (cursor < source.length && /\s/.test(source[cursor])) cursor++;
  return source[cursor] === '>' ? { name, end: cursor + 1 } : null;
}

function getTagIndent(source, start) {
  const lineStart = Math.max(source.lastIndexOf('\n', start - 1), source.lastIndexOf('\r', start - 1)) + 1;
  const linePrefix = source.slice(lineStart, start);
  return /^[ \t]*$/.test(linePrefix) ? linePrefix : '';
}

function rewriteJsxElement(source, start, componentName, replacements) {
  const tag = readJsxOpeningTag(source, start);
  if (!tag) return null;

  const opening = rewriteOpeningTag(source, tag, componentName, replacements, getTagIndent(source, start));
  if (tag.selfClosing) return { text: opening, end: tag.end };

  const chunks = [opening];
  let copiedThrough = tag.end;
  let cursor = tag.end;

  while (cursor < source.length) {
    if (source[cursor] === '<' && source[cursor + 1] === '/') {
      const closing = readClosingTag(source, cursor);
      if (closing && closing.name === tag.name) {
        chunks.push(source.slice(copiedThrough, closing.end));
        return { text: chunks.join(''), end: closing.end };
      }
    }

    if (source[cursor] === '{') {
      const expressionEnd = skipBraces(source, cursor);
      const hasClosingBrace = source[expressionEnd - 1] === '}';
      const expressionBodyEnd = hasClosingBrace ? expressionEnd - 1 : expressionEnd;
      chunks.push(source.slice(copiedThrough, cursor + 1));
      chunks.push(rewriteJsxSource(source.slice(cursor + 1, expressionBodyEnd), componentName, replacements));
      if (hasClosingBrace) chunks.push('}');
      copiedThrough = expressionEnd;
      cursor = expressionEnd;
      continue;
    }

    if (source[cursor] === '<') {
      const nested = rewriteJsxElement(source, cursor, componentName, replacements);
      if (nested) {
        chunks.push(source.slice(copiedThrough, cursor), nested.text);
        copiedThrough = nested.end;
        cursor = nested.end;
        continue;
      }
    }

    // JSX child text is not JavaScript: quotes and comment markers are ordinary text here.
    cursor++;
  }

  chunks.push(source.slice(copiedThrough));
  return { text: chunks.join(''), end: source.length };
}

function rewriteJsxSource(source, componentName, replacements) {
  const chunks = [];
  const braces = [];
  let copiedThrough = 0;
  let afterBlock = false;

  for (let cursor = 0; cursor < source.length; cursor++) {
    const commentEnd = skipComment(source, cursor);
    if (commentEnd !== cursor) {
      cursor = commentEnd - 1;
      continue;
    }
    const quotedEnd = skipQuoted(source, cursor);
    if (quotedEnd !== cursor) {
      afterBlock = false;
      cursor = quotedEnd - 1;
      continue;
    }
    if (source[cursor] === '`') {
      const template = rewriteTemplateLiteral(source, cursor, componentName, replacements);
      chunks.push(source.slice(copiedThrough, cursor), template.text);
      copiedThrough = template.end;
      afterBlock = false;
      cursor = template.end - 1;
      continue;
    }
    const regexEnd = skipRegexLiteral(source, cursor, afterBlock);
    if (regexEnd !== cursor) {
      afterBlock = false;
      cursor = regexEnd - 1;
      continue;
    }
    if (source[cursor] === '<') {
      const element = rewriteJsxElement(source, cursor, componentName, replacements);
      if (element) {
        chunks.push(source.slice(copiedThrough, cursor), element.text);
        copiedThrough = element.end;
        afterBlock = false;
        cursor = element.end - 1;
        continue;
      }
    }
    if (source[cursor] === '{') {
      braces.push(cursor);
      afterBlock = false;
    } else if (source[cursor] === '}') {
      const openingBrace = braces.pop();
      afterBlock = openingBrace === undefined ? false : isBlockOpeningBrace(source, openingBrace);
    } else if (!afterBlock || !/\s/.test(source[cursor])) {
      afterBlock = false;
    }
  }

  chunks.push(source.slice(copiedThrough));
  return chunks.join('');
}

export function rewriteJsxProps(source, componentName, replacements) {
  if (typeof source !== 'string' || !source || typeof componentName !== 'string' || !componentName) return source;
  if (!Array.isArray(replacements) || !replacements.length) return source;
  const valid = replacements.filter(
    ([name, replacement]) =>
      typeof name === 'string' &&
      ATTRIBUTE_NAME.test(name) &&
      typeof replacement === 'string' &&
      (replacement === name || replacement.startsWith(`${name}=`))
  );
  return valid.length ? rewriteJsxSource(source, componentName, valid) : source;
}

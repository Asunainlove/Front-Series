/**
 * Utility functions for generating dynamic code examples based on prop values.
 */
import { rewriteJsxProps } from './jsxTagRewriter.js';

/**
 * Formats a prop value for JSX display.
 * - Strings: "value"
 * - Numbers: {123}
 * - Booleans: {true}
 * - Arrays/Objects: a safe JSX expression
 * - Functions: shown as reference
 */
const ATTRIBUTE_NAME = /^[A-Za-z_$][\w$]*(?:[-:][A-Za-z_$][\w$]*)*$/;
const RESERVED_IDENTIFIERS = new Set([
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
  'let',
  'static',
  'implements',
  'interface',
  'package',
  'private',
  'protected',
  'public'
]);

export function isValidJsxAttributeName(value) {
  return typeof value === 'string' && ATTRIBUTE_NAME.test(value);
}

function isPlainObject(value) {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function comparePropValues(value, defaultValue, pairs) {
  if (Object.is(value, defaultValue)) return true;
  if (value === null || defaultValue === null || typeof value !== 'object' || typeof defaultValue !== 'object') {
    return false;
  }
  if (Array.isArray(value) !== Array.isArray(defaultValue)) return false;
  if (Array.isArray(value) && value.length !== defaultValue.length) return false;

  if (value instanceof Date || defaultValue instanceof Date) {
    return value instanceof Date && defaultValue instanceof Date && Object.is(value.getTime(), defaultValue.getTime());
  }
  if (!Array.isArray(value) && (!isPlainObject(value) || !isPlainObject(defaultValue))) return false;
  if (Object.getPrototypeOf(value) !== Object.getPrototypeOf(defaultValue)) return false;

  let matches = pairs.get(value);
  if (matches?.has(defaultValue)) return true;
  if (!matches) {
    matches = new WeakSet();
    pairs.set(value, matches);
  }
  matches.add(defaultValue);

  const valueKeys = Object.keys(value);
  const defaultKeys = Object.keys(defaultValue);
  if (valueKeys.length !== defaultKeys.length) return false;
  return valueKeys.every(
    key => Object.hasOwn(defaultValue, key) && comparePropValues(value[key], defaultValue[key], pairs)
  );
}

export function samePropValue(value, defaultValue) {
  try {
    return comparePropValues(value, defaultValue, new WeakMap());
  } catch {
    return false;
  }
}

function jsStringLiteral(value) {
  return JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildJsExpression(value, ancestors) {
  if (value === null) return 'null';
  if (typeof value === 'string') return jsStringLiteral(value);
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'undefined') return 'undefined';
  if (typeof value === 'bigint') return value + 'n';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'Number.NaN';
    if (value === Infinity) return 'Number.POSITIVE_INFINITY';
    if (value === -Infinity) return 'Number.NEGATIVE_INFINITY';
    if (Object.is(value, -0)) return '-0';
    return String(value);
  }
  if (typeof value !== 'object') return undefined;
  if (ancestors.has(value)) return undefined;

  if (value instanceof Date) {
    const timestamp = value.getTime();
    return Number.isNaN(timestamp) ? 'new Date(Number.NaN)' : 'new Date(' + jsStringLiteral(value.toISOString()) + ')';
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const items = [];
      for (let index = 0; index < value.length; index++) {
        if (!Object.hasOwn(value, index)) {
          items.push('');
          continue;
        }
        const expression = buildJsExpression(value[index], ancestors);
        if (expression === undefined) return undefined;
        items.push(expression);
      }
      const trailingHole = value.length > 0 && !Object.hasOwn(value, value.length - 1);
      return '[' + items.join(',') + (trailingHole ? ',' : '') + ']';
    }
    if (!isPlainObject(value)) return undefined;

    const fields = [];
    const entries = [];
    let hasProtoKey = false;
    for (const key of Object.keys(value)) {
      const expression = buildJsExpression(value[key], ancestors);
      if (expression === undefined) return undefined;
      if (key === '__proto__') hasProtoKey = true;
      fields.push(jsStringLiteral(key) + ':' + expression);
      entries.push('[' + jsStringLiteral(key) + ',' + expression + ']');
    }
    return hasProtoKey ? 'Object.fromEntries([' + entries.join(',') + '])' : '{' + fields.join(',') + '}';
  } finally {
    ancestors.delete(value);
  }
}

function jsExpression(value) {
  try {
    const expression = buildJsExpression(value, new WeakSet());
    return expression === undefined ? null : '{' + expression + '}';
  } catch {
    return null;
  }
}

function hasUnsupportedJsxControl(value) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (
      code <= 8 ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      (code >= 127 && code <= 159) ||
      code === 0x2028 ||
      code === 0x2029 ||
      (code >= 0xdc00 && code <= 0xdfff)
    ) {
      return true;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      index++;
    }
  }
  return false;
}

export function formatPropValue(value, propName) {
  if (value === undefined) {
    return '{undefined}';
  }

  if (value === null) {
    return '{null}';
  }

  const type = typeof value;

  if (type === 'string') {
    if (hasUnsupportedJsxControl(value)) {
      const serialized = JSON.stringify(value)
        .replace(/[{}]/g, char => (char === '{' ? '\\u007b' : '\\u007d'))
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
      return `{${serialized}}`;
    }

    const escaped = value
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('\r', '&#13;')
      .replaceAll('\n', '&#10;')
      .replaceAll('\t', '&#9;');
    return `"${escaped}"`;
  }

  if (type === 'number') {
    if (Number.isNaN(value)) return '{Number.NaN}';
    if (value === Infinity) return '{Number.POSITIVE_INFINITY}';
    if (value === -Infinity) return '{Number.NEGATIVE_INFINITY}';
    if (Object.is(value, -0)) return '{-0}';
    return `{${value}}`;
  }

  if (type === 'bigint') {
    return `{${value}n}`;
  }

  if (type === 'boolean') {
    return value ? '' : `{${value}}`; // true props can be just the prop name
  }

  if (type === 'function') {
    const functionName = value.name;
    if (functionName && /^[A-Za-z_$][\w$]*$/.test(functionName) && !RESERVED_IDENTIFIERS.has(functionName)) {
      return `{${functionName}}`;
    }
    if (!isValidJsxAttributeName(propName)) return null;
    const handlerName = propName
      .split(/[-:]/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join('');
    return `{handle${handlerName}}`;
  }

  if (Array.isArray(value) || type === 'object') {
    return jsExpression(value);
  }

  return null;
}

function formattedPropEntries(props, defaultProps, options = {}) {
  if (!props || typeof props !== 'object') return [];
  const { exclude = [], include = [] } = options || {};
  const excluded = Array.isArray(exclude) ? exclude : [];
  const included = Array.isArray(include) ? include : [];

  return Object.entries(props).flatMap(([key, value]) => {
    if (!isValidJsxAttributeName(key) || excluded.includes(key)) return [];
    if (
      !included.includes(key) &&
      samePropValue(value, Object.hasOwn(defaultProps || {}, key) ? defaultProps[key] : undefined)
    ) {
      return [];
    }
    if (!included.includes(key) && (value === undefined || value === null)) return [];

    const formatted = formatPropValue(value, key);
    if (formatted === null) return [];
    return [[key, typeof value === 'boolean' && value ? key : `${key}=${formatted}`]];
  });
}

/**
 * Generates JSX props string from a props object.
 *
 * @param {Object} props - Current prop values
 * @param {Object} defaultProps - Default prop values (to skip unchanged ones)
 * @param {Object} options - Options for formatting
 * @param {string[]} options.exclude - Props to exclude from output
 * @param {string[]} options.include - Props to always include (even if default)
 * @param {number} options.indent - Indentation spaces (default: 2)
 * @returns {string} Formatted props string for JSX
 */
export function generatePropsString(props, defaultProps = {}, options = {}) {
  const { indent = 2 } = options || {};
  const indentCount = Number.isInteger(indent) ? Math.max(0, Math.min(indent, 32)) : 2;
  const indentStr = ' '.repeat(indentCount);
  return formattedPropEntries(props, defaultProps, options)
    .map(([, replacement]) => `${indentStr}${replacement}`)
    .join('\n');
}

/**
 * Injects dynamic props into a usage code template, updating only the named JSX component.
 *
 * @param {string} usageTemplate - The JSX usage template
 * @param {string} componentName - Name of the component (e.g., 'BlurText')
 * @param {Object} props - Current prop values
 * @param {Object} defaultProps - Default prop values
 * @param {Object} options - Options for formatting
 * @returns {string} Updated usage code
 */
export function injectPropsIntoUsage(usageTemplate, componentName, props, defaultProps = {}, options = {}) {
  const { exclude = ['className', 'key', 'ref'], include = [] } = options || {};
  const replacements = formattedPropEntries(props, defaultProps, { exclude, include });
  return rewriteJsxProps(usageTemplate, componentName, replacements);
}
/**
 * Creates a simple usage example for a component with given props.
 *
 * @param {string} componentName - Name of the component
 * @param {string} importPath - Import path for the component
 * @param {Object} props - Props to include in the example
 * @param {Object} defaultProps - Default props (used to filter unchanged values)
 * @param {Object} options - Additional options
 * @returns {string} Complete usage example code
 */
export function createUsageExample(componentName, importPath, props, defaultProps = {}, options = {}) {
  const { exclude = ['key', 'ref'], children = null, callbacks = {} } = options;

  const propsString = generatePropsString(props, defaultProps, { exclude, indent: 2 });

  // Generate callback declarations
  const callbackDeclarations = Object.entries(callbacks)
    .map(([name, body]) => {
      return `const ${name} = () => {\n  ${body}\n};`;
    })
    .join('\n\n');

  const callbackSection = callbackDeclarations ? `\n${callbackDeclarations}\n` : '';

  const componentJsx = children
    ? `<${componentName}${propsString ? `\n${propsString}` : ''}>\n  ${children}\n</${componentName}>`
    : `<${componentName}${propsString ? `\n${propsString}\n` : ' '}/>`;

  return `import ${componentName} from "${importPath}";
${callbackSection}
${componentJsx}`;
}

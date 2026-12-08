import { formatPropValue, isValidJsxAttributeName, samePropValue } from '../../utils/codeGeneration.js';
import { rewriteJsxProps } from '../../utils/jsxTagRewriter.js';

/**
 * Injects current prop values into matching JSX elements in a usage snippet.
 * Existing values are updated only inside opening tags named by componentName.
 */
export function injectPropsIntoCode(usageCode, props, defaultProps = {}, componentName, demoOnlyProps = []) {
  if (typeof usageCode !== 'string' || !usageCode || !props || typeof props !== 'object' || !componentName) {
    return usageCode;
  }

  const demoOnlySet = new Set(Array.isArray(demoOnlyProps) ? demoOnlyProps : []);
  const replacements = [];
  for (const [name, value] of Object.entries(props)) {
    if (
      demoOnlySet.has(name) ||
      !isValidJsxAttributeName(name) ||
      samePropValue(value, Object.hasOwn(defaultProps || {}, name) ? defaultProps[name] : undefined)
    ) {
      continue;
    }

    const formatted = formatPropValue(value, name);
    if (formatted === null) continue;
    replacements.push([name, typeof value === 'boolean' && value ? name : `${name}=${formatted}`]);
  }

  return rewriteJsxProps(usageCode, componentName, replacements);
}

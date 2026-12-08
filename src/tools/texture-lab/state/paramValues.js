const COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const isColor = value => typeof value === 'string' && COLOR.test(value);

export function normalizeParamValue(param, value) {
  switch (param.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
      const min = Number.isFinite(param.min) ? param.min : -Infinity;
      const max = Number.isFinite(param.max) ? param.max : Infinity;
      return Math.min(Math.max(value, min), max);
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'select':
      return param.options.some(option => option.value === value) ? value : undefined;
    case 'color':
      return isColor(value) ? value : undefined;
    case 'colors': {
      if (!Array.isArray(value)) return undefined;
      const max = Number.isInteger(param.max) && param.max >= 0 ? param.max : value.length;
      const min = Number.isInteger(param.min) && param.min >= 0 ? param.min : 0;
      const colors = value.slice(0, max);
      return colors.length >= min && colors.every(isColor) ? colors : undefined;
    }
    case 'text':
      if (typeof value !== 'string') return undefined;
      return Number.isInteger(param.maxLength) && param.maxLength >= 0 ? value.slice(0, param.maxLength) : value;
    default:
      return undefined;
  }
}

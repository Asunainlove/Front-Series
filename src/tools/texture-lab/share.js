import { EFFECTS, blendFor, defaultParams } from './effects';
import { encodeBase64Url } from './base64Url.js';
import { parseStylePayload } from './stylePayload.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function compactLayers(layers) {
  return layers.map(layer => {
    const defaults = defaultParams(EFFECTS[layer.type]);
    const params = Object.fromEntries(
      Object.entries(layer.params).filter(([key, value]) => !same(value, defaults[key]))
    );
    const item = { type: layer.type };
    if (Object.keys(params).length) item.params = params;
    if (layer.mix !== 1) item.mix = Math.round(layer.mix * 1000) / 1000;
    if (layer.blend && layer.blend !== blendFor(layer.type)) item.blend = layer.blend;
    if (layer.visible === false) item.visible = false;
    return item;
  });
}

const validLayers = (layers, version) =>
  Array.isArray(layers)
    ? layers
        .filter(item => item && typeof item.type === 'string' && EFFECTS[item.type])
        .map(item => (version >= 2 || item.blend ? item : { ...item, blend: 'normal' }))
    : null;

export const lookJson = (layers, name = 'Texture Lab style') =>
  JSON.stringify({ name, version: 2, layers: compactLayers(layers) }, null, 2);

export const shareUrl = layers => {
  const payload = encodeBase64Url(JSON.stringify({ v: 2, layers: compactLayers(layers) }));
  return `${window.location.origin}${window.location.pathname}#style=${payload}`;
};

export function decodeLook(text) {
  const look = parseStylePayload(text);
  return look ? validLayers(look.layers, look.v ?? look.version) : null;
}

export const readSharedLook = () => (window.location.hash ? decodeLook(window.location.hash) : null);

export const isStyleFile = file =>
  Boolean(file) && (file.type === 'application/json' || /\.json$/i.test(file.name || ''));

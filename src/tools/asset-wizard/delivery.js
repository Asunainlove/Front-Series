import { responsiveBoardCss } from './deviceFrames.js';
import { resolvePreview } from './assemblyRuntime.js';
import { getAdapter } from './adapterRegistry.js';
import { references } from './catalog.js';
import { sourceRecord, licenseUrl } from './sources.js';
import { packJournalDocument } from './documentCodec.js';

export function download(name, type, body) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function listReferences(s) {
  return references
    .filter(reference => s.candidateSessions[reference.kind].includes(reference.sourceId))
    .map(r => ({ name: r.name, ...sourceRecord(r.sourceId), previewStatus: r.previewStatus, use: 'reference-only' }));
}

export function manifest(s, journal) {
  return JSON.stringify(
    packJournalDocument({
      schemaVersion: s.schemaVersion,
      distributionPolicy: 'public-registry-links',
      journal,
      project: s.project,
      componentLibrary: s.componentAssets,
      animationLibrary: s.animationAssets,
      referenceOnly: listReferences(s),
      layoutLibrary: { pages: s.pages, layouts: s.layouts },
      assembly: { bindings: s.bindings },
      breakpoints: { phone: '<=600px', tablet: '601–900px', desktop: '>900px' },
      runtime: {
        note: 'React Bits assets are distributed as official registry links; the target project installs them at assembly time.',
        noRemoteExecution: true
      }
    }),
    null,
    2
  );
}

export function brief(s) {
  return [
    `# ${s.project.name}`,
    `类型：${s.project.type}`,
    '## 实施提示',
    '根据语义布局实现响应式页面。每个槽位使用最新保存且可实时预览的组件方案；没有可预览方案时保留占位。尊重 reduced-motion，不执行任意远程模块。',
    '## 页面与当前装配',
    ...s.pages.flatMap(page => [
      `### ${page.name}`,
      ...page.slots.map(slot => {
        const match = resolvePreview(s, slot);
        return `- ${slot.name}：${match?.component.name || '占位'}（${slot.role}）`;
      })
    ]),
    '## 独立资产与安装来源',
    ...[...s.componentAssets, ...s.animationAssets].map(asset => {
      const adapter = getAdapter(asset.sourceId);
      return `- ${asset.name}：${asset.sourceId} v${asset.sourceVersion} ${JSON.stringify(asset.props)}\n  - Registry：${asset.registryUrl || adapter?.registryUrl || '无'}\n  - 安装：${asset.installCommand || adapter?.installCommand || '按素材包资源清单处理'}\n  - 预览：${asset.previewStatus || 'installable-link'}`;
    }),
    '## 分发说明',
    '上游许可及版权声明：' + licenseUrl,
    '组件和动效采用官方 registry 链接分发，不复制上游整套源码。已适配资产可以在工作台真实预览并绑定；仅链接资产保留原版本、安装命令和文档，等待目标项目安装或后续 adapter。',
    ...listReferences(s).map(reference => `- ${reference.name}：${reference.registryUrl}（${reference.previewStatus}）`)
  ].join('\n\n');
}

const esc = value =>
  String(value).replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );

function staticAssetMarkup(asset) {
  const adapter = getAdapter(asset.sourceId);
  if (asset.sourceId === 'local/heading') return `<h2>${esc(asset.props.text)}</h2>`;
  if (asset.sourceId === 'local/search')
    return `<input aria-label="搜索内容" placeholder="${esc(asset.props.placeholder)}"><button disabled>搜索</button>`;
  if (asset.sourceId === 'local/subscribe')
    return `<input type="email" aria-label="电子邮箱" placeholder="name@example.com"><button disabled>${esc(asset.props.buttonText)}</button>`;
  return `<div class="asset-link"><strong>${esc(asset.name)}</strong><span>${esc(adapter?.name || asset.sourceId)} · 目标项目安装后渲染</span><code>${esc(asset.installCommand || adapter?.installCommand || 'registry link unavailable')}</code></div>`;
}

export function staticPreview(s) {
  const css = { desktop: '', tablet: '', phone: '' };
  const pages = s.pages
    .map(
      (page, pageIndex) =>
        `<section id="p${pageIndex}"><h2>${esc(page.name)}</h2><main>${page.slots
          .map((slot, slotIndex) => {
            const id = `s${pageIndex}-${slotIndex}`;
            for (const device of Object.keys(css)) {
              const box = s.layouts[slot.id]?.[device];
              if (box) css[device] += `#${id}{left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%}`;
            }
            const match = resolvePreview(s, slot);
            let html = `<span>${esc(slot.name)} · 暂无可预览的组件</span>`;
            if (match) {
              html = staticAssetMarkup(match.component);
              html = match.animations.reduceRight(
                (child, animation) =>
                  animation.sourceId === 'local/rise' || animation.sourceId === 'local/fade'
                    ? `<div class="motion" style="animation:${animation.sourceId === 'local/rise' ? 'rise' : 'fade'} ${animation.props.durationMs}ms both">${child}</div>`
                    : `<div class="asset-motion">${esc(animation.name)} · ${esc(animation.installCommand || getAdapter(animation.sourceId)?.installCommand || 'install in target project')}<div>${child}</div></div>`,
                html
              );
            }
            return `<div class="slot" id="${id}">${html}</div>`;
          })
          .join('')}</main></section>`
    )
    .join('');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.project.name)}</title><style>*{box-sizing:border-box}body{font:16px system-ui;margin:2vw;background:#11151c;color:#f4f5f7}h1,h2,nav{overflow-wrap:anywhere}main{position:relative;border:1px solid #48546b}${responsiveBoardCss('main')}.slot{position:absolute;overflow:auto;padding:8px;border:1px dashed #64748b}a{color:#b5cbff}input,button{max-width:100%;padding:8px}h2{margin:.4em 0}.asset-link{display:grid;gap:6px;padding:10px;border:1px solid #53607b;border-radius:10px;background:#1b2331}.asset-link span{color:#aeb9cc;font-size:12px}.asset-link code{font-size:11px;white-space:pre-wrap;color:#d1d8ff}.asset-motion{padding:8px;border:1px dashed #59657c;border-radius:8px;font-size:12px}.motion{animation-fill-mode:both}@keyframes fade{from{opacity:0}}@keyframes rise{from{transform:translateY(10px)}}@media(prefers-reduced-motion:reduce){.motion{animation:none!important}}${css.desktop}@media(max-width:900px){${css.tablet}}@media(max-width:600px){${css.phone}}</style><h1>${esc(s.project.name)}</h1><p>静态装配快照 · 表单不提交；真实 React Bits 组件通过 registry 链接分发。</p><nav>${s.pages.map((page, index) => `<a href="#p${index}">${esc(page.name)}</a>`).join(' · ')}</nav>${pages}</html>`;
}

import { zipSync, strToU8 } from 'fflate';
import { brief } from './delivery.js';
import { manifest } from './projectManifest.js';
import { appFiles, EXPORTED_NODE_MIN } from './exportApp.js';
import { PACKAGE_LIMIT } from './archiveFormat.js';
import { license, licenseUrl } from './sources.js';
const json = value => JSON.stringify(value, null, 2);

export function packageFiles(state, journal) {
  const app = appFiles(state);
  const assets = [...state.componentAssets, ...state.animationAssets];
  return {
    ...app,
    'project.json': manifest(state, journal),
    'component-library/manifest.json': json(state.componentAssets),
    'animation-library/manifest.json': json(state.animationAssets),
    'layout-library/layout.json': json({ pages: state.pages, layouts: state.layouts }),
    'assembly/assembly.json': json(state.bindings),
    'assembly/adapters.json': json(
      assets.map(a => ({
        assetId: a.assetId,
        sourceId: a.sourceId,
        sourceVariant: a.sourceVariant,
        previewStatus: a.previewStatus
      }))
    ),
    'AI-BRIEF.md': brief(state),
    'prompts/implement.md':
      '按 layout-library 的三个断点布置页面。用 assembly 中每个槽位最新保存的可预览方案找到组件和有序动效。复用 app 中的渲染入口。为表单接入业务接口时保留可访问名称和减少动效设置。',
    'ASSETS.md': [
      '# 安装清单',
      ...assets.map(a =>
        [a.name, a.registryId || a.sourceId, a.pinnedUrl || '工作台基础组件', ...(a.dependencies || [])].join(' · ')
      )
    ].join('\n\n'),
    'LICENSES.md': [
      '# 许可与来源',
      '公开组件来自 David Haz / React Bits。上游版权与使用条件随所选组件保留。',
      license,
      licenseUrl,
      '本素材包分发链接、布局、参数和装配代码。目标项目从官方 registry 安装上游组件。'
    ].join('\n\n'),
    'README.md':
      '# ' +
      state.project.name +
      `\n\n在 app 目录使用 Node.js ${EXPORTED_NODE_MIN} 或以上版本运行以下命令。首次安装依赖和选用的公开组件需要网络。` +
      '\n\n```sh\nnpm install\nnpm run assets\nnpm run dev\n```\n\n用 npm run build 生成静态站点。有对应版本的本地 registry 时，可执行 npm run assets -- /path/to/public/r。组件库包含所有保存项；装配应用按每个槽位最后保存的方案使用对应的分发版本。\n\n把 ZIP 或 project.json 导回工作台可继续编辑。'
  };
}

export function exportPackage(state, journal) {
  const files = Object.entries(packageFiles(state, journal)).map(([name, content]) => [name, strToU8(content)]);
  if (
    files.some(([, v]) => v.length > PACKAGE_LIMIT) ||
    files.reduce((n, [, v]) => n + v.length, 0) > PACKAGE_LIMIT - 16384
  )
    throw Error('素材包过大，请拆分项目');
  return zipSync(Object.fromEntries(files), { level: 0 });
}

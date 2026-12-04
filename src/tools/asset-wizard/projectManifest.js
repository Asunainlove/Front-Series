import { references } from './catalog.js';
import { prepareJournalDocument } from './documentCodec.js';
import { sourceRecord } from './sources.js';

export function listReferences(s) {
  return references
    .filter(reference => s.candidateSessions[reference.kind].includes(reference.sourceId))
    .map(r => ({ name: r.name, ...sourceRecord(r.sourceId), previewStatus: r.previewStatus, use: 'reference-only' }));
}

// JSON backup is available as soon as the editor opens, without loading the assembly or ZIP code.
export function manifest(s, journal) {
  return prepareJournalDocument({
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
  }).serialized;
}

import { studioExampleDefinitions } from './studioExampleDefinitions.js';

export const assemblyExamples = studioExampleDefinitions.map(example => {
  const { id, cover, name, projectType, description, openLabel, components, motions = [], pages } = example;
  return {
    id,
    cover: cover || id + '.webp',
    name,
    projectType,
    description,
    openLabel,
    pageCount: pages.length,
    assetCount: components.length + motions.length
  };
});

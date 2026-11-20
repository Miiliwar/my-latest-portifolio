export const defaultHeroPortraitUrl = '/hero-portrait.png';
export const legacyStoredHeroPortraitUrl = '/manus-storage/public/portfolio/portrait/88c99a4a-aef8-4c04-8ffe-a0d747037843.jpg';

export function getEffectiveHeroPortraitUrl(portraitUrl) {
  return portraitUrl && portraitUrl !== legacyStoredHeroPortraitUrl
    ? portraitUrl
    : defaultHeroPortraitUrl;
}

// Query-only art direction switch. Never persist a preview choice to the
// campaign. Shared modules must also check for an actual Harbour scene.
const view=typeof location==='undefined'?undefined:new URLSearchParams(location.search);
export const harbourPolish=view?.get('harbourPolish')!=='0';
// Opt out of the lens and its matched lighting together. A saved quality
// level and the camera motion setting never determine the art direction.
export const harbourCinema=harbourPolish&&view?.get('harbourCinema')!=='0'&&view?.get('film')!=='0';


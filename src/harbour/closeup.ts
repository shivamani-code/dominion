import {harbourCinema} from './polish.ts';
// Presentation-only comparison, independent of career and quality settings.
export const closeDetail=harbourCinema&&typeof location!=='undefined'&&
 new URLSearchParams(location.search).get('harbourClose')!=='0';

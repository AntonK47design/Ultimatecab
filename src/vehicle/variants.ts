import type { CarId } from '../config/cars';
import { cabDesigns, cabSilhouette, defaultCab } from './cabDesigns';
import { defaultLondon, londonDesigns } from './londonDesigns';
import { defaultVespa, vespaDesigns, vespaSilhouette } from './vespaMesh';

/**
 * Unlockable looks of every garage vehicle (garage "Models" tab): body styles of the yellow cab,
 * the London taxi's designs and the scooter's trims. Ids are unique across all vehicles.
 */
export interface Variant {
  id: string;
  car: CarId;
  price: number;
  /** card colour (null: the taxi yellow of the page) */
  color: number | null;
  silhouette: () => string;
}

export const VARIANTS: Record<CarId, Variant[]> = {
  cab: cabDesigns.map((d) => ({ id: d.id, car: 'cab', price: d.price, color: null, silhouette: () => cabSilhouette(d) })),
  london: londonDesigns.map((d) => ({ id: d.id, car: 'london', price: d.price, color: d.paint ?? 0x1e1e24, silhouette: () => cabSilhouette(d) })),
  vespa: vespaDesigns.map((d) => ({ id: d.id, car: 'vespa', price: d.price, color: d.paint, silhouette: () => vespaSilhouette(d) })),
};

export const defaultLook: Record<CarId, string> = { cab: defaultCab, london: defaultLondon, vespa: defaultVespa };

export const allVariants = () => [...VARIANTS.cab, ...VARIANTS.london, ...VARIANTS.vespa];
export const findVariant = (id: string) => allVariants().find((v) => v.id === id);

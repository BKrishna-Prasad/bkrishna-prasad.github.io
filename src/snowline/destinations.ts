import { site } from '../config/site';
import { rideMinima } from './profile.mjs';
import { memoryRegistry } from './recall-model.mjs';

export const snowlineDestinations = memoryRegistry.map(({ id: destinationId, basinId, bits }) => {
  const destination = site.navigation.find(({ id }) => id === destinationId);
  const basin = rideMinima.find(({ id }) => id === basinId);

  if (!destination || !basin) {
    throw new Error(`Snowline destination "${destinationId}" requires a route and terrain minimum "${basinId}".`);
  }

  return { ...destination, basin, bits };
});

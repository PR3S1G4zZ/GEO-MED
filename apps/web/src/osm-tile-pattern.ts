// Cache only tiles requested during use; never prefetch a region.
export const osmTilePattern = /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/i;

/**
 * The camera settings the Darkroom loupe prints under a photo: aperture, shutter and ISO.
 * The gallery `settings` field looks like "f/2.8,1/500s,ISO 32,9mm"; the focal length is dropped.
 * @param {string | undefined} settings
 * @returns {string} Empty when there is nothing to show.
 */
export const formatSettings = (settings) =>
  (settings ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !/mm$/.test(part))
    .join(' · ');

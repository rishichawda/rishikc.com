const COMPANY_SUFFIX = /^(corporation|corp\.?|co\.?,?|ltd\.?|inc\.?)$/i;

/**
 * The camera as the viewer shows it. A record keeps what the file's metadata says, which often repeats the maker and
 * adds a company suffix ("MAKER CORPORATION MAKER MODEL") or writes the maker in capitals. The company suffix and a
 * repeated maker name are dropped, and a maker written in capitals is written as a name ("Maker Model"). Empty when
 * there is nothing to show.
 */
export const formatCamera = (camera: string | undefined): string => {
  const words = (camera ?? '').split(/\s+/).filter((word) => word && !COMPANY_SUFFIX.test(word));
  if (words.length > 1 && words[0].toLowerCase() === words[1].toLowerCase()) words.shift();
  if (words[0] && words[0].length > 1 && words[0] === words[0].toUpperCase()) words[0] = words[0][0] + words[0].slice(1).toLowerCase();
  return words.join(' ');
};

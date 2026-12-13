import { pathToFileURL } from 'node:url';

/** True when this module is the script node was started with. */
export const isMain = (metaUrl) => !!process.argv[1] && metaUrl === pathToFileURL(process.argv[1]).href;

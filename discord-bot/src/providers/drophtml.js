import { deployZipDrop } from './shippage.js';

/** DropHTML — anonymous 7-day ZIP drops on drophtml.run. */
export function deployDropHtml() {
  return deployZipDrop({
    endpoint: 'https://drophtml.page/deploy',
    apiKeyEnv: 'DROPHTML_API_KEY',
    label: 'DropHTML',
    lifetime: 'expires in 7 days',
  });
}

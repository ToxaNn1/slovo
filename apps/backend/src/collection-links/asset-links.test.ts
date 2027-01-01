import { describe, expect, it } from 'vitest';

import { testApp, testAppConfig } from '../test-support';

const PATH = '/.well-known/assetlinks.json';
const UPLOAD =
  '14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5';
const PLAY =
  'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';

describe('the Digital Asset Links file', () => {
  it("lets the AppConfig's Android package open the domain's links, under each signing certificate", async () => {
    const { request } = testApp({
      app: { ...testAppConfig, bundleId: 'app.slovo.uk' },
      androidCertFingerprints: [UPLOAD, PLAY],
    });

    const response = await request(PATH);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'app.slovo.uk',
          sha256_cert_fingerprints: [UPLOAD, PLAY],
        },
      },
    ]);
  });

  it('is not there while no signing certificate is named', async () => {
    const { request } = testApp({ androidCertFingerprints: [] });

    const response = await request(PATH);

    expect(response.status).toBe(404);
  });
});

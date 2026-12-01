import { HttpsProxyAgent } from 'https-proxy-agent';

export const proxyOptions = (proxyUrl?: string) => ({
  proxy: false as const,
  ...(proxyUrl && { httpsAgent: new HttpsProxyAgent(proxyUrl) }),
});
